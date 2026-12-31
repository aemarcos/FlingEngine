package com.robad.keyboard;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.inputmethod.InputMethodManager;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class KeyboardSettingsActivity extends Activity {
    private static final String PREFS = "robad_keyboard_settings";
    private static final String PREF_ENDPOINT = "ubuntu_server_url";
    private static final String PREF_TARGET = "target_language";
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private EditText endpointField;
    private EditText tokenField;
    private Spinner targetSpinner;
    private TextView connectionStatus;
    private Button saveButton;
    private Button testButton;

    private final String[] languageLabels = {
            "English", "Español", "Português", "Français", "Deutsch", "Italiano", "日本語"
    };
    private final String[] languageCodes = {"en", "es", "pt", "fr", "de", "it", "ja"};

    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(Color.rgb(8, 19, 33));
        getWindow().setNavigationBarColor(Color.rgb(8, 19, 33));
        setContentView(buildScreen());
        loadSettings();
    }

    @Override protected void onDestroy() {
        executor.shutdownNow();
        super.onDestroy();
    }

    private View buildScreen() {
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setBackgroundColor(Color.rgb(8, 19, 33));

        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setPadding(dp(20), dp(22), dp(20), dp(26));
        scroll.addView(page);

        TextView brand = new TextView(this);
        brand.setText("ROBAD  /  KEYBOARD");
        brand.setTextColor(Color.rgb(32, 214, 208));
        brand.setTextSize(11);
        brand.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        page.addView(brand);

        TextView title = new TextView(this);
        title.setText("Tu teclado.\nTu nube.");
        title.setTextColor(Color.WHITE);
        title.setTextSize(32);
        title.setLineSpacing(dp(1), 1f);
        title.setTypeface(Typeface.create("sans-serif", Typeface.BOLD));
        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(-1, -2);
        titleParams.topMargin = dp(8);
        page.addView(title, titleParams);

        TextView intro = new TextView(this);
        intro.setText("Un teclado diseñado por Robad, con traducción bajo tu control hacia tu servidor Ubuntu.");
        intro.setTextColor(Color.rgb(162, 183, 205));
        intro.setTextSize(14);
        intro.setLineSpacing(dp(3), 1f);
        LinearLayout.LayoutParams introParams = new LinearLayout.LayoutParams(-1, -2);
        introParams.topMargin = dp(8);
        page.addView(intro, introParams);

        LinearLayout serverCard = card();
        LinearLayout.LayoutParams cardParams = new LinearLayout.LayoutParams(-1, -2);
        cardParams.topMargin = dp(22);
        page.addView(serverCard, cardParams);

        addSectionTitle(serverCard, "01  ·  SERVIDOR UBUNTU");
        addFieldLabel(serverCard, "Dirección HTTPS del servidor");
        endpointField = createField("https://traductor.tudominio.com", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        serverCard.addView(endpointField, fieldParams());

        addFieldLabel(serverCard, "Token de acceso del servidor");
        tokenField = createField("Token privado (se guarda cifrado)", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        serverCard.addView(tokenField, fieldParams());

        TextView privacy = new TextView(this);
        privacy.setText("El token se cifra con Android Keystore. Robad solo envía el texto que selecciones cuando tocas TRADUCIR; las pulsaciones normales no salen del teléfono.");
        privacy.setTextColor(Color.rgb(143, 168, 192));
        privacy.setTextSize(11);
        privacy.setLineSpacing(dp(2), 1f);
        LinearLayout.LayoutParams privacyParams = new LinearLayout.LayoutParams(-1, -2);
        privacyParams.topMargin = dp(10);
        serverCard.addView(privacy, privacyParams);

        LinearLayout languageCard = card();
        LinearLayout.LayoutParams languageParams = new LinearLayout.LayoutParams(-1, -2);
        languageParams.topMargin = dp(14);
        page.addView(languageCard, languageParams);
        addSectionTitle(languageCard, "02  ·  IDIOMA DE DESTINO");
        addFieldLabel(languageCard, "Traducir selección a");
        targetSpinner = new Spinner(this);
        ArrayAdapter<String> adapter = new ArrayAdapter<>(this,
                android.R.layout.simple_spinner_item, languageLabels);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        targetSpinner.setAdapter(adapter);
        languageCard.addView(targetSpinner, fieldParams());

        connectionStatus = new TextView(this);
        connectionStatus.setText("Servidor sin comprobar");
        connectionStatus.setTextColor(Color.rgb(158, 185, 210));
        connectionStatus.setTextSize(12);
        LinearLayout.LayoutParams statusParams = new LinearLayout.LayoutParams(-1, -2);
        statusParams.topMargin = dp(15);
        page.addView(connectionStatus, statusParams);

        saveButton = makeButton("GUARDAR CONFIGURACIÓN", Color.rgb(32, 214, 208), Color.rgb(8, 25, 39));
        LinearLayout.LayoutParams saveParams = new LinearLayout.LayoutParams(-1, dp(50));
        saveParams.topMargin = dp(12);
        page.addView(saveButton, saveParams);
        saveButton.setOnClickListener(v -> saveSettings());

        testButton = makeButton("PROBAR CONEXIÓN CON UBUNTU", Color.rgb(40, 64, 88), Color.WHITE);
        LinearLayout.LayoutParams testParams = new LinearLayout.LayoutParams(-1, dp(48));
        testParams.topMargin = dp(9);
        page.addView(testButton, testParams);
        testButton.setOnClickListener(v -> testConnection());

        LinearLayout setupCard = card();
        LinearLayout.LayoutParams setupParams = new LinearLayout.LayoutParams(-1, -2);
        setupParams.topMargin = dp(18);
        page.addView(setupCard, setupParams);
        addSectionTitle(setupCard, "03  ·  ACTIVAR EL TECLADO");
        TextView setupText = new TextView(this);
        setupText.setText("Android necesita que habilites Robad Keyboard y luego lo selecciones como teclado actual. Esto se hace desde los ajustes del sistema.");
        setupText.setTextColor(Color.rgb(162, 183, 205));
        setupText.setTextSize(12);
        setupText.setLineSpacing(dp(3), 1f);
        setupCard.addView(setupText);

        Button enableButton = makeButton("ABRIR AJUSTES DE TECLADO", Color.rgb(40, 64, 88), Color.WHITE);
        LinearLayout.LayoutParams enableParams = new LinearLayout.LayoutParams(-1, dp(48));
        enableParams.topMargin = dp(13);
        setupCard.addView(enableButton, enableParams);
        enableButton.setOnClickListener(v -> startActivity(new Intent(Settings.ACTION_INPUT_METHOD_SETTINGS)));

        Button chooseButton = makeButton("SELECCIONAR ROBAD KEYBOARD", Color.rgb(32, 214, 208), Color.rgb(8, 25, 39));
        LinearLayout.LayoutParams chooseParams = new LinearLayout.LayoutParams(-1, dp(48));
        chooseParams.topMargin = dp(8);
        setupCard.addView(chooseButton, chooseParams);
        chooseButton.setOnClickListener(v -> {
            InputMethodManager manager = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
            if (manager != null) manager.showInputMethodPicker();
        });

        TextView footer = new TextView(this);
        footer.setText("ROBAD KEYBOARD  ·  1.0.0  ·  TECLADO NATIVO");
        footer.setTextColor(Color.rgb(96, 125, 151));
        footer.setTextSize(9);
        footer.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams footerParams = new LinearLayout.LayoutParams(-1, -2);
        footerParams.topMargin = dp(22);
        page.addView(footer, footerParams);

        return scroll;
    }

    private LinearLayout card() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setPadding(dp(16), dp(16), dp(16), dp(16));
        GradientDrawable background = new GradientDrawable();
        background.setColor(Color.rgb(17, 35, 55));
        background.setCornerRadius(dp(17));
        background.setStroke(dp(1), Color.rgb(42, 65, 88));
        layout.setBackground(background);
        return layout;
    }

    private void addSectionTitle(LinearLayout parent, String value) {
        TextView title = new TextView(this);
        title.setText(value);
        title.setTextColor(Color.rgb(32, 214, 208));
        title.setTextSize(10);
        title.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2);
        params.bottomMargin = dp(13);
        parent.addView(title, params);
    }

    private void addFieldLabel(LinearLayout parent, String value) {
        TextView label = new TextView(this);
        label.setText(value);
        label.setTextColor(Color.rgb(213, 227, 241));
        label.setTextSize(12);
        label.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2);
        params.topMargin = dp(5);
        params.bottomMargin = dp(6);
        parent.addView(label, params);
    }

    private EditText createField(String hint, int inputType) {
        EditText field = new EditText(this);
        field.setSingleLine(true);
        field.setTextSize(13);
        field.setTextColor(Color.WHITE);
        field.setHintTextColor(Color.rgb(110, 137, 163));
        field.setHint(hint);
        field.setInputType(inputType);
        field.setPadding(dp(12), 0, dp(12), 0);
        field.setBackground(roundBackground(Color.rgb(8, 21, 36), Color.rgb(55, 84, 111), 10));
        return field;
    }

    private LinearLayout.LayoutParams fieldParams() {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, dp(48));
        params.bottomMargin = dp(12);
        return params;
    }

    private Button makeButton(String text, int background, int foreground) {
        Button button = new Button(this);
        button.setText(text);
        button.setTextColor(foreground);
        button.setTextSize(11);
        button.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        button.setAllCaps(false);
        button.setPadding(dp(12), 0, dp(12), 0);
        button.setBackground(roundBackground(background, background, 12));
        return button;
    }

    private GradientDrawable roundBackground(int color, int stroke, int radius) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(color);
        drawable.setCornerRadius(dp(radius));
        drawable.setStroke(dp(1), stroke);
        return drawable;
    }

    private void loadSettings() {
        android.content.SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        endpointField.setText(prefs.getString(PREF_ENDPOINT, ""));
        String target = prefs.getString(PREF_TARGET, "en");
        for (int i = 0; i < languageCodes.length; i++) {
            if (languageCodes[i].equals(target)) {
                targetSpinner.setSelection(i);
                break;
            }
        }
        tokenField.setHint(KeyboardSecureStore.readToken(this).isEmpty()
                ? "Token privado (se guarda cifrado)" : "Token guardado; escribe uno nuevo para reemplazarlo");
    }

    private void saveSettings() {
        String endpoint = endpointField.getText().toString().trim();
        if (!endpoint.isEmpty() && !endpoint.startsWith("https://")) {
            connectionStatus.setText("El servidor debe usar HTTPS para proteger la traducción.");
            connectionStatus.setTextColor(Color.rgb(255, 184, 112));
            return;
        }
        int selected = Math.max(0, targetSpinner.getSelectedItemPosition());
        String token = tokenField.getText().toString();
        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                .putString(PREF_ENDPOINT, endpoint)
                .putString(PREF_TARGET, languageCodes[selected])
                .apply();
        try {
            if (!token.isEmpty()) KeyboardSecureStore.saveToken(this, token);
            tokenField.setText("");
            tokenField.setHint(KeyboardSecureStore.readToken(this).isEmpty()
                    ? "Token privado (se guarda cifrado)" : "Token guardado en Android Keystore");
            connectionStatus.setText("Configuración guardada en este dispositivo.");
            connectionStatus.setTextColor(Color.rgb(32, 214, 208));
        } catch (Exception error) {
            connectionStatus.setText("No se pudo guardar el token cifrado.");
            connectionStatus.setTextColor(Color.rgb(255, 130, 130));
        }
    }

    private void testConnection() {
        String base = endpointField.getText().toString().trim();
        if (!base.startsWith("https://")) {
            connectionStatus.setText("Configura primero la dirección HTTPS del servidor Ubuntu.");
            connectionStatus.setTextColor(Color.rgb(255, 184, 112));
            return;
        }
        saveSettings();
        String endpoint = buildHealthEndpoint(base);
        String token = KeyboardSecureStore.readToken(this);
        testButton.setEnabled(false);
        connectionStatus.setText("Conectando con el servidor Ubuntu…");
        connectionStatus.setTextColor(Color.rgb(158, 185, 210));

        executor.execute(() -> {
            String message;
            boolean ok = false;
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection) new URL(endpoint).openConnection();
                connection.setRequestMethod("GET");
                connection.setConnectTimeout(6000);
                connection.setReadTimeout(9000);
                connection.setRequestProperty("Accept", "application/json");
                if (!token.isEmpty()) connection.setRequestProperty("Authorization", "Bearer " + token);
                int code = connection.getResponseCode();
                InputStream stream = code >= 200 && code < 300
                        ? connection.getInputStream() : connection.getErrorStream();
                String responseText = readAll(stream);
                JSONObject response = new JSONObject(responseText);
                ok = code >= 200 && code < 300 && response.optBoolean("ok", false);
                message = ok ? "Conectado a la nube Robad." : response.optString("message", "No se pudo conectar a la nube");
            } catch (Exception error) {
                message = "No se pudo conectar a la nube";
            } finally {
                if (connection != null) connection.disconnect();
            }
            final boolean connected = ok;
            final String result = message;
            mainHandler.post(() -> {
                testButton.setEnabled(true);
                connectionStatus.setText(result);
                connectionStatus.setTextColor(connected ? Color.rgb(32, 214, 208) : Color.rgb(255, 130, 130));
            });
        });
    }

    private String buildHealthEndpoint(String base) {
        String value = base;
        while (value.endsWith("/")) value = value.substring(0, value.length() - 1);
        if (value.endsWith("/api/translate")) value = value.substring(0, value.length() - "/api/translate".length());
        if (value.endsWith("/health")) return value;
        return value + "/health";
    }

    private String readAll(InputStream stream) throws Exception {
        if (stream == null) throw new IllegalStateException("Empty response");
        try (InputStream input = stream; ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[2048];
            int count;
            while ((count = input.read(buffer)) != -1) {
                if (output.size() + count > 32768) throw new IllegalStateException("Response too large");
                output.write(buffer, 0, count);
            }
            return new String(output.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    private int dp(int value) {
        return (int) (value * getResources().getDisplayMetrics().density + 0.5f);
    }
}
