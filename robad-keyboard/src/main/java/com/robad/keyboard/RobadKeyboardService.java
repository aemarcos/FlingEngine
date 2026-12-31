package com.robad.keyboard;

import android.content.ClipboardManager;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.inputmethodservice.InputMethodService;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.view.KeyEvent;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputConnection;
import android.view.inputmethod.InputMethodManager;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Robad's own Android IME. Normal keystrokes stay on-device.
 * Network requests are made only after the user taps TRADUCIR with selected text.
 */
public final class RobadKeyboardService extends InputMethodService {
    private static final String PREFS = "robad_keyboard_settings";
    private static final String PREF_ENDPOINT = "ubuntu_server_url";
    private static final String PREF_TARGET = "target_language";
    private static final int MAX_TRANSLATION_CHARS = 2000;
    private static final List<String> TARGETS = Arrays.asList("en", "es", "pt", "fr", "de", "it", "ja");

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService networkExecutor = Executors.newSingleThreadExecutor();
    private RobadKeyboardView keyboardView;
    private volatile boolean passwordField;
    private volatile boolean requestInFlight;
    private String pendingTranslation = "";
    private String targetLanguage = "en";

    @Override public View onCreateInputView() {
        keyboardView = new RobadKeyboardView(this, new RobadKeyboardView.Listener() {
            @Override public void onCharacter(String value) {
                InputConnection connection = getCurrentInputConnection();
                if (connection != null) connection.commitText(value, 1);
            }

            @Override public void onDelete() {
                InputConnection connection = getCurrentInputConnection();
                if (connection != null) {
                    connection.sendKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_DEL));
                    connection.sendKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_DEL));
                }
            }

            @Override public void onEnter() {
                performEnter();
            }

            @Override public void onSpace() {
                InputConnection connection = getCurrentInputConnection();
                if (connection != null) connection.commitText(" ", 1);
            }

            @Override public void onShift() { }

            @Override public void onSymbols() { }

            @Override public void onLanguageSwitch() { }

            @Override public void onTargetSwitch() {
                cycleTargetLanguage();
            }

            @Override public void onTranslate() {
                translateSelectedText();
            }

            @Override public void onOpenSettings() {
                openSettings();
            }

            @Override public void onInsertTranslation() {
                insertTranslation();
            }

            @Override public void onCopyTranslation() {
                copyTranslation();
            }

            @Override public void onCancelTranslation() {
                pendingTranslation = "";
                if (keyboardView != null) keyboardView.clearTranslationPreview();
            }
        });
        keyboardView.setStatus("LISTO");
        return keyboardView;
    }

    @Override public void onStartInput(EditorInfo attribute, boolean restarting) {
        super.onStartInput(attribute, restarting);
        passwordField = isPasswordEditor(attribute);
        pendingTranslation = "";
        if (keyboardView != null) {
            keyboardView.clearTranslationPreview();
            keyboardView.setStatus(passwordField ? "TRADUCCIÓN DESACTIVADA" : "LISTO");
        }
    }

    @Override public void onStartInputView(EditorInfo info, boolean restarting) {
        super.onStartInputView(info, restarting);
        targetLanguage = getSharedPreferences(PREFS, MODE_PRIVATE).getString(PREF_TARGET, "en");
        if (!TARGETS.contains(targetLanguage)) targetLanguage = "en";
        if (keyboardView != null) {
            keyboardView.setTargetLanguage(targetLanguage);
            keyboardView.setStatus(passwordField ? "TRADUCCIÓN DESACTIVADA" : "LISTO");
        }
    }

    @Override public void onDestroy() {
        networkExecutor.shutdownNow();
        super.onDestroy();
    }

    private void performEnter() {
        InputConnection connection = getCurrentInputConnection();
        if (connection == null) return;
        EditorInfo info = getCurrentInputEditorInfo();
        int action = info == null ? EditorInfo.IME_ACTION_NONE : (info.imeOptions & EditorInfo.IME_MASK_ACTION);
        if (action != EditorInfo.IME_ACTION_NONE && action != EditorInfo.IME_ACTION_UNSPECIFIED) {
            connection.performEditorAction(action);
            return;
        }
        int inputClass = info == null ? InputType.TYPE_CLASS_TEXT : (info.inputType & InputType.TYPE_MASK_CLASS);
        if (info != null && inputClass == InputType.TYPE_CLASS_TEXT &&
                (info.inputType & InputType.TYPE_TEXT_FLAG_MULTI_LINE) != 0) {
            connection.commitText("\n", 1);
        } else {
            connection.sendKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_ENTER));
            connection.sendKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_ENTER));
        }
    }

    private boolean isPasswordEditor(EditorInfo info) {
        if (info == null) return false;
        int inputClass = info.inputType & InputType.TYPE_MASK_CLASS;
        int variation = info.inputType & InputType.TYPE_MASK_VARIATION;
        if (inputClass == InputType.TYPE_CLASS_TEXT) {
            return variation == InputType.TYPE_TEXT_VARIATION_PASSWORD
                    || variation == InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD
                    || variation == InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD;
        }
        return inputClass == InputType.TYPE_CLASS_NUMBER
                && variation == InputType.TYPE_NUMBER_VARIATION_PASSWORD;
    }

    private void cycleTargetLanguage() {
        int index = TARGETS.indexOf(targetLanguage);
        targetLanguage = TARGETS.get((index + 1) % TARGETS.size());
        getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(PREF_TARGET, targetLanguage).apply();
        if (keyboardView != null) keyboardView.setTargetLanguage(targetLanguage);
    }

    private void translateSelectedText() {
        if (passwordField) {
            showStatus("TRADUCCIÓN DESACTIVADA EN CONTRASEÑAS");
            return;
        }
        if (requestInFlight) {
            showStatus("TRADUCCIÓN EN CURSO…");
            return;
        }
        InputConnection connection = getCurrentInputConnection();
        if (connection == null) {
            showStatus("NO HAY UN CAMPO DE TEXTO ACTIVO");
            return;
        }
        CharSequence selected;
        try {
            selected = connection.getSelectedText(0);
        } catch (RuntimeException error) {
            selected = null;
        }
        final String text = selected == null ? "" : selected.toString().trim();
        if (text.isEmpty()) {
            showStatus("SELECCIONA TEXTO PARA TRADUCIR");
            return;
        }
        if (text.length() > MAX_TRANSLATION_CHARS) {
            showStatus("SELECCIONA HASTA 2000 CARACTERES");
            return;
        }

        String base = getSharedPreferences(PREFS, MODE_PRIVATE).getString(PREF_ENDPOINT, "");
        final String endpoint;
        try {
            endpoint = buildEndpoint(base, "api/translate");
        } catch (IllegalArgumentException error) {
            showStatus(error.getMessage());
            return;
        }
        final String apiToken = KeyboardSecureStore.readToken(this);
        final String target = targetLanguage;
        requestInFlight = true;
        showStatus("CONECTANDO A LA NUBE…");

        networkExecutor.execute(() -> {
            String translated = null;
            String failure = null;
            try {
                translated = requestTranslation(endpoint, apiToken, text, target);
            } catch (Exception error) {
                failure = "No se pudo conectar a la nube";
            }
            final String result = translated;
            final String errorText = failure;
            mainHandler.post(() -> {
                requestInFlight = false;
                if (keyboardView == null) return;
                if (errorText != null || result == null || result.trim().isEmpty()) {
                    pendingTranslation = "";
                    keyboardView.clearTranslationPreview();
                    keyboardView.setStatus("No se pudo conectar a la nube");
                    return;
                }
                pendingTranslation = result.trim();
                keyboardView.setTranslationPreview(pendingTranslation);
            });
        });
    }

    private String requestTranslation(String endpoint, String token, String text, String target) throws Exception {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(endpoint).openConnection();
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(7000);
            connection.setReadTimeout(20000);
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            connection.setRequestProperty("Accept", "application/json");
            if (token != null && !token.trim().isEmpty()) {
                connection.setRequestProperty("Authorization", "Bearer " + token.trim());
            }
            JSONObject body = new JSONObject();
            body.put("text", text);
            body.put("sourceLanguage", "auto");
            body.put("targetLanguage", target);
            byte[] payload = body.toString().getBytes(StandardCharsets.UTF_8);
            connection.setFixedLengthStreamingMode(payload.length);
            try (OutputStream output = connection.getOutputStream()) {
                output.write(payload);
            }
            int status = connection.getResponseCode();
            InputStream stream = status >= 200 && status < 300
                    ? connection.getInputStream() : connection.getErrorStream();
            String responseText = readLimited(stream, 64 * 1024);
            JSONObject response = new JSONObject(responseText);
            if (status < 200 || status >= 300 || !response.optBoolean("ok", false)) {
                throw new IllegalStateException("Translation service returned an error.");
            }
            String translated = response.optString("translatedText", "");
            if (translated.trim().isEmpty()) throw new IllegalStateException("Empty translation.");
            return translated;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private String readLimited(InputStream stream, int limit) throws Exception {
        if (stream == null) throw new IllegalStateException("Empty response.");
        try (InputStream input = stream; ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[4096];
            int count;
            while ((count = input.read(buffer)) != -1) {
                if (output.size() + count > limit) throw new IllegalStateException("Response too large.");
                output.write(buffer, 0, count);
            }
            return new String(output.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    private String buildEndpoint(String base, String path) {
        String value = base == null ? "" : base.trim();
        if (value.isEmpty()) throw new IllegalArgumentException("CONFIGURA EL SERVIDOR UBUNTU");
        while (value.endsWith("/")) value = value.substring(0, value.length() - 1);
        if (!value.startsWith("https://")) {
            throw new IllegalArgumentException("EL SERVIDOR DEBE USAR HTTPS");
        }
        if (value.endsWith("/api/translate")) value = value.substring(0, value.length() - "/api/translate".length());
        if (value.endsWith("/health")) value = value.substring(0, value.length() - "/health".length());
        return value + "/" + path;
    }

    private void insertTranslation() {
        if (pendingTranslation.isEmpty()) return;
        InputConnection connection = getCurrentInputConnection();
        if (connection == null) {
            showStatus("NO HAY UN CAMPO DE TEXTO ACTIVO");
            return;
        }
        connection.commitText(pendingTranslation, 1);
        pendingTranslation = "";
        if (keyboardView != null) {
            keyboardView.clearTranslationPreview();
            keyboardView.setStatus("TEXTO INSERTADO");
        }
    }

    private void copyTranslation() {
        if (pendingTranslation.isEmpty()) return;
        ClipboardManager clipboard = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
        if (clipboard != null) {
            clipboard.setPrimaryClip(ClipData.newPlainText("Traducción Robad", pendingTranslation));
            showStatus("COPIADO");
        }
    }

    private void openSettings() {
        Intent intent = new Intent(this, KeyboardSettingsActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        startActivity(intent);
    }

    private void showStatus(String message) {
        if (keyboardView != null) keyboardView.setStatus(message);
    }
}
