package com.flingengine.game;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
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
    private EditText promptField;
    private Button sendButton;
    private TextView modeLabel;
    private String apiBase;
    private String apiToken;
    private String username;
    private String selectedMode = "chat";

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
            promptField.setHint(hintForMode(mode));
            for (int i = 0; tabs != null && i < tabs.getChildCount(); i++) {
                View child = tabs.getChildAt(i);
                if (child instanceof Button) {
                    boolean selected = mode.equals(child.getTag());
                    child.setBackground(rounded(selected ? Color.rgb(38, 115, 174) : Color.rgb(43, 45, 55), 0, 10));
                }
            }
            if ("image".equals(mode) || "video".equals(mode)) {
                addMessage("ROBAD", "La generación de " + title.toLowerCase() + " todavía no está conectada. Necesita un motor local y un flujo instalado en Ubuntu. No voy a fingir que generé un archivo cuando todavía no existe.", true);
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

    private void sendPrompt() {
        String prompt = promptField.getText() == null ? "" : promptField.getText().toString().trim();
        if (prompt.isEmpty()) {
            Toast.makeText(this, "Escribe un mensaje primero.", Toast.LENGTH_SHORT).show();
            return;
        }
        if ("image".equals(selectedMode) || "video".equals(selectedMode)) {
            addMessage("TÚ", prompt, false);
            addMessage("ROBAD", "La interfaz ya tiene este modo, pero falta instalar y configurar el generador local correspondiente en Ubuntu. Todavía no se creó ninguna imagen ni vídeo.", true);
            promptField.setText("");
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
