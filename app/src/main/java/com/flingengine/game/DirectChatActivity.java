package com.flingengine.game;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.DateFormat;
import java.util.Date;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** REST-backed private chat. Messages are persisted by Robad and sync outside gameplay. */
public class DirectChatActivity extends Activity {
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final Handler handler = new Handler();
    private String apiBase, apiToken, username;
    private TextView transcript, status;
    private EditText input;
    private ScrollView scroll;
    private String lastSignature = "";
    private boolean active = true;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        apiBase = getIntent().getStringExtra("api_base");
        apiToken = getIntent().getStringExtra("api_token");
        username = getIntent().getStringExtra("chat_with");
        buildUi();
        refresh();
        handler.postDelayed(poll, 3000L);
    }

    private int dp(float value) { return Math.round(value * getResources().getDisplayMetrics().density); }
    private GradientDrawable panel(int color) { GradientDrawable d = new GradientDrawable(); d.setColor(color); d.setCornerRadius(dp(12)); return d; }

    private void buildUi() {
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(12), dp(15), dp(12), dp(12)); root.setBackgroundColor(0xFF111116);
        TextView title = new TextView(this); title.setText(username); title.setTextColor(Color.WHITE); title.setTextSize(22); title.setTypeface(Typeface.DEFAULT, Typeface.BOLD); root.addView(title);
        status = new TextView(this); status.setText("Chat privado · Solo ustedes dos pueden escribir aquí"); status.setTextColor(0xFFB7B7C3); status.setTextSize(12); status.setPadding(0, dp(4), 0, dp(10)); root.addView(status);
        scroll = new ScrollView(this); transcript = new TextView(this); transcript.setTextColor(Color.WHITE); transcript.setTextSize(14);
        transcript.setPadding(dp(12), dp(12), dp(12), dp(12)); transcript.setBackground(panel(0xFF1B1B23));
        scroll.addView(transcript); root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));
        LinearLayout sendRow = new LinearLayout(this); sendRow.setGravity(Gravity.CENTER_VERTICAL); sendRow.setPadding(0, dp(10), 0, 0);
        input = new EditText(this); input.setSingleLine(true); input.setHint("Escribe un mensaje"); input.setTextColor(Color.WHITE); input.setHintTextColor(0xFF8A8A95); input.setPadding(dp(12), 0, dp(12), 0); input.setBackground(panel(0xFF272732));
        sendRow.addView(input, new LinearLayout.LayoutParams(0, dp(50), 1));
        Button send = new Button(this); send.setText("Enviar"); send.setAllCaps(false); send.setTextColor(Color.WHITE); send.setBackground(panel(0xFF2876CA));
        LinearLayout.LayoutParams sendParams = new LinearLayout.LayoutParams(dp(90), dp(50)); sendParams.leftMargin = dp(8); sendRow.addView(send, sendParams);
        send.setOnClickListener(v -> sendMessage()); root.addView(sendRow); setContentView(root);
    }

    private final Runnable poll = new Runnable() {
        @Override public void run() { if (!active || isFinishing()) return; refresh(); handler.postDelayed(this, 3000L); }
    };

    private void refresh() {
        io.execute(() -> {
            try {
                JSONObject result = RobadApiClient.request(apiBase, "/api/social/messages?with=" + java.net.URLEncoder.encode(username, "UTF-8"), "GET", null, apiToken);
                JSONArray messages = result.optJSONArray("messages");
                StringBuilder out = new StringBuilder();
                if (messages != null) {
                    for (int i = 0; i < messages.length(); i++) {
                        JSONObject m = messages.optJSONObject(i); if (m == null) continue;
                        String sender = m.optString("from", m.optString("username", "Jugador"));
                        String value = m.optString("text", "");
                        long at = m.optLong("at", 0L);
                        out.append(sender).append("\n").append(value);
                        if (at > 0) out.append("\n").append(DateFormat.getTimeInstance(DateFormat.SHORT).format(new Date(at)));
                        out.append("\n\n");
                    }
                }
                String rendered = out.length() == 0 ? "Todavía no hay mensajes. Saluda a tu amigo." : out.toString().trim();
                String signature = rendered;
                runOnUiThread(() -> {
                    if (!signature.equals(lastSignature)) {
                        lastSignature = signature; transcript.setText(rendered); scroll.post(() -> scroll.fullScroll(View.FOCUS_DOWN));
                    }
                    status.setText("Conectado a la conversación · Se actualiza automáticamente");
                });
            } catch (Exception e) { runOnUiThread(() -> status.setText("Sincronización pendiente: " + e.getMessage())); }
        });
    }

    private void sendMessage() {
        String value = input.getText().toString().trim();
        if (value.isEmpty()) return;
        if (value.length() > 180) { input.setError("Máximo 180 caracteres."); return; }
        input.setText("");
        io.execute(() -> {
            try {
                JSONObject body = new JSONObject(); body.put("to", username); body.put("text", value);
                RobadApiClient.request(apiBase, "/api/social/messages", "POST", body, apiToken);
                refresh();
            } catch (Exception e) { runOnUiThread(() -> Toast.makeText(this, e.getMessage(), Toast.LENGTH_LONG).show()); }
        });
    }

    @Override protected void onResume() { super.onResume(); active = true; handler.removeCallbacks(poll); handler.post(poll); }
    @Override protected void onPause() { active = false; handler.removeCallbacks(poll); super.onPause(); }
    @Override protected void onDestroy() { active = false; handler.removeCallbacksAndMessages(null); io.shutdownNow(); super.onDestroy(); }
}
