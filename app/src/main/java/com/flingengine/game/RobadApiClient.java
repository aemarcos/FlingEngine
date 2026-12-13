package com.flingengine.game;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** Small authenticated REST client shared by the native Robad screens. */
final class RobadApiClient {
    static final class ApiException extends IOException {
        final int statusCode;
        ApiException(int statusCode, String message) {
            super(message);
            this.statusCode = statusCode;
        }
    }

    private RobadApiClient() { }

    static boolean isLocalHost(String rawHost) {
        if (rawHost == null) return true;
        String host = rawHost.trim().toLowerCase(java.util.Locale.ROOT);
        if (host.startsWith("[") && host.endsWith("]")) host = host.substring(1, host.length() - 1);
        if (host.isEmpty() || "localhost".equals(host) || host.endsWith(".localhost") || host.endsWith(".local")) return true;
        if ("::1".equals(host) || host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80:")) return true;
        String[] octets = host.split("\\.");
        if (octets.length == 4) {
            try {
                int a = Integer.parseInt(octets[0]);
                int b = Integer.parseInt(octets[1]);
                if (a == 127 || a == 10 || (a == 192 && b == 168) ||
                        (a == 172 && b >= 16 && b <= 31) || (a == 169 && b == 254)) return true;
            } catch (NumberFormatException ignored) { }
        }
        return false;
    }

    private static String authority(String host) {
        return host.indexOf(':') >= 0 && !host.startsWith("[") ? "[" + host + "]" : host;
    }

    static String baseUrlForHost(String host) {
        String value = host == null ? "127.0.0.1" : host.trim();
        if (value.isEmpty() || value.contains("://") || value.contains("/") ||
                value.contains("\\") || value.contains("@") || value.matches(".*\\s+.*")) {
            throw new IllegalArgumentException("Escribe solo el dominio o la IP, sin http:// ni https://.");
        }
        String address = authority(value);
        return isLocalHost(value) ? "http://" + address + ":8081" : "https://" + address;
    }

    static String studioUrlForHost(String host) {
        return baseUrlForHost(host) + "/studio";
    }

    static JSONObject request(String baseUrl, String path, String method, JSONObject body, String token) throws IOException {
        HttpURLConnection connection = null;
        try {
            String normalizedBase = baseUrl == null ? "" : baseUrl.replaceAll("/+$", "");
            URL url = new URL(normalizedBase + path);
            connection = (HttpURLConnection) url.openConnection();
            connection.setRequestMethod(method);
            connection.setConnectTimeout(8000);
            connection.setReadTimeout(10000);
            connection.setUseCaches(false);
            connection.setRequestProperty("Accept", "application/json");
            if (token != null && !token.isEmpty()) connection.setRequestProperty("Authorization", "Bearer " + token);
            if (body != null) {
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
                connection.setFixedLengthStreamingMode(bytes.length);
                try (OutputStream out = connection.getOutputStream()) { out.write(bytes); }
            }
            int status = connection.getResponseCode();
            InputStream stream = status >= 200 && status < 400 ? connection.getInputStream() : connection.getErrorStream();
            StringBuilder text = new StringBuilder();
            if (stream != null) {
                try (BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = reader.readLine()) != null) text.append(line);
                }
            }
            JSONObject result;
            try { result = text.length() == 0 ? new JSONObject() : new JSONObject(text.toString()); }
            catch (Exception parseError) { result = new JSONObject(); }
            if (status < 200 || status >= 300) {
                throw new ApiException(status, result.optString("error", "Robad respondió HTTP " + status));
            }
            return result;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    static JSONObject json(String key, String value) throws Exception {
        JSONObject body = new JSONObject();
        body.put(key, value);
        return body;
    }
}
