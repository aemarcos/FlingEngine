package com.aemarcos.android;

import android.app.Activity;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.net.URI;
import java.util.HashMap;
import java.util.Map;

import io.socket.client.IO;
import io.socket.client.Socket;
import io.socket.emitter.Emitter;

/** Native Java real-time direct and group chat using the backend's existing /social namespace. */
public class ChatActivity extends Activity {
    private Socket socket;
    private boolean groupChat;
    private String friend;
    private String groupId;
    private LinearLayout messages;
    private EditText input;
    private TextView status;
    private final int white = 0xffffffff;
    private final int muted = 0xffb8bbc4;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        groupChat = getIntent().getBooleanExtra("is_group", false);
        friend = getIntent().getStringExtra("friend");
        groupId = getIntent().getStringExtra("group_id");
        buildUi();
        connect();
    }

    private void buildUi() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(0xff101216);
        LinearLayout header = new LinearLayout(this); header.setPadding(14, 12, 10, 12); header.setGravity(Gravity.CENTER_VERTICAL); header.setBackgroundColor(0xff17191f);
        Button back = new Button(this); back.setText("←"); back.setOnClickListener(v -> finish()); header.addView(back);
        LinearLayout titleBlock = new LinearLayout(this); titleBlock.setOrientation(LinearLayout.VERTICAL);
        TextView title = new TextView(this); title.setText(groupChat ? "CHAT DE GRUPO" : "MENSAJE DIRECTO"); title.setTextColor(white); title.setTextSize(15); title.setTypeface(null, 1);
        TextView target = new TextView(this); target.setText(groupChat ? groupId : "@" + friend); target.setTextColor(muted); target.setTextSize(11);
        titleBlock.addView(title); titleBlock.addView(target); header.addView(titleBlock, new LinearLayout.LayoutParams(0, -2, 1));
        status = new TextView(this); status.setText("Conectando…"); status.setTextColor(muted); status.setTextSize(11); header.addView(status); root.addView(header);

        ScrollView scroll = new ScrollView(this); messages = new LinearLayout(this); messages.setOrientation(LinearLayout.VERTICAL); messages.setPadding(12, 12, 12, 12); scroll.addView(messages);
        root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));

        LinearLayout composer = new LinearLayout(this); composer.setPadding(8, 7, 8, 7); composer.setGravity(Gravity.CENTER_VERTICAL); composer.setBackgroundColor(0xff1b1e25);
        input = new EditText(this); input.setSingleLine(true); input.setHint("Escribe un mensaje…"); input.setTextColor(white); input.setHintTextColor(muted); composer.addView(input, new LinearLayout.LayoutParams(0, -2, 1));
        Button send = new Button(this); send.setText("Enviar"); send.setOnClickListener(v -> send()); composer.addView(send); root.addView(composer);
        setContentView(root);
    }

    private void connect() {
        String base = getIntent().getStringExtra("server_url");
        String token = getIntent().getStringExtra("token");
        try {
            IO.Options options = new IO.Options();
            options.reconnection = true;
            options.timeout = 10000;
            Map<String, String> auth = new HashMap<>(); auth.put("token", token == null ? "" : token);
            options.auth = auth;
            socket = IO.socket(URI.create(base + "/social"), options);
            socket.on(Socket.EVENT_CONNECT, args -> runOnUiThread(() -> {
                status.setText("En línea"); status.setTextColor(0xff75dc91);
                requestHistory();
            }));
            socket.on(Socket.EVENT_CONNECT_ERROR, args -> runOnUiThread(() -> status.setText("No se pudo conectar")));
            socket.on("social:history", args -> runOnUiThread(() -> renderHistory(args)));
            socket.on("group:history", args -> runOnUiThread(() -> renderHistory(args)));
            socket.on("social:message", args -> runOnUiThread(() -> appendMessage(args)));
            socket.on("group:message", args -> runOnUiThread(() -> appendMessage(args)));
            socket.on("social:error", args -> runOnUiThread(() -> {
                JSONObject error = firstObject(args); if (error != null) toast(error.optString("message", "Error de chat."));
            }));
            socket.connect();
        } catch (Exception error) {
            status.setText("Conexión no disponible");
            toast(error.getMessage());
        }
    }

    private void requestHistory() {
        try {
            JSONObject payload = new JSONObject();
            if (groupChat) { payload.put("groupId", groupId); socket.emit("group:history", payload); }
            else { payload.put("with", friend); socket.emit("social:history", payload); }
        } catch (Exception error) { toast("No se pudo solicitar el historial."); }
    }

    private void send() {
        if (socket == null || !socket.connected()) { toast("El chat no está conectado."); return; }
        String message = input.getText().toString().trim();
        if (message.isEmpty()) return;
        try {
            JSONObject payload = new JSONObject();
            if (groupChat) { payload.put("groupId", groupId); payload.put("text", message); socket.emit("group:send", payload); }
            else { payload.put("to", friend); payload.put("text", message); socket.emit("social:send", payload); }
            input.setText("");
        } catch (Exception error) { toast("No se pudo enviar el mensaje."); }
    }

    private void renderHistory(Object[] args) {
        JSONObject root = firstObject(args); if (root == null) return;
        JSONArray list = root.optJSONArray("messages");
        messages.removeAllViews();
        if (list != null) for (int i = 0; i < list.length(); i++) {
            JSONObject item = list.optJSONObject(i); if (item != null) addMessage(item);
        }
        if (list == null || list.length() == 0) addLine("Todavía no hay mensajes. Escribe el primero.", muted, Gravity.CENTER);
    }

    private void appendMessage(Object[] args) {
        JSONObject item = firstObject(args); if (item == null) return;
        if (groupChat && !groupId.equals(item.optString("groupId"))) return;
        if (!groupChat) {
            String from = item.optString("from", item.optString("username"));
            String to = item.optString("to");
            if (!(friend.equalsIgnoreCase(from) || friend.equalsIgnoreCase(to))) return;
        }
        addMessage(item);
    }

    private void addMessage(JSONObject item) {
        String sender = item.optString("from", item.optString("username", "Jugador"));
        String message = item.optString("text", "");
        addLine(sender + ": " + message, white, Gravity.START);
    }

    private void addLine(String value, int color, int gravity) {
        TextView line = new TextView(this); line.setText(value); line.setTextColor(color); line.setTextSize(14); line.setPadding(9, 7, 9, 7); line.setGravity(gravity);
        messages.addView(line);
    }

    private JSONObject firstObject(Object[] args) {
        if (args == null || args.length == 0 || !(args[0] instanceof JSONObject)) return null;
        return (JSONObject) args[0];
    }

    private void toast(String value) { Toast.makeText(this, value, Toast.LENGTH_LONG).show(); }

    @Override protected void onDestroy() {
        if (socket != null) { socket.off(); socket.disconnect(); socket.close(); socket = null; }
        super.onDestroy();
    }
}
