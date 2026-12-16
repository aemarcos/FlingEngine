package com.robad.ai;

import android.app.Activity;
import android.app.AlertDialog;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;

public class MainActivity extends Activity {
    private static final int BG = Color.rgb(7, 17, 30);
    private static final int PANEL = Color.rgb(15, 30, 48);
    private static final int PANEL_2 = Color.rgb(20, 39, 60);
    private static final int TEXT = Color.rgb(235, 245, 255);
    private static final int MUTED = Color.rgb(147, 169, 190);
    private static final int CYAN = Color.rgb(97, 217, 255);
    private static final int GREEN = Color.rgb(105, 232, 176);
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private android.content.SharedPreferences prefs;
    private LinearLayout root;
    private LinearLayout content;
    private LinearLayout nav;
    private LinearLayout chatMessages;
    private EditText chatInput;
    private CheckBox thinkMore;
    private String currentPage = "chat";
    private String selectedProjectId = "";
    private String selectedProjectName = "";

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(BG);
        getWindow().setNavigationBarColor(BG);
        prefs = getSharedPreferences("robad_ai", MODE_PRIVATE);
        buildShell();
        showPage("chat");
    }

    private void buildShell() {
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(BG);
        root.setPadding(dp(16), dp(8), dp(16), dp(10));

        LinearLayout top = new LinearLayout(this);
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.setPadding(0, dp(8), 0, dp(14));
        TextView brand = text("ROBAD", 21, TEXT, true);
        TextView ai = text(" AI", 21, CYAN, true);
        LinearLayout brandWrap = new LinearLayout(this);
        brandWrap.setGravity(Gravity.CENTER_VERTICAL);
        brandWrap.addView(brand);
        brandWrap.addView(ai);
        top.addView(brandWrap, new LinearLayout.LayoutParams(0, -2, 1));
        TextView server = text("● " + (prefs.getString("server", "").isEmpty() ? "SIN SERVIDOR" : "SERVIDOR"), 10,
                prefs.getString("server", "").isEmpty() ? MUTED : GREEN, true);
        server.setPadding(dp(10), dp(8), dp(10), dp(8));
        server.setBackground(shape(PANEL_2, 40));
        server.setOnClickListener(v -> showServerDialog());
        top.addView(server);
        root.addView(top);

        content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        root.addView(content, new LinearLayout.LayoutParams(-1, 0, 1));

        nav = new LinearLayout(this);
        nav.setGravity(Gravity.CENTER);
        nav.setPadding(0, dp(8), 0, 0);
        root.addView(nav, new LinearLayout.LayoutParams(-1, dp(58)));
        setContentView(root);
        buildNav();
    }

    private void buildNav() {
        nav.removeAllViews();
        addNav("⌂", "Chat", "chat");
        addNav("▦", "Proyectos", "projects");
        addNav("✦", "Herramientas", "tools");
        addNav("●", "Cuenta", "account");
    }

    private void addNav(String icon, String label, String page) {
        LinearLayout item = new LinearLayout(this);
        item.setOrientation(LinearLayout.VERTICAL);
        item.setGravity(Gravity.CENTER);
        TextView i = text(icon, 19, currentPage.equals(page) ? CYAN : MUTED, true);
        TextView t = text(label, 10, currentPage.equals(page) ? TEXT : MUTED, true);
        item.addView(i);
        item.addView(t);
        item.setOnClickListener(v -> showPage(page));
        nav.addView(item, new LinearLayout.LayoutParams(0, -1, 1));
    }

    private void showPage(String page) {
        currentPage = page;
        buildNav();
        content.removeAllViews();
        switch (page) {
            case "projects": showProjects(); break;
            case "tools": showTools(); break;
            case "account": showAccount(); break;
            default: showChat(); break;
        }
    }

    private void showChat() {
        addHeader("Tu asistente", "Habla con Robad AI y trabaja en varios pasos.");
        LinearLayout status = panel();
        status.addView(text("MODELO DEL SERVIDOR", 10, CYAN, true));
        status.addView(text("Ubuntu · modelo local · sin OpenAI API", 14, TEXT, true));
        status.addView(text("GPT‑6 Astra no se ejecuta en este servidor. Puedes conectar un modelo local y añadir una integración oficial más adelante.", 12, MUTED, false));
        content.addView(status);

        ScrollView scroll = new ScrollView(this);
        LinearLayout.LayoutParams scrollLp = new LinearLayout.LayoutParams(-1, 0, 1);
        scrollLp.topMargin = dp(10);
        scroll.setLayoutParams(scrollLp);
        chatMessages = new LinearLayout(this);
        chatMessages.setOrientation(LinearLayout.VERTICAL);
        scroll.addView(chatMessages);
        content.addView(scroll);

        if (chatMessages.getChildCount() == 0) {
            addBubble("Robad AI", "Hola. Conecta el servidor Ubuntu desde el indicador superior para activar el chat, los proyectos y las herramientas.", false);
        }

        LinearLayout composer = panel();
        composer.setPadding(dp(10), dp(8), dp(10), dp(8));
        thinkMore = new CheckBox(this);
        thinkMore.setText("Pensar más");
        thinkMore.setTextColor(CYAN);
        thinkMore.setTextSize(12);
        composer.addView(thinkMore);
        LinearLayout row = new LinearLayout(this);
        row.setGravity(Gravity.CENTER_VERTICAL);
        chatInput = edit("Escribe tu tarea…", false);
        row.addView(chatInput, new LinearLayout.LayoutParams(0, dp(48), 1));
        Button send = button("Enviar");
        send.setOnClickListener(v -> sendChat());
        LinearLayout.LayoutParams sendLp = new LinearLayout.LayoutParams(dp(86), dp(46));
        sendLp.leftMargin = dp(8);
        row.addView(send, sendLp);
        composer.addView(row);
        LinearLayout.LayoutParams cLp = new LinearLayout.LayoutParams(-1, -2);
        cLp.topMargin = dp(8);
        content.addView(composer, cLp);
    }

    private void sendChat() {
        if (chatInput == null) return;
        String message = chatInput.getText().toString().trim();
        if (message.isEmpty()) return;
        boolean think = thinkMore != null && thinkMore.isChecked();
        addBubble("Tú", message, true);
        chatInput.setText("");
        if (!hasServer()) {
            addBubble("Robad AI", "Falta configurar la dirección de tu servidor Ubuntu. Toca el indicador de arriba.", false);
            return;
        }
        addBubble("Robad AI", "Conectando con el modelo local…", false);
        JSONObject body = new JSONObject();
        try {
            body.put("message", message);
            body.put("think_more", think);
        } catch (Exception ignored) {}
        request("POST", "/chat", body, result -> {
            String answer = result.optString("message", "El servidor respondió sin texto.");
            addBubble("Robad AI · " + result.optString("model", "modelo local"), answer, false);
        }, error -> addBubble("Robad AI", "No se pudo completar la tarea: " + error, false));
    }

    private void addBubble(String who, String message, boolean mine) {
        if (chatMessages == null) return;
        LinearLayout bubble = new LinearLayout(this);
        bubble.setOrientation(LinearLayout.VERTICAL);
        bubble.setPadding(dp(13), dp(11), dp(13), dp(11));
        bubble.setBackground(shape(mine ? Color.rgb(20, 66, 91) : PANEL, 16));
        TextView name = text(who, 11, mine ? CYAN : GREEN, true);
        TextView body = text(message, 14, TEXT, false);
        body.setPadding(0, dp(4), 0, 0);
        bubble.addView(name);
        bubble.addView(body);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2);
        lp.bottomMargin = dp(8);
        chatMessages.addView(bubble, lp);
    }

    private void showProjects() {
        addHeader("Proyectos", "Organiza ideas, tareas y trabajos guardados.");
        Button add = button("+ Nuevo proyecto");
        add.setOnClickListener(v -> createProjectDialog());
        content.addView(add);
        if (!hasServer()) {
            content.addView(note("Conecta tu servidor Ubuntu para guardar proyectos en tu cuenta Robad."));
            return;
        }
        request("GET", "/projects", null, result -> {
            JSONArray list = result.optJSONArray("projects");
            if (list == null || list.length() == 0) {
                content.addView(note("Todavía no tienes proyectos. Crea el primero."));
                return;
            }
            for (int i = 0; i < list.length(); i++) {
                JSONObject project = list.optJSONObject(i);
                if (project == null) continue;
                String id = project.optString("id");
                String name = project.optString("name", "Proyecto");
                String description = project.optString("description", "");
                LinearLayout card = panel();
                card.addView(text(name, 16, TEXT, true));
                card.addView(text(description.isEmpty() ? "Sin descripción" : description, 12, MUTED, false));
                Button tasks = button("Abrir tareas");
                tasks.setOnClickListener(v -> openTasks(id, name));
                card.addView(tasks);
                LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2);
                lp.topMargin = dp(10);
                content.addView(card, lp);
            }
        }, error -> content.addView(note("No se pudieron cargar los proyectos: " + error)));
    }

    private void createProjectDialog() {
        if (!hasServer()) { toast("Primero conecta tu servidor Ubuntu."); return; }
        EditText name = edit("Nombre del proyecto", false);
        EditText desc = edit("Descripción (opcional)", false);
        LinearLayout wrap = new LinearLayout(this);
        wrap.setOrientation(LinearLayout.VERTICAL);
        wrap.setPadding(dp(20), dp(8), dp(20), 0);
        wrap.addView(name);
        wrap.addView(desc);
        new AlertDialog.Builder(this).setTitle("Nuevo proyecto").setView(wrap)
                .setNegativeButton("Cancelar", null)
                .setPositiveButton("Crear", (d, w) -> {
                    JSONObject body = new JSONObject();
                    try { body.put("name", name.getText().toString().trim()); body.put("description", desc.getText().toString().trim()); } catch (Exception ignored) {}
                    request("POST", "/projects", body, r -> showPage("projects"), e -> toast("Error: " + e));
                }).show();
    }

    private void openTasks(String projectId, String projectName) {
        selectedProjectId = projectId;
        selectedProjectName = projectName;
        content.removeAllViews();
        addHeader(projectName, "Tareas de este proyecto.");
        Button add = button("+ Añadir tarea");
        add.setOnClickListener(v -> createTaskDialog());
        content.addView(add);
        request("GET", "/projects/" + projectId + "/tasks", null, result -> {
            JSONArray tasks = result.optJSONArray("tasks");
            if (tasks == null || tasks.length() == 0) content.addView(note("Este proyecto todavía no tiene tareas."));
            else for (int i=0; i<tasks.length(); i++) {
                JSONObject task = tasks.optJSONObject(i);
                if (task == null) continue;
                LinearLayout card = panel();
                card.addView(text(task.optString("title", "Tarea"), 15, TEXT, true));
                card.addView(text(task.optString("description", ""), 12, MUTED, false));
                content.addView(card);
            }
        }, error -> content.addView(note("No se pudieron cargar las tareas: " + error)));
    }

    private void createTaskDialog() {
        EditText title = edit("Título de la tarea", false);
        EditText desc = edit("Detalles", false);
        LinearLayout wrap = new LinearLayout(this);
        wrap.setOrientation(LinearLayout.VERTICAL);
        wrap.setPadding(dp(20), dp(8), dp(20), 0);
        wrap.addView(title); wrap.addView(desc);
        new AlertDialog.Builder(this).setTitle("Nueva tarea").setView(wrap)
                .setNegativeButton("Cancelar", null)
                .setPositiveButton("Guardar", (d,w) -> {
                    JSONObject body = new JSONObject();
                    try { body.put("title", title.getText().toString().trim()); body.put("description", desc.getText().toString().trim()); } catch (Exception ignored) {}
                    request("POST", "/projects/" + selectedProjectId + "/tasks", body,
                            r -> openTasks(selectedProjectId, selectedProjectName), e -> toast("Error: " + e));
                }).show();
    }

    private void showTools() {
        addHeader("Herramientas", "Conexiones para ampliar las capacidades de Robad AI.");
        toolCard("MCP · Model Context Protocol", "Conecta herramientas externas al servidor Robad.", "Puente MCP incluido");
        toolCard("Generación de imágenes", "Motor de imágenes opcional en el servidor.", "Requiere configurar un motor");
        toolCard("Generación de videos", "Cola de trabajos de video y motor compatible.", "Requiere configurar un motor");
        toolCard("Archivos y documentos", "Preparado para añadir lectura y análisis de archivos.", "Integración pendiente");
        toolCard("Búsqueda web", "Conector externo opcional para búsquedas actuales.", "Integración pendiente");
        if (hasServer()) {
            Button refresh = button("Comprobar herramientas del servidor");
            refresh.setOnClickListener(v -> request("GET", "/tools", null, r -> {
                toast("Servidor: " + r.optString("status", "conectado") + " · MCP: " + r.optString("mcp", "no configurado"));
            }, e -> toast("No se pudo comprobar: " + e)));
            content.addView(refresh);
        } else content.addView(note("Configura el servidor desde el indicador superior para consultar las conexiones."));
    }

    private void toolCard(String title, String description, String state) {
        LinearLayout card = panel();
        LinearLayout row = new LinearLayout(this);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.addView(text(title, 14, TEXT, true), new LinearLayout.LayoutParams(0, -2, 1));
        TextView status = text(state, 10, CYAN, true);
        status.setGravity(Gravity.CENTER);
        status.setPadding(dp(8), dp(6), dp(8), dp(6));
        status.setBackground(shape(PANEL_2, 20));
        row.addView(status);
        card.addView(row);
        card.addView(text(description, 12, MUTED, false));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2);
        lp.bottomMargin = dp(9);
        content.addView(card, lp);
    }

    private void showAccount() {
        addHeader("Cuenta Robad", "Tu perfil y la conexión al servidor.");
        String username = prefs.getString("username", "");
        if (!prefs.getString("token", "").isEmpty()) {
            LinearLayout card = panel();
            card.addView(text("Sesión iniciada", 11, GREEN, true));
            card.addView(text(username, 20, TEXT, true));
            Button logout = button("Cerrar sesión");
            logout.setOnClickListener(v -> {
                prefs.edit().remove("token").remove("username").apply();
                showPage("account");
            });
            card.addView(logout);
            content.addView(card);
        } else {
            LinearLayout card = panel();
            card.addView(text("Crea tu cuenta o inicia sesión", 15, TEXT, true));
            EditText user = edit("Nombre de usuario", false);
            EditText pass = edit("Contraseña", true);
            card.addView(user);
            card.addView(pass);
            Button login = button("Iniciar sesión");
            login.setOnClickListener(v -> authenticate(user.getText().toString(), pass.getText().toString(), false));
            Button register = outlineButton("Crear cuenta Robad");
            register.setOnClickListener(v -> authenticate(user.getText().toString(), pass.getText().toString(), true));
            card.addView(login);
            card.addView(register);
            content.addView(card);
        }
        LinearLayout server = panel();
        server.addView(text("Servidor Ubuntu", 15, TEXT, true));
        String url = prefs.getString("server", "");
        server.addView(text(url.isEmpty() ? "No configurado" : url, 12, MUTED, false));
        Button config = outlineButton("Configurar dirección del servidor");
        config.setOnClickListener(v -> showServerDialog());
        server.addView(config);
        content.addView(server);
    }

    private void authenticate(String username, String password, boolean register) {
        if (!hasServer()) { toast("Configura primero el servidor."); return; }
        JSONObject body = new JSONObject();
        try { body.put("username", username.trim()); body.put("password", password); } catch (Exception ignored) {}
        request("POST", register ? "/auth/register" : "/auth/login", body, result -> {
            prefs.edit().putString("token", result.optString("access_token"))
                    .putString("username", result.optString("username", username.trim())).apply();
            toast(register ? "Cuenta Robad creada." : "Sesión iniciada.");
            showPage("account");
        }, error -> toast("No se pudo autenticar: " + error));
    }

    private void addHeader(String title, String subtitle) {
        TextView h = text(title, 24, TEXT, true);
        TextView sub = text(subtitle, 12, MUTED, false);
        sub.setPadding(0, dp(3), 0, dp(12));
        content.addView(h);
        content.addView(sub);
    }

    private LinearLayout panel() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(14), dp(13), dp(14), dp(13));
        box.setBackground(shape(PANEL, 18));
        return box;
    }

    private TextView note(String value) {
        TextView t = text(value, 13, MUTED, false);
        t.setPadding(dp(12), dp(16), dp(12), dp(16));
        return t;
    }

    private TextView text(String value, float size, int color, boolean bold) {
        TextView t = new TextView(this);
        t.setText(value);
        t.setTextColor(color);
        t.setTextSize(size);
        if (bold) t.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return t;
    }

    private EditText edit(String hint, boolean password) {
        EditText e = new EditText(this);
        e.setSingleLine(!hint.startsWith("Detalles") && !hint.startsWith("Descripción"));
        e.setTextColor(TEXT);
        e.setHintTextColor(MUTED);
        e.setTextSize(14);
        e.setHint(hint);
        e.setPadding(dp(11), dp(5), dp(11), dp(5));
        e.setBackground(shape(PANEL_2, 12));
        if (password) e.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2);
        lp.bottomMargin = dp(8);
        e.setLayoutParams(lp);
        return e;
    }

    private Button button(String label) {
        Button b = new Button(this);
        b.setText(label);
        b.setTextAllCaps(false);
        b.setTextColor(Color.rgb(5, 24, 37));
        b.setTextSize(13);
        b.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        b.setPadding(dp(12), 0, dp(12), 0);
        b.setBackground(shape(CYAN, 14));
        return b;
    }

    private Button outlineButton(String label) {
        Button b = new Button(this);
        b.setText(label);
        b.setTextAllCaps(false);
        b.setTextColor(CYAN);
        b.setTextSize(13);
        b.setBackground(shape(PANEL_2, 14));
        return b;
    }

    private GradientDrawable shape(int color, int radius) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(color);
        d.setCornerRadius(dp(radius));
        return d;
    }

    private int dp(float value) { return (int)(value * getResources().getDisplayMetrics().density + 0.5f); }
    private boolean hasServer() { return !prefs.getString("server", "").trim().isEmpty(); }

    private void showServerDialog() {
        EditText input = edit("https://tu-dominio.com", false);
        input.setText(prefs.getString("server", ""));
        new AlertDialog.Builder(this).setTitle("Servidor público Robad AI")
                .setMessage("Introduce la dirección HTTPS de tu servidor Ubuntu. Para pruebas locales también puedes usar una URL HTTP.")
                .setView(input)
                .setNegativeButton("Cancelar", null)
                .setPositiveButton("Guardar", (d,w) -> {
                    String value = input.getText().toString().trim().replaceAll("/+$", "");
                    prefs.edit().putString("server", value).apply();
                    buildShell();
                    showPage(currentPage);
                }).show();
    }

    private interface RequestCallback { void done(JSONObject result); }
    private interface ErrorCallback { void failed(String error); }

    private void request(String method, String path, JSONObject body, RequestCallback success, ErrorCallback failure) {
        String base = prefs.getString("server", "").trim();
        if (base.isEmpty()) { failure.failed("Servidor no configurado"); return; }
        io.execute(() -> {
            HttpURLConnection connection = null;
            try {
                URL url = new URL(base + path);
                connection = (HttpURLConnection) url.openConnection();
                connection.setRequestMethod(method);
                connection.setConnectTimeout(10000);
                connection.setReadTimeout(120000);
                connection.setRequestProperty("Accept", "application/json");
                String token = prefs.getString("token", "");
                if (!token.isEmpty()) connection.setRequestProperty("Authorization", "Bearer " + token);
                if (body != null) {
                    connection.setDoOutput(true);
                    connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                    byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
                    try (OutputStream os = connection.getOutputStream()) { os.write(bytes); }
                }
                int code = connection.getResponseCode();
                InputStream stream = code >= 200 && code < 400 ? connection.getInputStream() : connection.getErrorStream();
                StringBuilder out = new StringBuilder();
                if (stream != null) {
                    try (BufferedReader br = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
                        String line;
                        while ((line = br.readLine()) != null) out.append(line);
                    }
                }
                JSONObject result = out.length() == 0 ? new JSONObject() : new JSONObject(out.toString());
                if (code < 200 || code >= 300) throw new Exception(result.optString("detail", "HTTP " + code));
                runOnUiThread(() -> success.done(result));
            } catch (Exception ex) {
                String message = ex.getMessage() == null ? "Error de conexión" : ex.getMessage();
                runOnUiThread(() -> failure.failed(message));
            } finally {
                if (connection != null) connection.disconnect();
            }
        });
    }

    private void toast(String value) { runOnUiThread(() -> Toast.makeText(this, value, Toast.LENGTH_LONG).show()); }

    @Override protected void onDestroy() {
        io.shutdownNow();
        super.onDestroy();
    }
}
