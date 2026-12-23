package com.flingengine.game;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.util.Log;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Stores remembered credentials and the Robad API session in Android Keystore-backed encryption. */
final class SessionStore {
    private static final String PREFS = "fling_engine_secure_session";
    private static final String USER_KEY = "username";
    private static final String SECRET_KEY = "password_gcm";
    private static final String API_TOKEN_KEY = "api_token_gcm";
    private static final String KEY_ALIAS = "com.flingengine.session.aes.v1";
    private static final int GCM_TAG_BITS = 128;
    private static final int IV_LENGTH = 12;
    private static final String TAG = "FlingSession";

    static final class Credentials {
        final String username;
        final String password;
        final String apiToken;

        Credentials(String username, String password, String apiToken) {
            this.username = username;
            this.password = password;
            this.apiToken = apiToken;
        }
    }

    private SessionStore() { }

    static synchronized void save(Context context, String username, String password) throws Exception {
        save(context, username, password, null);
    }

    static synchronized void save(Context context, String username, String password, String apiToken) throws Exception {
        String normalizedUsername = username == null ? "" : username.trim();
        if (normalizedUsername.isEmpty() || password == null || password.isEmpty()) {
            throw new IllegalArgumentException("Missing account credentials");
        }
        if (apiToken != null && !apiToken.isEmpty() && !apiToken.matches("[a-fA-F0-9]{64}")) {
            throw new IllegalArgumentException("Invalid Robad API session token");
        }

        SecretKey key = getOrCreateKey(true);
        String encodedPassword = encrypt(password, key);
        SharedPreferences preferences = prefs(context);
        String previousUsername = preferences.getString(USER_KEY, null);
        SharedPreferences.Editor editor = preferences.edit()
                .putString(USER_KEY, normalizedUsername)
                .putString(SECRET_KEY, encodedPassword);

        if (apiToken != null && !apiToken.isEmpty()) {
            editor.putString(API_TOKEN_KEY, encrypt(apiToken, key));
        } else if (!normalizedUsername.equalsIgnoreCase(previousUsername == null ? "" : previousUsername)) {
            // Never carry a previous account's bearer token into a different account.
            editor.remove(API_TOKEN_KEY);
        }

        // commit() is intentional: Android may reclaim the menu activity when the native
        // game renderer starts, so the saved account must reach disk before launch completes.
        boolean stored = editor.commit();
        if (!stored || !normalizedUsername.equals(preferences.getString(USER_KEY, null)) ||
                !encodedPassword.equals(preferences.getString(SECRET_KEY, null))) {
            throw new IOException("Android did not persist the encrypted session");
        }
    }

    static synchronized Credentials load(Context context) {
        SharedPreferences preferences = prefs(context);
        String username = preferences.getString(USER_KEY, null);
        String encodedPassword = preferences.getString(SECRET_KEY, null);
        String encodedToken = preferences.getString(API_TOKEN_KEY, null);
        if (username == null || username.trim().isEmpty() ||
                encodedPassword == null || encodedPassword.isEmpty()) {
            Log.i(TAG, "No remembered session is stored");
            return null;
        }

        try {
            SecretKey key = getOrCreateKey(false);
            String password = decrypt(encodedPassword, key);
            if (password.isEmpty()) throw new IllegalStateException("Empty stored password");

            // A token is optional for upgrades from versions that only stored the password.
            // A damaged token must not make a valid remembered password unusable.
            String apiToken = null;
            if (encodedToken != null && !encodedToken.isEmpty()) {
                try {
                    String decodedToken = decrypt(encodedToken, key);
                    if (decodedToken.matches("[a-fA-F0-9]{64}")) apiToken = decodedToken;
                    else Log.w(TAG, "Ignoring invalid remembered API token; password remains available");
                } catch (Exception tokenError) {
                    Log.w(TAG, "Could not decrypt remembered API token; password fallback remains available", tokenError);
                }
            }

            Log.i(TAG, "Remembered credentials decrypted for user " + username);
            return new Credentials(username, password, apiToken);
        } catch (Exception ex) {
            // A startup read must never delete the only saved login on a temporary Keystore error.
            Log.e(TAG, "Could not decrypt remembered session; preserving stored data", ex);
            return null;
        }
    }

    static synchronized boolean hasStoredSession(Context context) {
        SharedPreferences preferences = prefs(context);
        String username = preferences.getString(USER_KEY, null);
        String encodedPassword = preferences.getString(SECRET_KEY, null);
        return username != null && !username.trim().isEmpty() &&
                encodedPassword != null && !encodedPassword.isEmpty();
    }

    static synchronized void clear(Context context) {
        prefs(context).edit().remove(USER_KEY).remove(SECRET_KEY).remove(API_TOKEN_KEY).commit();
    }

    private static String encrypt(String value, SecretKey key) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key);
        byte[] iv = cipher.getIV();
        byte[] encrypted = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
        ByteBuffer packed = ByteBuffer.allocate(iv.length + encrypted.length);
        packed.put(iv);
        packed.put(encrypted);
        return Base64.encodeToString(packed.array(), Base64.NO_WRAP);
    }

    private static String decrypt(String encoded, SecretKey key) throws Exception {
        byte[] packed = Base64.decode(encoded, Base64.NO_WRAP);
        if (packed.length <= IV_LENGTH) throw new IllegalStateException("Invalid encrypted session blob");
        byte[] iv = new byte[IV_LENGTH];
        byte[] encrypted = new byte[packed.length - IV_LENGTH];
        System.arraycopy(packed, 0, iv, 0, IV_LENGTH);
        System.arraycopy(packed, IV_LENGTH, encrypted, 0, encrypted.length);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(GCM_TAG_BITS, iv));
        return new String(cipher.doFinal(encrypted), StandardCharsets.UTF_8);
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static SecretKey getOrCreateKey(boolean rotateIfUnreadableForFreshSave) throws Exception {
        KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
        keyStore.load(null);
        if (keyStore.containsAlias(KEY_ALIAS)) {
            try {
                java.security.Key existing = keyStore.getKey(KEY_ALIAS, null);
                if (existing instanceof SecretKey) return (SecretKey) existing;
                throw new java.security.GeneralSecurityException("Stored session key is not an AES secret key");
            } catch (Exception keyError) {
                // Reading on startup is non-destructive; only a fresh successful login may rotate the key.
                if (!rotateIfUnreadableForFreshSave) throw keyError;
                Log.w(TAG, "Replacing inaccessible Keystore key after a fresh login", keyError);
                keyStore.deleteEntry(KEY_ALIAS);
            }
        } else if (!rotateIfUnreadableForFreshSave) {
            throw new java.security.GeneralSecurityException("Remembered session key is missing from Android Keystore");
        }

        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
                KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setRandomizedEncryptionRequired(true)
                .build();
        generator.init(spec);
        return generator.generateKey();
    }
}
