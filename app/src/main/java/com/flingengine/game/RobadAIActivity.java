package com.flingengine.game;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Native Robad AI chat, writing and game-script assistant. */
public final class RobadAIActivity extends Activity {
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final JSONArray history = new JSONArray();
    private LinearLayout messages;
    private LinearLayout tabs;
    private LinearLayout mediaSetupPanel;
    private EditText pairingUrlField;
    private Button openLtxButton;
    private EditText promptField;
    private EditText promptField;
    private Button sendButton;
    private TextView modeLabel;
    private String apiBase;
    private String apiToken;
    private String username;
    private String selectedMode = "chat";
    private static final String LTX_PREFS = "robad_ai_ltx_remote";
    private static final String LTX_REMOTE_KEY = "remote_base";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        apiBase = getIntent().getStringExtra("api_base");
        apiToken = getIntent().getStringExtra("api_token");
        username = getIntent().getStringExtra("api_username");
        if (apiBase == null || apiToken == null || apiToken.length() != 64) {
            Toast.makeText(this, "Inicia sesión en Robad antes de abrir su IA.", Toast.LENGTH_LONG).show();
            finish();
            return;
        }
        getWindow().setStatusBarColor(Color.rgb(15, 25, 39));
        getWindow().setNavigationBarColor(Color.rgb(15, 25, 39));
        setContentView(buildUi());
        addMessage("ROBAD", "Hola. Soy Robad AI. Puedo conversar, ayudarte a escribir y preparar scripts de juegos para revisarlos en Robad Studio. La generación de imágenes y vídeos se conectará cuando el motor local de Ubuntu esté configurado.", true);
    }

    private View buildUi() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(12), dp(10), dp(12), dp(10));
        root.setBackgroundColor(Color.rgb(17, 17, 22));

        LinearLayout header = new LinearLayout(this);
        header.setGravity(Gravity.CENTER_VERTICAL);
        Button back = actionButton("‹", Color.rgb(45, 55, 70));
        back.setTextSize(25);
        back.setOnClickListener(v -> finish());
        header.addView(back, new LinearLayout.LayoutParams(dp(48), dp(46)));
        LinearLayout heading = new LinearLayout(this);
        heading.setOrientation(LinearLayout.VERTICAL);
        heading.setPadding(dp(10), 0, 0, 0);
        heading.addView(label("Robad AI", 21, Color.WHITE, true));
        heading.addView(label("Asistente del servidor Ubuntu", 12, Color.rgb(166, 190, 212), false));
        header.addView(heading, new LinearLayout.LayoutParams(0, -2, 1f));
        root.addView(header);

        modeLabel = label("Modo: Chat", 12, Color.rgb(190, 205, 220), false);
        modeLabel.setPadding(dp(4), dp(12), dp(4), dp(6));
        root.addView(modeLabel);

        HorizontalScrollView tabsScroll = new HorizontalScrollView(this);
        tabsScroll.setHorizontalScrollBarEnabled(false);
        tabs = new LinearLayout(this);
        tabs.setGravity(Gravity.CENTER_VERTICAL);
        tabs.addView(modeButton("Chat", "chat"));
        tabs.addView(modeButton("Escribir", "write"));
        tabs.addView(modeButton("Crear juego", "game"));
        tabs.addView(modeButton("Imagen", "image"));
        tabs.addView(modeButton("Vídeo", "video"));
        tabsScroll.addView(tabs);
        root.addView(tabsScroll);

        ScrollView conversationScroll = new ScrollView(this);
        conversationScroll.setFillViewport(false);
        conversationScroll.setBackground(rounded(Color.rgb(25, 28, 36), Color.rgb(54, 62, 75), 14));
        messages = new LinearLayout(this);
        messages.setOrientation(LinearLayout.VERTICAL);
        messages.setPadding(dp(10), dp(10), dp(10), dp(10));
        conversationScroll.addView(messages);
        LinearLayout.LayoutParams conversationParams = new LinearLayout.LayoutParams(-1, 0, 1f);
        conversationParams.topMargin = dp(10);
        root.addView(conversationScroll, conversationParams);

        TextView localNote = label("La app se conecta a tu servidor Robad. El modelo se ejecuta en Ubuntu; no se usa una clave de IA en el teléfono.", 11, Color.rgb(145, 168, 190), false);
        localNote.setPadding(dp(4), dp(8), dp(4), dp(8));
        root.addView(localNote);

        mediaSetupPanel = new LinearLayout(this);
        mediaSetupPanel.setOrientation(LinearLayout.VERTICAL);
        mediaSetupPanel.setPadding(dp(12), dp(12), dp(12), dp(12));
        mediaSetupPanel.setBackground(rounded(Color.rgb(27, 42, 55), Color.rgb(70, 99, 120), 12));
        TextView mediaInfo = label(
                "Generación privada en tu servidor Ubuntu. Activa Remote en LTX Desktop y pega aquí el enlace de emparejamiento que aparece en su QR. Robad abrirá el espacio local de imágenes y vídeos en esta misma app.",
                12, Color.rgb(221, 233, 242), false);
        mediaSetupPanel.addView(mediaInfo);
        pairingUrlField = new EditText(this);
        pairingUrlField.setHint("http://UBUNTU:41955/pairing?t=...");
        pairingUrlField.setHintTextColor(Color.rgb(145, 145, 158));
        pairingUrlField.setTextColor(Color.WHITE);
        pairingUrlField.setTextSize(13);
        pairingUrlField.setSingleLine(true);
        pairingUrlField.setInputType(android.text.InputType.TYPE_CLASS_TEXT | android.text.InputType.TYPE_TEXT_VARIATION_URI);
        pairingUrlField.setPadding(dp(10), 0, dp(10), 0);
        pairingUrlField.setBackground(rounded(Color.rgb(20, 25, 33), Color.rgb(75, 85, 100), 9));
        LinearLayout.LayoutParams pairingParams = new LinearLayout.LayoutParams(-1, dp(48));
        pairingParams.topMargin = dp(8);
        mediaSetupPanel.addView(pairingUrlField, pairingParams);
        openLtxButton = actionButton("Abrir generador local LTX", Color.rgb(40, 119, 91));
        openLtxButton.setOnClickListener(v -> openLtxWorkspace());
        LinearLayout.LayoutParams openLtxParams = new LinearLayout.LayoutParams(-1, dp(48));
        openLtxParams.topMargin = dp(8);
        mediaSetupPanel.addView(openLtxButton, openLtxParams);
        TextView mediaSaved = label(
                "Después del primer emparejamiento, Robad guarda solo la dirección del servidor. El código temporal del QR no se conserva.",
                11, Color.rgb(160, 184, 204), false);
        mediaSaved.setPadding(0, dp(8), 0, 0);
        mediaSetupPanel.addView(mediaSaved);
        mediaSetupPanel.setVisibility(View.GONE);
        LinearLayout.LayoutParams mediaPanelParams = new LinearLayout.LayoutParams(-1, -2);
        mediaPanelParams.topMargin = dp(10);
        root.addView(mediaSetupPanel, mediaPanelParams);

        promptField = new EditText(this);
        promptField.setHint("Escribe un mensaje para Robad...");
        promptField.setHintTextColor(Color.rgb(145, 145, 158));
        promptField.setTextColor(Color.WHITE);
        promptField.setTextSize(15);
        promptField.setMinLines(2);
        promptField.setMaxLines(5);
        promptField.setGravity(Gravity.TOP | Gravity.START);
        promptField.setPadding(dp(12), dp(10), dp(12), dp(10));
        promptField.setBackground(rounded(Color.rgb(26, 27, 35), Color.rgb(75, 85, 100), 12));
        root.addView(promptField, new LinearLayout.LayoutParams(-1, dp(90)));

        LinearLayout actions = new LinearLayout(this);
        actions.setGravity(Gravity.CENTER_VERTICAL);
        Button studio = actionButton("Abrir Studio", Color.rgb(114, 49, 62));
        studio.setOnClickListener(v -> startActivity(new Intent(this, RobadStudioActivity.class)));
        actions.addView(studio, new LinearLayout.LayoutParams(0, dp(48), 1f));
        sendButton = actionButton("Enviar", Color.rgb(34, 123, 190));
        sendButton.setOnClickListener(v -> sendPrompt());
        LinearLayout.LayoutParams sendParams = new LinearLayout.LayoutParams(0, dp(48), 1f);
        sendParams.leftMargin = dp(8);
        actions.addView(sendButton, sendParams);
        LinearLayout.LayoutParams actionsParams = new LinearLayout.LayoutParams(-1, -2);
        actionsParams.topMargin = dp(8);
        root.addView(actions, actionsParams);
        return root;
    }

    private Button modeButton(String title, String mode) {
        Button button = actionButton(title, mode.equals(selectedMode) ? Color.rgb(38, 115, 174) : Color.rgb(43, 45, 55));
        button.setTag(mode);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-2, dp(40));
        params.rightMargin = dp(6);
        button.setLayoutParams(params);
        button.setOnClickListener(v -> {
            selectedMode = mode;
            modeLabel.setText("Modo: " + title);
            boolean mediaMode = "image".equals(mode) || "video".equals(mode);
            promptField.setVisibility(mediaMode ? View.GONE : View.VISIBLE);
            sendButton.setVisibility(mediaMode ? View.GONE : View.VISIBLE);
            mediaSetupPanel.setVisibility(mediaMode ? View.VISIBLE : View.GONE);
            promptField.setHint(hintForMode(mode));
            for (int i = 0; tabs != null && i < tabs.getChildCount(); i++) {
                View child = tabs.getChildAt(i);
                if (child instanceof Button) {
                    boolean selected = mode.equals(child.getTag());
                    child.setBackground(rounded(selected ? Color.rgb(38, 115, 174) : Color.rgb(43, 45, 55), 0, 10));
                }
            }
        });
        return button;
    }

    private String hintForMode(String mode) {
        if ("write".equals(mode)) return "Describe el texto, guion o descripción que necesitas...";
        if ("game".equals(mode)) return "Describe el juego que quieres crear en Robad Studio...";
        if ("image".equals(mode)) return "Describe la imagen que quieres generar...";
        if ("video".equals(mode)) return "Describe el vídeo que quieres generar...";
        return "Escribe un mensaje para Robad...";
    }

    private void openLtxWorkspace() {
        String supplied = pairingUrlField == null || pairingUrlField.getText() == null
                ? "" : pairingUrlField.getText().toString().trim();
        String savedBase = getSharedPreferences(LTX_PREFS, MODE_PRIVATE).getString(LTX_REMOTE_KEY, "");
        String pairingUrl = "";
        String remoteBase = savedBase;
        if (!supplied.isEmpty()) {
            Uri pairing = Uri.parse(supplied);
            String scheme = pairing.getScheme();
            String host = pairing.getHost();
            int port = pairing.getPort();
            String token = pairing.getQueryParameter("t");
            if (scheme == null || (!"http".equalsIgnoreCase(scheme) && !"https".equalsIgnoreCase(scheme))
                    || host == null || host.trim().isEmpty() || pairing.getUserInfo() != null
                    || port != 41955 || !"/pairing".equals(pairing.getPath())
                    || token == null || !token.matches("[A-Za-z0-9_-]{16,256}")) {
                Toast.makeText(this, "Pega el enlace QR completo de LTX Desktop (puerto 41955).", Toast.LENGTH_LONG).show();
                return;
            }
            if (!isAllowedLtxHost(host)) {
                Toast.makeText(this, "El enlace debe apuntar al servidor Robad o a un host privado de tu red.", Toast.LENGTH_LONG).show();
                return;
            }
            remoteBase = scheme + "://" + pairing.getAuthority();
            pairingUrl = supplied;
            getSharedPreferences(LTX_PREFS, MODE_PRIVATE).edit().putString(LTX_REMOTE_KEY, remoteBase).apply();
        }
        if (remoteBase == null || remoteBase.trim().isEmpty()) {
            Toast.makeText(this, "Primero activa Remote en LTX Desktop en Ubuntu y pega el enlace de su QR.", Toast.LENGTH_LONG).show();
            return;
        }
        Uri saved = Uri.parse(remoteBase);
        if (saved.getHost() == null || saved.getPort() != 41955 || !isAllowedLtxHost(saved.getHost())) {
            Toast.makeText(this, "La dirección LTX guardada no es válida. Vuelve a emparejar el servidor.", Toast.LENGTH_LONG).show();
            return;
        }
        Intent intent = new Intent(this, RobadLtxRemoteActivity.class);
        intent.putExtra("ltx_remote_base", remoteBase);
        intent.putExtra("ltx_pairing_url", pairingUrl);
        startActivity(intent);
    }

    private boolean isAllowedLtxHost(String host) {
        String value = String.valueOf(host).toLowerCase(java.util.Locale.ROOT);
        try {
            Uri robad = Uri.parse(apiBase);
            if (robad.getHost() != null && value.equals(robad.getHost().toLowerCase(java.util.Locale.ROOT))) return true;
        } catch (Exception ignored) { }
        if ("localhost".equals(value) || value.endsWith(".local")) return true;
        if (value.startsWith("127.")) return true;
        String[] parts = value.split("\\.");
        if (parts.length != 4) return false;
        try {
            int a = Integer.parseInt(parts[0]);
            int b = Integer.parseInt(parts[1]);
            int c = Integer.parseInt(parts[2]);
            int d = Integer.parseInt(parts[3]);
            if (a < 0 || a > 255 || b < 0 || b > 255 || c < 0 || c > 255 || d < 0 || d > 255) return false;
            return a == 10 || (a == 192 && b == 168) || (a == 172 && b >= 16 && b <= 31);
        } catch (NumberFormatException ignored) {
            return false;
        }
    }

    private void sendPrompt() {
        String prompt = promptField.getText() == null ? "" : promptField.getText().toString().trim();
        if (prompt.isEmpty()) {
            Toast.makeText(this, "Escribe un mensaje primero.", Toast.LENGTH_SHORT).show();
            return;
        }
        if ("image".equals(selectedMode) || "video".equals(selectedMode)) {
            openLtxWorkspace();
            return;
        }
        JSONArray contextHistory = new JSONArray();
        for (int i = 0; i < history.length(); i++) {
            try { contextHistory.put(history.getJSONObject(i)); } catch (Exception ignored) { }
        }
        promptField.setText("");
        addMessage("TÚ", prompt, false);
        sendButton.setEnabled(false);
        sendButton.setText("Pensando...");
        try {
            JSONObject body = new JSONObject();
            body.put("mode", selectedMode);
            body.put("prompt", prompt);
            body.put("history", contextHistory);
            io.execute(() -> {
                try {
                    JSONObject result = RobadApiClient.request(
                            apiBase, "/api/robad-ai/assistant", "POST", body, apiToken, 10000, 120000);
                    String answer = result.optString("text", "Robad no devolvió texto.");
                    String code = result.optString("code", "");
                    JSONObject validation = result.optJSONObject("validation");
                    runOnUiThread(() -> {
                        addMessage("ROBAD", answer, true);
                        if (!code.isEmpty()) {
                            boolean valid = validation != null && validation.optBoolean("ok", false);
                            String detail = validation == null ? "Pendiente de validar" :
                                    (valid ? "Script validado en el entorno de prueba" :
                                            "Revisión necesaria: " + validation.optString("error", "la prueba no pasó"));
                            addCodeCard(code, detail);
                        }
                        sendButton.setEnabled(true);
                        sendButton.setText("Enviar");
                    });
                } catch (Exception error) {
                    runOnUiThread(() -> {
                        addMessage("ROBAD", "No pude conectar con el modelo local: " + error.getMessage(), true);
                        sendButton.setEnabled(true);
                        sendButton.setText("Enviar");
                    });
                }
            });
        } catch (Exception error) {
            sendButton.setEnabled(true);
            sendButton.setText("Enviar");
            addMessage("ROBAD", "No se pudo preparar la solicitud: " + error.getMessage(), true);
        }
    }

    private void addMessage(String author, String content, boolean assistant) {
        TextView bubble = label(author + "\n" + content, 14, Color.WHITE, false);
        bubble.setPadding(dp(12), dp(10), dp(12), dp(10));
        bubble.setBackground(rounded(assistant ? Color.rgb(39, 52, 66) : Color.rgb(48, 62, 78), 0, 12));
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2);
        params.topMargin = dp(7);
        messages.addView(bubble, params);
        if ("TÚ".equals(author) || "ROBAD".equals(author)) {
            try {
                JSONObject entry = new JSONObject();
                entry.put("role", assistant ? "assistant" : "user");
                entry.put("content", content);
                history.put(entry);
                while (history.length() > 12) history.remove(0);
            } catch (Exception ignored) { }
        }
    }

    private void addCodeCard(String code, String validationText) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(12), dp(10), dp(12), dp(10));
        box.setBackground(rounded(Color.rgb(22, 28, 35), Color.rgb(68, 88, 105), 12));
        TextView title = label("SCRIPT LUA · " + validationText, 12, Color.rgb(173, 220, 188), true);
        box.addView(title);
        TextView codeView = label(code, 12, Color.rgb(232, 235, 239), false);
        codeView.setTypeface(Typeface.MONOSPACE);
        codeView.setPadding(0, dp(8), 0, dp(8));
        box.addView(codeView);
        Button copy = actionButton("Copiar código", Color.rgb(67, 90, 113));
        copy.setOnClickListener(v -> {
            ClipboardManager clipboard = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            if (clipboard != null) {
                clipboard.setPrimaryClip(ClipData.newPlainText("Robad Lua", code));
                Toast.makeText(this, "Código copiado.", Toast.LENGTH_SHORT).show();
            }
        });
        box.addView(copy, new LinearLayout.LayoutParams(-1, dp(42)));
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2);
        params.topMargin = dp(8);
        messages.addView(box, params);
    }

    private Button actionButton(String text, int color) {
        Button button = new Button(this);
        button.setText(text);
        button.setAllCaps(false);
        button.setTextSize(13);
        button.setTextColor(Color.WHITE);
        button.setBackground(rounded(color, 0, 10));
        button.setPadding(dp(8), 0, dp(8), 0);
        return button;
    }

    private TextView label(String text, float size, int color, boolean bold) {
        TextView view = new TextView(this);
        view.setText(text);
        view.setTextSize(size);
        view.setTextColor(color);
        if (bold) view.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return view;
    }

    private GradientDrawable rounded(int color, int stroke, int radius) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(color);
        drawable.setCornerRadius(dp(radius));
        if (stroke != 0) drawable.setStroke(dp(1), stroke);
        return drawable;
    }

    private int dp(float value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    @Override
    protected void onDestroy() {
        io.shutdownNow();
        super.onDestroy();
    }
}
