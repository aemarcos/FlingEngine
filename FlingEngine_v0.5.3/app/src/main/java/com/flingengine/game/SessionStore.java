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

/** Stores the remembered login encrypted with a device-bound Android Keystore key. */
final class SessionStore {
    private static final String PREFS = "fling_engine_secure_session";
    private static final String USER_KEY = "username";
    private static final String SECRET_KEY = "password_gcm";
    private static final String KEY_ALIAS = "com.flingengine.session.aes.v1";
    private static final int GCM_TAG_BITS = 128;
    private static final int IV_LENGTH = 12;
    private static final String TAG = "FlingSession";

    static final class Credentials {
        final String username;
        final String password;
        Credentials(String username, String password) {
            this.username = username;
            this.password = password;
        }
    }

    private SessionStore() { }

    static synchronized void save(Context context, String username, String password) throws Exception {
        if (username == null || username.trim().isEmpty() || password == null || password.isEmpty()) {
            throw new IllegalArgumentException("Missing account credentials");
        }
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey(true));
        byte[] iv = cipher.getIV();
        byte[] encrypted = cipher.doFinal(password.getBytes(StandardCharsets.UTF_8));
        ByteBuffer packed = ByteBuffer.allocate(iv.length + encrypted.length);
        packed.put(iv);
        packed.put(encrypted);
        String encoded = Base64.encodeToString(packed.array(), Base64.NO_WRAP);
        // commit() is intentional: the app may be closed or reclaimed as soon
        // as the user leaves the game. Do not report a remembered session until
        // Android confirms that the encrypted blob reached persistent storage.
        SharedPreferences preferences = prefs(context);
        boolean stored = preferences.edit()
                .putString(USER_KEY, username.trim())
                .putString(SECRET_KEY, encoded)
                .commit();
        if (!stored || !username.trim().equals(preferences.getString(USER_KEY, null)) ||
                !encoded.equals(preferences.getString(SECRET_KEY, null))) {
            throw new IOException("Android did not persist the encrypted session");
        }
    }

    static synchronized Credentials load(Context context) {
        SharedPreferences preferences = prefs(context);
        String username = preferences.getString(USER_KEY, null);
        String encoded = preferences.getString(SECRET_KEY, null);
        if (username == null || username.trim().isEmpty() || encoded == null || encoded.isEmpty()) {
            Log.i(TAG, "No remembered session is stored");
            return null;
        }
        try {
            byte[] packed = Base64.decode(encoded, Base64.NO_WRAP);
            if (packed.length <= IV_LENGTH) throw new IllegalStateException("Invalid session blob");
            byte[] iv = new byte[IV_LENGTH];
            byte[] encrypted = new byte[packed.length - IV_LENGTH];
            System.arraycopy(packed, 0, iv, 0, IV_LENGTH);
            System.arraycopy(packed, IV_LENGTH, encrypted, 0, encrypted.length);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(false), new GCMParameterSpec(GCM_TAG_BITS, iv));
            String password = new String(cipher.doFinal(encrypted), StandardCharsets.UTF_8);
            if (password.isEmpty()) throw new IllegalStateException("Empty stored password");
            Log.i(TAG, "Remembered credentials decrypted for user " + username);
            return new Credentials(username, password);
        } catch (Exception ex) {
            // Never erase the only saved login because Keystore was temporarily
            // unavailable or the encrypted blob could not be read. A later
            // successful manual login will replace the blob atomically.
            Log.e(TAG, "Could not decrypt remembered session; preserving stored data", ex);
            return null;
        }
    }

    static synchronized boolean hasStoredSession(Context context) {
        SharedPreferences preferences = prefs(context);
        String username = preferences.getString(USER_KEY, null);
        String encoded = preferences.getString(SECRET_KEY, null);
        return username != null && !username.trim().isEmpty() && encoded != null && !encoded.isEmpty();
    }

    static synchronized void clear(Context context) {
        prefs(context).edit().remove(USER_KEY).remove(SECRET_KEY).commit();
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
                // Reading during app startup must be non-destructive. During a
                // new, already-authenticated login, rotating an inaccessible key
                // is safe because save() immediately writes a fresh ciphertext.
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
