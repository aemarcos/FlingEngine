package com.flingengine.game;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.widget.ImageView;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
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

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Robad friend list with incoming requests and persistent private conversations. */
public class FriendsActivity extends Activity {
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private String apiBase;
    private String apiToken;
    private LinearLayout list;
    private TextView status;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        apiBase = getIntent().getStringExtra("api_base");
        apiToken = getIntent().getStringExtra("api_token");
        buildScreen();
        refreshFriends();
    }

    private int dp(float value) { return Math.round(value * getResources().getDisplayMetrics().density); }
    private GradientDrawable panel(int color) {
        GradientDrawable d = new GradientDrawable(); d.setColor(color); d.setCornerRadius(dp(14));
        d.setStroke(dp(1), 0xFF34343D); return d;
    }
    private TextView text(String value, int size, int color, boolean bold) {
        TextView t = new TextView(this); t.setText(value); t.setTextSize(size); t.setTextColor(color);
        if (bold) t.setTypeface(Typeface.DEFAULT, Typeface.BOLD); return t;
    }
    private Button button(String value, int color) {
        Button b = new Button(this); b.setText(value); b.setAllCaps(false); b.setTextColor(Color.WHITE);
        b.setTextSize(13); b.setBackground(panel(color)); return b;
    }

    private void buildScreen() {
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(16), dp(18), dp(16), dp(16)); root.setBackgroundColor(0xFF111116);
        TextView title = text("Amigos", 27, Color.WHITE, true); root.addView(title);
        TextView subtitle = text("Conecta y conversa. Mantén pulsado un amigo para bloquearlo o denunciarlo.", 13, 0xFFB9B9C4, false);
        subtitle.setPadding(0, dp(4), 0, dp(12)); root.addView(subtitle);
        Button add = button("＋  Agregar amigo", 0xFF343442);
        add.setOnClickListener(v -> showAddFriend()); root.addView(add, new LinearLayout.LayoutParams(-1, dp(48)));
        status = text("Cargando amigos…", 13, 0xFFB9B9C4, false); status.setPadding(0, dp(10), 0, dp(8)); root.addView(status);
        ScrollView scroll = new ScrollView(this); list = new LinearLayout(this); list.setOrientation(LinearLayout.VERTICAL);
        scroll.addView(list); root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));
        setContentView(root);
    }

    private void refreshFriends() {
        io.execute(() -> {
            try {
                JSONObject result = RobadApiClient.request(apiBase, "/api/friends", "GET", null, apiToken);
                runOnUiThread(() -> render(result));
            } catch (Exception e) { runOnUiThread(() -> status.setText("No se pudieron cargar los amigos: " + e.getMessage())); }
        });
    }

    private void render(JSONObject result) {
        list.removeAllViews();
        JSONArray incoming = result.optJSONArray("incoming");
        if (incoming != null && incoming.length() > 0) {
            addSection("SOLICITUDES RECIBIDAS");
            for (int i = 0; i < incoming.length(); i++) {
                JSONObject person = incoming.optJSONObject(i); if (person == null) continue;
                String username = person.optString("username", "Jugador");
                LinearLayout row = personRow(username, "Quiere agregarte");
                LinearLayout actions = new LinearLayout(this);
                Button accept = button("Aceptar", 0xFF18834D);
                Button reject = button("Rechazar", 0xFF5A3940);
                actions.addView(accept, new LinearLayout.LayoutParams(0, dp(42), 1));
                LinearLayout.LayoutParams rp = new LinearLayout.LayoutParams(0, dp(42), 1); rp.leftMargin = dp(6);
                actions.addView(reject, rp); row.addView(actions);
                accept.setOnClickListener(v -> respond(username, true));
                reject.setOnClickListener(v -> respond(username, false));
                addRow(row);
            }
        }
        addSection("TUS AMIGOS");
        JSONArray friends = result.optJSONArray("friends");
        if (friends == null || friends.length() == 0) {
            addRow(text("Todavía no tienes amigos. Agrégalos por su nombre de usuario.", 14, 0xFFB9B9C4, false));
        } else {
            for (int i = 0; i < friends.length(); i++) {
                JSONObject person = friends.optJSONObject(i); if (person == null) continue;
                String username = person.optString("username", "Jugador");
                String presence = person.optString("status", "Desconectado");
                if (person.optString("gameTitle", "").length() > 0) presence = "En " + person.optString("gameTitle");
                LinearLayout row = friendRow(username, presence);
                row.setOnClickListener(v -> openChat(username));
                row.setOnLongClickListener(v -> { showSafetyActions(username); return true; });
                addRow(row);
            }
        }
        status.setText((friends == null ? 0 : friends.length()) + " amigos · Los mensajes se guardan en Robad.");
    }

    private LinearLayout personRow(String username, String secondary) {
        LinearLayout row = new LinearLayout(this); row.setOrientation(LinearLayout.VERTICAL);
        row.setPadding(dp(12), dp(10), dp(12), dp(10)); row.setBackground(panel(0xFF1B1B23));
        TextView name = text(username, 16, Color.WHITE, true); row.addView(name);
        TextView sub = text(secondary, 12, 0xFFB5B5C0, false); sub.setPadding(0, dp(3), 0, 0); row.addView(sub);
        return row;
    }

    /** Friend card with the transparent golden chat mark supplied for Robad. */
    private LinearLayout friendRow(String username, String secondary) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(dp(12), dp(10), dp(10), dp(10));
        row.setBackground(panel(0xFF1B1B23));

        LinearLayout labels = new LinearLayout(this);
        labels.setOrientation(LinearLayout.VERTICAL);
        TextView name = text(username, 16, Color.WHITE, true);
        labels.addView(name);
        TextView sub = text(secondary, 12, 0xFFB5B5C0, false);
        sub.setPadding(0, dp(3), 0, 0);
        labels.addView(sub);
        row.addView(labels, new LinearLayout.LayoutParams(0, -2, 1));

        ImageView chat = new ImageView(this);
        chat.setImageResource(R.drawable.robad_chat_icon);
        chat.setScaleType(ImageView.ScaleType.FIT_CENTER);
        chat.setPadding(dp(8), dp(8), dp(8), dp(8));
        chat.setContentDescription("Abrir chat con " + username);
        chat.setBackground(panel(0xFF29251D));
        chat.setClickable(true);
        chat.setFocusable(true);
        chat.setOnClickListener(v -> openChat(username));
        LinearLayout.LayoutParams chatParams = new LinearLayout.LayoutParams(dp(48), dp(48));
        chatParams.leftMargin = dp(10);
        row.addView(chat, chatParams);
        return row;
    }

    private void addSection(String title) {
        TextView header = text(title, 12, 0xFF8CB9FF, true); header.setPadding(dp(2), dp(14), 0, dp(7)); list.addView(header);
    }
    private void addRow(View row) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, -2); p.bottomMargin = dp(8); list.addView(row, p);
    }

    private void showAddFriend() {
        EditText field = new EditText(this); field.setSingleLine(true); field.setHint("Nombre de usuario");
        new AlertDialog.Builder(this).setTitle("Agregar amigo").setView(field)
            .setNegativeButton("Cancelar", null).setPositiveButton("Enviar solicitud", (d, w) -> {
                String name = field.getText().toString().trim(); if (name.isEmpty()) return;
                io.execute(() -> {
                    try {
                        JSONObject body = new JSONObject(); body.put("username", name);
                        JSONObject r = RobadApiClient.request(apiBase, "/api/friends/request", "POST", body, apiToken);
                        runOnUiThread(() -> { Toast.makeText(this, r.optString("message", "Solicitud enviada."), Toast.LENGTH_LONG).show(); refreshFriends(); });
                    } catch (Exception e) { runOnUiThread(() -> Toast.makeText(this, e.getMessage(), Toast.LENGTH_LONG).show()); }
                });
            }).show();
    }

    private void respond(String username, boolean accept) {
        io.execute(() -> {
            try {
                JSONObject body = new JSONObject(); body.put("username", username); body.put("accept", accept);
                JSONObject r = RobadApiClient.request(apiBase, "/api/friends/respond", "POST", body, apiToken);
                runOnUiThread(() -> { Toast.makeText(this, r.optString("message", "Actualizado."), Toast.LENGTH_SHORT).show(); refreshFriends(); });
            } catch (Exception e) { runOnUiThread(() -> Toast.makeText(this, e.getMessage(), Toast.LENGTH_LONG).show()); }
        });
    }

    private void showSafetyActions(String username) {
        new AlertDialog.Builder(this)
            .setTitle(username)
            .setItems(new String[] { "Bloquear jugador", "Denunciar jugador" }, (dialog, choice) -> {
                if (choice == 0) confirmBlockUser(username);
                else chooseReportReason(username);
            }).show();
    }

    private void confirmBlockUser(String username) {
        new AlertDialog.Builder(this)
            .setTitle("Bloquear a " + username)
            .setMessage("Este jugador dejará de poder enviarte solicitudes y mensajes privados. También se eliminará de tu lista de amigos.")
            .setNegativeButton("Cancelar", null)
            .setPositiveButton("Bloquear", (dialog, which) -> io.execute(() -> {
                try {
                    JSONObject body = new JSONObject(); body.put("username", username);
                    JSONObject result = RobadApiClient.request(apiBase, "/api/users/block", "POST", body, apiToken);
                    runOnUiThread(() -> { Toast.makeText(this, result.optString("message", "Jugador bloqueado."), Toast.LENGTH_LONG).show(); refreshFriends(); });
                } catch (Exception error) {
                    runOnUiThread(() -> Toast.makeText(this, error.getMessage(), Toast.LENGTH_LONG).show());
                }
            })).show();
    }

    private void chooseReportReason(String username) {
        String[] labels = { "Acoso o intimidación", "Contacto o contenido sexual inapropiado", "Pide datos personales o contacto externo", "Amenazas", "Estafa o intento de robar la cuenta", "Otro problema" };
        String[] categories = { "harassment", "sexual-safety", "personal-information", "threat", "scam", "other" };
        new AlertDialog.Builder(this)
            .setTitle("Denunciar a " + username)
            .setItems(labels, (dialog, which) -> io.execute(() -> {
                try {
                    JSONObject body = new JSONObject();
                    body.put("username", username);
                    body.put("category", categories[which]);
                    body.put("description", "Denuncia enviada desde la lista de amigos de Robad.");
                    JSONObject result = RobadApiClient.request(apiBase, "/api/users/report", "POST", body, apiToken);
                    runOnUiThread(() -> Toast.makeText(this, result.optString("message", "Denuncia enviada."), Toast.LENGTH_LONG).show());
                } catch (Exception error) {
                    runOnUiThread(() -> Toast.makeText(this, error.getMessage(), Toast.LENGTH_LONG).show());
                }
            })).show();
    }

    private void openChat(String username) {
        Intent intent = new Intent(this, DirectChatActivity.class);
        intent.putExtra("api_base", apiBase); intent.putExtra("api_token", apiToken); intent.putExtra("chat_with", username);
        startActivity(intent);
    }

    @Override protected void onDestroy() { io.shutdownNow(); super.onDestroy(); }
}
