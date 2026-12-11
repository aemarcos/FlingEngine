package com.aemarcos.android;

import android.content.Context;
import android.content.SharedPreferences;

/** Local settings only: the server remains the source of truth for accounts and saved worlds. */
public final class SessionStore {
    private static final String PREFS = "aemarcos_android";
    private static final String KEY_URL = "server_url";
    private static final String KEY_TOKEN = "session_token";
    private static final String KEY_USER = "username";
    private final SharedPreferences prefs;

    public SessionStore(Context context) {
        prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public String getServerUrl() {
        return normalizeBaseUrl(prefs.getString(KEY_URL, "http://127.0.0.1:8080"));
    }

    public void setServerUrl(String url) {
        prefs.edit().putString(KEY_URL, normalizeBaseUrl(url)).apply();
    }

    public String getToken() { return prefs.getString(KEY_TOKEN, ""); }
    public String getUsername() { return prefs.getString(KEY_USER, ""); }

    public void saveSession(String token, String username) {
        prefs.edit().putString(KEY_TOKEN, token == null ? "" : token)
                .putString(KEY_USER, username == null ? "" : username).apply();
    }

    public void clearSession() { saveSession("", ""); }

    public static String normalizeBaseUrl(String raw) {
        String value = raw == null ? "" : raw.trim();
        while (value.endsWith("/")) value = value.substring(0, value.length() - 1);
        if (value.isEmpty()) return "http://127.0.0.1:8080";
        if (!value.matches("(?i)^https?://[^\\s/]+(?::[0-9]{1,5})?$")) {
            throw new IllegalArgumentException("Usa una dirección como http://127.0.0.1:8080 o https://tu-dominio.com");
        }
        return value;
    }
}
