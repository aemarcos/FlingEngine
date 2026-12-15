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

    static String baseUrlForHost(String host) {
        String value = host == null ? "127.0.0.1" : host.trim();
        if (value.isEmpty()) value = "127.0.0.1";
        if (value.startsWith("https://") || value.startsWith("http://")) {
            value = value.replaceAll("/+$", "");
            if (value.matches("^https?://[^/]+:[0-9]+$")) return value;
            return value + ":8081";
        }
        if (value.contains("/") || value.contains("\\")) throw new IllegalArgumentException("El host del servidor no es válido.");
        return "http://" + value + ":8081";
    }

    static JSONObject request(String baseUrl, String path, String method, JSONObject body, String token) throws IOException {
        return request(baseUrl, path, method, body, token, 8000, 10000);
    }

    static JSONObject request(String baseUrl, String path, String method, JSONObject body, String token,
                              int connectTimeoutMs, int readTimeoutMs) throws IOException {
        HttpURLConnection connection = null;
        try {
            String normalizedBase = baseUrl == null ? "" : baseUrl.replaceAll("/+$", "");
            URL url = new URL(normalizedBase + path);
            connection = (HttpURLConnection) url.openConnection();
            connection.setRequestMethod(method);
            connection.setConnectTimeout(Math.max(1000, connectTimeoutMs));
            connection.setReadTimeout(Math.max(1000, readTimeoutMs));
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
