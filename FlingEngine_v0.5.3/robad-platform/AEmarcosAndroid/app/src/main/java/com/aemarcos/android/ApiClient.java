package com.aemarcos.android;

import android.os.Handler;
import android.os.Looper;
import android.content.Context;
import android.widget.Toast;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

/** REST client for the same Robad 2014 v1.9.104 server used by the Termux/web edition. */
public final class ApiClient {
    public interface Callback {
        void onSuccess(JSONObject data);
        void onError(String message);
    }

    private static final ExecutorService WORKERS = Executors.newFixedThreadPool(3);
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    // HttpURLConnection on Android does not support PATCH. OkHttp handles it and is already
    // the transport dependency used by the Socket.IO Java client.
    private static final OkHttpClient HTTP = new OkHttpClient.Builder()
            .connectTimeout(9, TimeUnit.SECONDS)
            .readTimeout(18, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .build();
    private static final MediaType JSON = MediaType.parse("application/json; charset=utf-8");
    private final SessionStore store;
    private final Context appContext;

    @FunctionalInterface
    public interface SuccessCallback { void onSuccess(JSONObject data); }

    public ApiClient(Context context, SessionStore store) {
        this.appContext = context.getApplicationContext();
        this.store = store;
    }

    public void get(String path, Callback callback) { request("GET", path, null, callback); }
    public void post(String path, JSONObject body, Callback callback) { request("POST", path, body, callback); }
    public void patch(String path, JSONObject body, Callback callback) { request("PATCH", path, body, callback); }
    public void put(String path, JSONObject body, Callback callback) { request("PUT", path, body, callback); }
    public void post(String path, JSONObject body, SuccessCallback callback) {
        request("POST", path, body, new Callback() {
            @Override public void onSuccess(JSONObject data) { callback.onSuccess(data); }
            @Override public void onError(String message) {
                MAIN.post(() -> Toast.makeText(appContext, message, Toast.LENGTH_LONG).show());
            }
        });
    }
    public void delete(String path, Callback callback) { request("DELETE", path, null, callback); }

    public void request(String method, String path, JSONObject body, Callback callback) {
        WORKERS.execute(() -> {
            try {
                JSONObject result = requestSync(method, path, body);
                MAIN.post(() -> callback.onSuccess(result));
            } catch (Exception error) {
                String message = error.getMessage() == null ? "No se pudo conectar con AEmarcos." : error.getMessage();
                MAIN.post(() -> callback.onError(message));
            }
        });
    }

    public JSONObject requestSync(String method, String path, JSONObject body) throws IOException, JSONException {
        String base = store.getServerUrl();
        String address = base + (path.startsWith("/") ? path : "/" + path);
        RequestBody requestBody = null;
        if (body != null && !method.equalsIgnoreCase("GET")) {
            requestBody = RequestBody.create(JSON, body.toString());
        }
        Request.Builder builder = new Request.Builder().url(address)
                .header("Accept", "application/json")
                .header("Content-Type", "application/json; charset=utf-8");
        String token = store.getToken();
        if (!token.isEmpty()) builder.header("Authorization", "Bearer " + token);
        builder.method(method.toUpperCase(java.util.Locale.ROOT), requestBody);
        try (Response response = HTTP.newCall(builder.build()).execute()) {
            String payload = response.body() == null ? "{}" : response.body().string();
            JSONObject result;
            try { result = new JSONObject(payload); }
            catch (JSONException badJson) { result = new JSONObject().put("raw", payload); }
            if (!response.isSuccessful()) {
                throw new IOException(result.optString("error", "El servidor respondió HTTP " + response.code()));
            }
            return result;
        }
    }

    public void uploadShort(byte[] video, String mime, JSONObject metadata, Callback callback) {
        WORKERS.execute(() -> {
            HttpURLConnection connection = null;
            try {
                String encoded = URLEncoder.encode(metadata.toString(), StandardCharsets.UTF_8.name()).replace("+", "%20");
                if (encoded.length() > 6000) throw new IOException("Los datos del Short son demasiado largos.");
                URL url = new URL(store.getServerUrl() + "/api/shorts/upload");
                connection = (HttpURLConnection) url.openConnection();
                connection.setRequestMethod("POST");
                connection.setConnectTimeout(15000);
                connection.setReadTimeout(120000);
                connection.setDoOutput(true);
                connection.setUseCaches(false);
                connection.setFixedLengthStreamingMode(video.length);
                connection.setRequestProperty("Content-Type", mime);
                connection.setRequestProperty("X-Short-Metadata", encoded);
                connection.setRequestProperty("Accept", "application/json");
                String token = store.getToken();
                if (!token.isEmpty()) connection.setRequestProperty("Authorization", "Bearer " + token);
                try (OutputStream out = connection.getOutputStream()) { out.write(video); }
                int status = connection.getResponseCode();
                InputStream stream = status >= 200 && status < 400 ? connection.getInputStream() : connection.getErrorStream();
                JSONObject result = new JSONObject(stream == null ? "{}" : readText(stream));
                if (status < 200 || status >= 300) throw new IOException(result.optString("error", "Falló la subida (HTTP " + status + ")."));
                JSONObject finalResult = result;
                MAIN.post(() -> callback.onSuccess(finalResult));
            } catch (Exception error) {
                String message = error.getMessage() == null ? "No se pudo subir el video." : error.getMessage();
                MAIN.post(() -> callback.onError(message));
            } finally {
                if (connection != null) connection.disconnect();
            }
        });
    }

    private static String readText(InputStream stream) throws IOException {
        try (InputStream in = stream; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            int count;
            while ((count = in.read(buffer)) != -1) out.write(buffer, 0, count);
            return out.toString(StandardCharsets.UTF_8.name());
        }
    }
}
