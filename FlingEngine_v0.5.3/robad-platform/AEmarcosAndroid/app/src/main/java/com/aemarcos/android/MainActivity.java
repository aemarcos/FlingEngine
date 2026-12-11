package com.aemarcos.android;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Color;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.SeekBar;
import android.widget.Spinner;
import android.widget.ArrayAdapter;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.Locale;
import java.text.DateFormat;
import java.util.Date;

public class MainActivity extends Activity {
    private static final int PICK_FACE = 1101;
    private static final int PICK_SHORT = 1102;
    private static final int PICK_MODEL = 1103;
    private static final String DEFAULT_SCRIPT = "function onPlayerJoin(playerName)\n  game.Broadcast(\"Bienvenido a mi experiencia de AEmarcos\")\nend";
    private final int bg = Color.rgb(16, 18, 22);
    private final int panel = Color.rgb(29, 32, 39);
    private final int accent = Color.rgb(201, 112, 51);
    private SessionStore store;
    private ApiClient api;
    private LinearLayout root;
    private LinearLayout content;
    private TextView connectionLabel;
    private String activeSection = "games";
    private String selectedShortId = "";
    private String pendingShortTitle = "";
    private String pendingShortCaption = "";
    private String pendingShortAudio = "";
    private String pendingModelName = "";
    private JSONObject pendingModelPlacement = new JSONObject();

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(Color.rgb(19, 21, 26));
        getWindow().setNavigationBarColor(Color.rgb(19, 21, 26));
        store = new SessionStore(this);
        api = new ApiClient(this, store);
        buildShell();
        checkServer();
        showGames();
        if (store.getToken().isEmpty()) showAccountHint();
    }

    private void buildShell() {
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(bg);

        LinearLayout header = new LinearLayout(this);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(dp(16), dp(12), dp(12), dp(12));
        header.setBackgroundColor(Color.rgb(23, 25, 31));
        TextView brand = text("Robad 2014", 20, Color.WHITE, true);
        header.addView(brand, new LinearLayout.LayoutParams(0, -2, 1));
        connectionLabel = text("Comprobando servidor…", 11, Color.LTGRAY, false);
        header.addView(connectionLabel);
        Button settings = smallButton("⚙");
        settings.setOnClickListener(v -> showConnectionSettings());
        header.addView(settings);
        root.addView(header);

        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(dp(14), dp(14), dp(14), dp(24));
        scroll.addView(content);
        root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));

        LinearLayout nav = new LinearLayout(this);
        nav.setPadding(dp(4), dp(5), dp(4), dp(5));
        nav.setBackgroundColor(Color.rgb(23, 25, 31));
        String[][] items = {{"Juegos", "games"}, {"Social", "social"}, {"Studio", "studio"}, {"Avatar", "avatar"}, {"Más", "more"}};
        for (String[] item : items) {
            Button button = smallButton(item[0]);
            button.setTextSize(11);
            button.setOnClickListener(v -> navigate(item[1]));
            nav.addView(button, new LinearLayout.LayoutParams(0, dp(48), 1));
        }
        root.addView(nav);
        setContentView(root);
    }

    private void navigate(String section) {
        activeSection = section;
        switch (section) {
            case "social": showSocial(); break;
            case "studio": showStudio(); break;
            case "avatar": showAvatar(); break;
            case "more": showMore(); break;
            default: showGames();
        }
    }

    private void reset(String title, String subtitle) {
        content.removeAllViews();
        addTitle(title, subtitle);
    }

    private void addTitle(String title, String subtitle) {
        addText(content, title, 23, Color.WHITE, true, 0, 2);
        if (subtitle != null && !subtitle.isEmpty()) addText(content, subtitle, 13, Color.LTGRAY, false, 0, 12);
    }

    private void addSection(String title) {
        TextView label = text(title, 15, Color.rgb(235, 174, 121), true);
        label.setPadding(0, dp(16), 0, dp(7));
        content.addView(label);
    }

    private TextView addText(LinearLayout parent, String value, int size, int color, boolean bold, int top, int bottom) {
        TextView view = text(value, size, color, bold);
        view.setPadding(0, dp(top), 0, dp(bottom));
        parent.addView(view);
        return view;
    }

    private TextView text(String value, int size, int color, boolean bold) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(size);
        view.setTextColor(color);
        if (bold) view.setTypeface(null, android.graphics.Typeface.BOLD);
        return view;
    }

    private Button button(String label, Runnable action) {
        Button view = new Button(this);
        view.setText(label);
        view.setAllCaps(false);
        view.setTextColor(Color.WHITE);
        view.setBackgroundTintList(android.content.res.ColorStateList.valueOf(accent));
        view.setOnClickListener(v -> action.run());
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, dp(48));
        params.topMargin = dp(6);
        content.addView(view, params);
        return view;
    }

    private Button smallButton(String label) {
        Button view = new Button(this);
        view.setText(label);
        view.setAllCaps(false);
        view.setTextColor(Color.WHITE);
        view.setTextSize(12);
        view.setMinHeight(dp(40));
        view.setBackgroundTintList(android.content.res.ColorStateList.valueOf(Color.rgb(54, 58, 68)));
        return view;
    }

    private LinearLayout card() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(12), dp(10), dp(12), dp(10));
        box.setBackgroundColor(panel);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2);
        params.bottomMargin = dp(8);
        content.addView(box, params);
        return box;
    }

    private void addCardLine(LinearLayout box, String value, int size, boolean bold) {
        TextView v = text(value, size, Color.WHITE, bold);
        v.setPadding(0, dp(2), 0, dp(3));
        box.addView(v);
    }

    private EditText edit(String hint, int lines) {
        EditText field = new EditText(this);
        field.setHint(hint);
        field.setTextColor(Color.WHITE);
        field.setHintTextColor(Color.GRAY);
        field.setTextSize(14);
        field.setSingleLine(lines == 1);
        if (lines > 1) {
            field.setMinLines(lines);
            field.setGravity(Gravity.TOP | Gravity.START);
        }
        field.setPadding(dp(10), dp(9), dp(10), dp(9));
        field.setBackgroundTintList(android.content.res.ColorStateList.valueOf(Color.rgb(116, 120, 130)));
        return field;
    }

    private void checkServer() {
        api.get("/healthz", new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject data) {
                connectionLabel.setText("Servidor conectado · " + data.optString("version", "AEmarcos"));
                connectionLabel.setTextColor(Color.rgb(117, 220, 145));
            }
            @Override public void onError(String message) {
                connectionLabel.setText("Sin conexión");
                connectionLabel.setTextColor(Color.rgb(255, 135, 110));
            }
        });
    }

    private void showAccountHint() {
        new AlertDialog.Builder(this).setTitle("AEmarcos")
                .setMessage("Puedes explorar como invitado. Inicia sesión para guardar tu avatar, publicar juegos, usar amigos, grupos, catálogo y Shorts.")
                .setPositiveButton("Iniciar sesión", (d, w) -> showLoginDialog(false))
                .setNeutralButton("Crear cuenta", (d, w) -> showLoginDialog(true))
                .setNegativeButton("Ahora no", null).show();
    }

    private void showConnectionSettings() {
        EditText input = edit("http://127.0.0.1:8080", 1);
        input.setText(store.getServerUrl());
        new AlertDialog.Builder(this).setTitle("Servidor AEmarcos")
                .setMessage("Escribe la dirección del servidor Termux o del servidor público. En el mismo teléfono suele funcionar 127.0.0.1:8080.")
                .setView(input)
                .setNegativeButton("Cancelar", null)
                .setPositiveButton("Guardar y comprobar", (d, w) -> {
                    try {
                        store.setServerUrl(input.getText().toString());
                        checkServer();
                        if (activeSection.equals("games")) showGames();
                        toast("Dirección guardada.");
                    } catch (IllegalArgumentException error) { toast(error.getMessage()); }
                }).show();
    }

    private void showLoginDialog(boolean registering) {
        LinearLayout form = new LinearLayout(this);
        form.setPadding(dp(20), dp(4), dp(20), 0);
        form.setOrientation(LinearLayout.VERTICAL);
        EditText username = edit("Nombre de usuario", 1);
        EditText password = edit("Contraseña (mínimo 6 caracteres)", 1);
        password.setInputType(129);
        EditText ownerKey = edit("Clave oficial (solo para registrar AEmarcos)", 1);
        ownerKey.setInputType(129);
        form.addView(username); form.addView(password);
        if (registering) form.addView(ownerKey);
        new AlertDialog.Builder(this).setTitle(registering ? "Crear cuenta AEmarcos" : "Entrar a AEmarcos")
                .setView(form).setNegativeButton("Cancelar", null)
                .setNeutralButton(registering ? "Ya tengo cuenta" : "Crear cuenta", (d, w) -> showLoginDialog(!registering))
                .setPositiveButton(registering ? "Crear" : "Entrar", (d, w) -> {
                    JSONObject body = new JSONObject();
                    try {
                        body.put("username", username.getText().toString().trim());
                        body.put("password", password.getText().toString());
                        if (registering && username.getText().toString().trim().equalsIgnoreCase("aemarcos") && ownerKey.getText().length() > 0) body.put("ownerKey", ownerKey.getText().toString());
                    } catch (JSONException ignored) { }
                    api.post(registering ? "/api/register" : "/api/login", body, new ApiClient.Callback() {
                        @Override public void onSuccess(JSONObject data) {
                            JSONObject user = data.optJSONObject("user");
                            store.saveSession(data.optString("token"), user == null ? username.getText().toString() : user.optString("username"));
                            toast("Sesión iniciada.");
                            checkServer(); navigate(activeSection);
                        }
                        @Override public void onError(String message) { toast(message); }
                    });
                }).show();
    }

    private void requireLogin(Runnable action) {
        if (store.getToken().isEmpty()) {
            new AlertDialog.Builder(this).setTitle("Inicia sesión")
                    .setMessage("Esta función necesita una cuenta AEmarcos.")
                    .setNegativeButton("Cancelar", null)
                    .setPositiveButton("Entrar", (d, w) -> showLoginDialog(false)).show();
        } else action.run();
    }

    // ---------------------------------------------------------------------
    // JUEGOS: public experience list and join by GamesID.
    // ---------------------------------------------------------------------
    private void showGames() {
        reset("Menú principal", "Robad 2014 · aplicación Android nativa. Los juegos 3D se abren en tu navegador con el motor clásico y sus físicas originales.");
        LinearLayout identity = card();
        addCardLine(identity, store.getUsername().isEmpty() ? "Jugando como invitado" : "Conectado como " + store.getUsername(), 15, true);
        addCardLine(identity, store.getServerUrl(), 12, false);
        Button account = smallButton(store.getToken().isEmpty() ? "Iniciar sesión / Crear cuenta" : "Cerrar sesión");
        account.setOnClickListener(v -> {
            if (store.getToken().isEmpty()) showLoginDialog(false);
            else new AlertDialog.Builder(this).setMessage("¿Cerrar sesión en este dispositivo?")
                    .setNegativeButton("Cancelar", null).setPositiveButton("Cerrar sesión", (d, w) -> api.post("/api/logout", new JSONObject(), new ApiClient.Callback() {
                        @Override public void onSuccess(JSONObject data) { store.clearSession(); showGames(); }
                        @Override public void onError(String message) { store.clearSession(); showGames(); }
                    })).show();
        });
        identity.addView(account);

        EditText gameId = edit("Pega un GamesID (game-...)", 1);
        content.addView(gameId);
        button("ENTRAR CON GAMESID", () -> {
            String id = gameId.getText().toString().trim();
            if (id.isEmpty()) { toast("Escribe un GamesID."); return; }
            openGame(id, id);
        });
        addSection("EXPERIENCIAS DISPONIBLES");
        TextView loading = addText(content, "Cargando juegos…", 13, Color.LTGRAY, false, 0, 8);
        api.get("/api/games", new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject data) {
                content.removeView(loading);
                JSONArray games = data.optJSONArray("games");
                if (games == null || games.length() == 0) { addText(content, "Todavía no hay experiencias publicadas.", 13, Color.LTGRAY, false, 0, 8); return; }
                for (int i = 0; i < games.length(); i++) {
                    JSONObject game = games.optJSONObject(i); if (game == null) continue;
                    LinearLayout box = card();
                    addCardLine(box, game.optString("title", "Experiencia"), 16, true);
                    addCardLine(box, game.optString("description", "Sin descripción"), 12, false);
                    addCardLine(box, "Creador: " + game.optString("owner", "AEmarcos") + " · ID: " + game.optString("id"), 10, false);
                    Button play = smallButton("JUGAR EN EL NAVEGADOR");
                    play.setOnClickListener(v -> openGame(game.optString("id"), game.optString("title")));
                    box.addView(play);
                    if (!store.getToken().isEmpty()) {
                        Button fav = smallButton("Guardar en favoritos");
                        fav.setOnClickListener(v -> api.post("/api/games/" + game.optString("id") + "/favorite", new JSONObject(), result -> toast("Favoritos actualizados.")));
                        box.addView(fav);
                    }
                }
            }
            @Override public void onError(String message) { loading.setText(message); }
        });
    }

    private void openGame(String id, String title) {
        String gameId = id == null ? "" : id.trim();
        if (gameId.isEmpty() || gameId.length() > 100) { toast("El GamesID no es válido."); return; }
        if (store.getToken().isEmpty()) {
            launchExternalGame(gameId, "");
            return;
        }
        JSONObject body = new JSONObject();
        try { body.put("gameId", gameId); }
        catch (JSONException error) { toast("No se pudo preparar el juego."); return; }
        api.post("/api/mobile/game-ticket", body, new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject data) {
                String path = data.optString("launchPath", "");
                if (!path.matches("^/app-launch/[a-f0-9]{64}$")) {
                    toast("El servidor devolvió un enlace de juego no válido.");
                    return;
                }
                launchExternalGame(gameId, path);
            }
            @Override public void onError(String message) { toast("No se pudo abrir el juego: " + message); }
        });
    }

    private void launchExternalGame(String gameId, String launchPath) {
        String base = store.getServerUrl();
        String path = launchPath == null || launchPath.isEmpty() ? "/game/" + Uri.encode(gameId) : launchPath;
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(base + path));
        intent.addCategory(Intent.CATEGORY_BROWSABLE);
        try {
            startActivity(intent);
        } catch (android.content.ActivityNotFoundException error) {
            toast("No hay un navegador instalado para abrir Robad 2014.");
        }
    }

    // ---------------------------------------------------------------------
    // SOCIAL: friends, requests, groups, and real-time native chat.
    // ---------------------------------------------------------------------
    private void showSocial() {
        reset("Social", "Amigos, solicitudes, grupos y conversaciones en tiempo real.");
        button("＋ AGREGAR AMIGO", () -> requireLogin(() -> {
            EditText name = edit("Nombre de usuario", 1);
            new AlertDialog.Builder(this).setTitle("Enviar solicitud de amistad").setView(name)
                    .setNegativeButton("Cancelar", null).setPositiveButton("Enviar", (d, w) -> {
                        JSONObject body = new JSONObject(); try { body.put("username", name.getText().toString().trim()); } catch (JSONException ignored) {}
                        api.post("/api/friends/request", body, new ApiClient.Callback() {
                            @Override public void onSuccess(JSONObject data) { toast(data.optString("message", "Solicitud enviada.")); showSocial(); }
                            @Override public void onError(String message) { toast(message); }
                        });
                    }).show();
        }));
        button("＋ CREAR GRUPO", () -> requireLogin(this::createGroupDialog));
        addSection("AMIGOS Y SOLICITUDES");
        TextView loading = addText(content, "Cargando amigos…", 13, Color.LTGRAY, false, 0, 8);
        api.get("/api/friends", new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject data) {
                content.removeView(loading);
                JSONArray friends = data.optJSONArray("friends");
                JSONArray incoming = data.optJSONArray("incoming");
                if (incoming != null && incoming.length() > 0) {
                    addSection("SOLICITUDES RECIBIDAS");
                    for (int i = 0; i < incoming.length(); i++) {
                        JSONObject friend = incoming.optJSONObject(i); if (friend == null) continue;
                        LinearLayout box = card(); addCardLine(box, friend.optString("username"), 15, true);
                        LinearLayout actions = horizontal();
                        Button accept = smallButton("Aceptar");
                        accept.setOnClickListener(v -> respondFriend(friend.optString("username"), true));
                        Button decline = smallButton("Rechazar");
                        decline.setOnClickListener(v -> respondFriend(friend.optString("username"), false));
                        actions.addView(accept, weightParams()); actions.addView(decline, weightParams()); box.addView(actions);
                    }
                }
                if (friends == null || friends.length() == 0) addText(content, "Aún no tienes amigos agregados.", 13, Color.LTGRAY, false, 0, 8);
                else for (int i = 0; i < friends.length(); i++) {
                    JSONObject friend = friends.optJSONObject(i); if (friend == null) continue;
                    LinearLayout box = card();
                    String status = friend.optBoolean("online") ? "En línea" : "Desconectado";
                    addCardLine(box, friend.optString("username") + " · " + status, 15, true);
                    if (friend.has("playingGameTitle")) addCardLine(box, "Jugando: " + friend.optString("playingGameTitle"), 11, false);
                    Button chat = smallButton("MENSAJE");
                    chat.setOnClickListener(v -> openChat(friend.optString("username"), "", false)); box.addView(chat);
                }
            }
            @Override public void onError(String message) { loading.setText(message); }
        });
        addSection("GRUPOS DE LA COMUNIDAD");
        TextView groupLoading = addText(content, "Cargando grupos…", 13, Color.LTGRAY, false, 0, 8);
        api.get("/api/groups", new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject data) {
                content.removeView(groupLoading);
                JSONArray groups = data.optJSONArray("groups");
                if (groups == null || groups.length() == 0) { addText(content, "Todavía no hay grupos.", 13, Color.LTGRAY, false, 0, 8); return; }
                for (int i = 0; i < groups.length(); i++) {
                    JSONObject group = groups.optJSONObject(i); if (group == null) continue;
                    LinearLayout box = card(); addCardLine(box, group.optString("name"), 15, true);
                    addCardLine(box, group.optString("description", ""), 12, false);
                    addCardLine(box, "Miembros: " + group.optInt("memberCount") + " · Creador: " + group.optString("owner"), 10, false);
                    LinearLayout actions = horizontal();
                    Button join = smallButton(group.optBoolean("isMember") ? "ABRIR CHAT" : "UNIRME");
                    join.setOnClickListener(v -> requireLogin(() -> {
                        if (group.optBoolean("isMember")) openChat("", group.optString("id"), true);
                        else api.post("/api/groups/" + group.optString("id") + "/join", new JSONObject(), result -> { toast("Te uniste al grupo."); showSocial(); });
                    }));
                    actions.addView(join, weightParams());
                    if (group.optBoolean("isMember")) {
                        Button voice = smallButton("CHAT DE VOZ");
                        voice.setOnClickListener(v -> openVoiceChat(group.optString("id"), group.optString("name")));
                        actions.addView(voice, weightParams());
                    }
                    if (group.optBoolean("isMember") && !group.optString("owner").equalsIgnoreCase(store.getUsername())) {
                        Button leave = smallButton("SALIR");
                        leave.setOnClickListener(v -> api.post("/api/groups/" + group.optString("id") + "/leave", new JSONObject(), result -> showSocial()));
                        actions.addView(leave, weightParams());
                    }
                    box.addView(actions);
                }
            }
            @Override public void onError(String message) { groupLoading.setText(message); }
        });
    }

    private void respondFriend(String username, boolean accept) {
        JSONObject body = new JSONObject();
        try { body.put("username", username); body.put("accept", accept); } catch (JSONException ignored) {}
        api.post("/api/friends/respond", body, new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject data) { toast(data.optString("message", "Listo.")); showSocial(); }
            @Override public void onError(String message) { toast(message); }
        });
    }

    private void createGroupDialog() {
        LinearLayout form = new LinearLayout(this); form.setOrientation(LinearLayout.VERTICAL); form.setPadding(dp(18), 0, dp(18), 0);
        EditText name = edit("Nombre del grupo", 1); EditText description = edit("Descripción", 2);
        form.addView(name); form.addView(description);
        new AlertDialog.Builder(this).setTitle("Nuevo grupo").setView(form).setNegativeButton("Cancelar", null)
                .setPositiveButton("Crear", (d, w) -> {
                    JSONObject body = new JSONObject();
                    try { body.put("name", name.getText().toString().trim()); body.put("description", description.getText().toString().trim()); body.put("thumbnailData", defaultGroupThumbnail()); }
                    catch (JSONException ignored) {}
                    api.post("/api/groups", body, new ApiClient.Callback() {
                        @Override public void onSuccess(JSONObject data) { toast("Grupo creado."); showSocial(); }
                        @Override public void onError(String message) { toast(message); }
                    });
                }).show();
    }

    private String defaultGroupThumbnail() {
        Bitmap bitmap = Bitmap.createBitmap(128, 128, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap); canvas.drawColor(accent);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG); paint.setColor(Color.WHITE); paint.setTextSize(72); paint.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        canvas.drawText("A", 38, 91, paint);
        ByteArrayOutputStream out = new ByteArrayOutputStream(); bitmap.compress(Bitmap.CompressFormat.PNG, 90, out); bitmap.recycle();
        return "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
    }

    private void openChat(String friend, String groupId, boolean isGroup) {
        Intent intent = new Intent(this, ChatActivity.class);
        intent.putExtra("friend", friend); intent.putExtra("group_id", groupId); intent.putExtra("is_group", isGroup);
        intent.putExtra("server_url", store.getServerUrl()); intent.putExtra("token", store.getToken());
        startActivity(intent);
    }

    private void openVoiceChat(String groupId, String groupName) {
        if (store.getToken().isEmpty()) { showLoginDialog(false); return; }
        Intent intent = new Intent(this, VoiceChatActivity.class);
        intent.putExtra("group_id", groupId);
        intent.putExtra("group_name", groupName);
        intent.putExtra("server_url", store.getServerUrl());
        intent.putExtra("token", store.getToken());
        startActivity(intent);
    }

    // ---------------------------------------------------------------------
    // STUDIO: validates a Lua script before creating or updating a saved game.
    // ---------------------------------------------------------------------
    private void openExternalStudio() {
        if (store.getToken().isEmpty()) { showLoginDialog(false); return; }
        api.post("/api/mobile/studio-ticket", new JSONObject(), new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject data) {
                String path = data.optString("launchPath", "");
                if (!path.matches("^/app-studio/[a-f0-9]{64}$")) {
                    toast("El servidor devolvió un enlace de Studio no válido.");
                    return;
                }
                Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(store.getServerUrl() + path));
                intent.addCategory(Intent.CATEGORY_BROWSABLE);
                try { startActivity(intent); }
                catch (android.content.ActivityNotFoundException error) { toast("No hay un navegador instalado para abrir Robad Studio."); }
            }
            @Override public void onError(String message) { toast("No se pudo abrir Robad Studio: " + message); }
        });
    }

    private void showStudio() {
        reset("Robad Studio", "Editor nativo de Lua y acceso externo al Studio 3D completo.");
        button("ABRIR STUDIO 3D + ROBAD AI EN NAVEGADOR", this::openExternalStudio);
        button("＋ NUEVA EXPERIENCIA", () -> requireLogin(() -> showStudioEditor(null, null, null)));
        addSection("MIS EXPERIENCIAS");
        TextView loading = addText(content, "Cargando tus experiencias…", 13, Color.LTGRAY, false, 0, 8);
        api.get("/api/studio/my-games", new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject data) {
                content.removeView(loading);
                JSONArray games = data.optJSONArray("games");
                if (games == null || games.length() == 0) { addText(content, "Aún no has publicado experiencias.", 13, Color.LTGRAY, false, 0, 8); return; }
                for (int i = 0; i < games.length(); i++) {
                    JSONObject game = games.optJSONObject(i); if (game == null) continue;
                    LinearLayout box = card(); addCardLine(box, game.optString("title"), 15, true);
                    addCardLine(box, game.optString("id"), 10, false);
                    Button edit = smallButton("EDITAR EN STUDIO");
                    edit.setOnClickListener(v -> api.get("/api/games/" + game.optString("id") + "/studio", new ApiClient.Callback() {
                        @Override public void onSuccess(JSONObject result) { showStudioEditor(game.optString("id"), result.optJSONObject("game"), result.optJSONObject("world")); }
                        @Override public void onError(String message) { toast(message); }
                    })); box.addView(edit);
                    Button play = smallButton("JUGAR EN EL NAVEGADOR"); play.setOnClickListener(v -> openGame(game.optString("id"), game.optString("title"))); box.addView(play);
                }
            }
            @Override public void onError(String message) { loading.setText(message); }
        });
    }

    private void showStudioEditor(String id, JSONObject existing, JSONObject world) {
        LinearLayout form = new LinearLayout(this); form.setOrientation(LinearLayout.VERTICAL); form.setPadding(dp(16), 0, dp(16), 0);
        EditText title = edit("Título (3 a 32 caracteres)", 1);
        EditText description = edit("Descripción", 2);
        EditText robadPrompt = edit("Pídele a Robad que programe o corrija tu script Lua…", 3);
        CheckBox thinkMore = new CheckBox(this);
        thinkMore.setText("Pensar más · validación adicional en el servidor");
        thinkMore.setTextColor(Color.LTGRAY);
        EditText script = edit("Script Lua: function onPlayerJoin(playerName) ... end", 8);
        script.setTextSize(12);
        title.setText(existing == null ? "Mi experiencia" : existing.optString("title"));
        description.setText(existing == null ? "Creado en Robad Studio" : existing.optString("description"));
        script.setText(existing == null ? DEFAULT_SCRIPT : existing.optString("script", DEFAULT_SCRIPT));
        form.addView(title); form.addView(description);
        TextView aiTitle = text("ROBAD AI", 16, Color.rgb(235, 174, 121), true);
        aiTitle.setPadding(0, dp(12), 0, dp(5)); form.addView(aiTitle);
        form.addView(robadPrompt); form.addView(thinkMore);
        Button askRobad = smallButton("PREGUNTAR A ROBAD");
        askRobad.setOnClickListener(v -> {
            String prompt = robadPrompt.getText().toString().trim();
            if (prompt.isEmpty()) { toast("Escribe qué debe hacer Robad."); return; }
            JSONObject request = new JSONObject();
            try {
                request.put("prompt", prompt);
                request.put("script", script.getText().toString());
                request.put("thinkMore", thinkMore.isChecked());
                request.put("selectedBlock", JSONObject.NULL);
            } catch (JSONException error) { toast("No se pudo preparar la solicitud para Robad."); return; }
            askRobad.setEnabled(false); askRobad.setText("ROBAD ESTÁ PENSANDO…");
            api.post("/api/studio/robad-ai", request, new ApiClient.Callback() {
                @Override public void onSuccess(JSONObject result) {
                    askRobad.setEnabled(true); askRobad.setText("PREGUNTAR A ROBAD");
                    String lua = result.optString("luaCode", "");
                    if (!lua.isEmpty()) script.setText(lua);
                    JSONObject validation = result.optJSONObject("validation");
                    String detail = result.optString("message", "Propuesta lista.");
                    if (validation != null) detail += validation.optBoolean("ok") ? "\n\nLua: validación correcta." : "\n\nLua: revisa la validación antes de guardar.";
                    new AlertDialog.Builder(MainActivity.this).setTitle("Robad AI").setMessage(detail)
                            .setPositiveButton("Continuar", null).show();
                }
                @Override public void onError(String message) {
                    askRobad.setEnabled(true); askRobad.setText("PREGUNTAR A ROBAD"); toast(message);
                }
            });
        });
        form.addView(askRobad);
        form.addView(script);
        TextView note = text("El servidor prueba Lua antes de publicar. Para seleccionar bloques en 3D y pedir a Robad que los modifique, abre Studio 3D desde la pantalla anterior.", 11, Color.LTGRAY, false);
        form.addView(note);
        new AlertDialog.Builder(this).setTitle(id == null ? "Crear experiencia" : "Editar experiencia")
                .setView(form).setNegativeButton("Cancelar", null)
                .setPositiveButton("Probar y guardar", (d, w) -> {
                    String t = title.getText().toString().trim(); String desc = description.getText().toString().trim(); String lua = script.getText().toString();
                    JSONObject test = new JSONObject(); try { test.put("script", lua); } catch (JSONException ignored) {}
                    api.post("/api/studio/test-script", test, new ApiClient.Callback() {
                        @Override public void onSuccess(JSONObject check) {
                            try {
                                JSONObject body = new JSONObject();
                                body.put("title", t); body.put("description", desc); body.put("script", lua); body.put("scriptEnabled", true);
                                JSONArray blocks = world == null ? new JSONArray() : world.optJSONArray("blocks");
                                body.put("blocks", blocks == null ? new JSONArray() : blocks);
                                body.put("inventory", world == null ? new JSONArray() : world.optJSONArray("inventory") == null ? new JSONArray() : world.optJSONArray("inventory"));
                                body.put("sounds", world == null ? new JSONArray() : world.optJSONArray("sounds") == null ? new JSONArray() : world.optJSONArray("sounds"));
                                if (world != null && world.optJSONObject("base") != null) body.put("base", world.optJSONObject("base"));
                                if (world != null && world.optBoolean("chunked")) body.put("chunkKeys", new JSONArray());
                                api.request(id == null ? "POST" : "PUT", id == null ? "/api/games" : "/api/games/" + id, body, new ApiClient.Callback() {
                                    @Override public void onSuccess(JSONObject result) { toast(result.optString("message", "Experiencia guardada.")); showStudio(); }
                                    @Override public void onError(String message) { toast(message); }
                                });
                            } catch (JSONException error) { toast("No se pudo preparar el proyecto: " + error.getMessage()); }
                        }
                        @Override public void onError(String message) { toast("El script no superó la prueba: " + message); }
                    });
                }).show();
    }

    // ---------------------------------------------------------------------
    // AVATAR: native profile controls + community face catalog.
    // ---------------------------------------------------------------------
    private void showAvatar() {
        reset("Avatar", "Personaliza el color de camiseta, escala y cara de tu personaje.");
        if (store.getToken().isEmpty()) {
            button("INICIAR SESIÓN PARA GUARDAR EL AVATAR", () -> showLoginDialog(false));
            return;
        }
        addSection("COLOR DE CAMISETA");
        LinearLayout colors = horizontal();
        String[] hexes = {"#416e9c", "#47784d", "#a34835", "#ded3b1", "#262626", "#8a56a8"};
        for (String hex : hexes) {
            Button swatch = smallButton("●"); swatch.setTextColor(Color.parseColor(hex));
            swatch.setOnClickListener(v -> updateProfile(hex, 1.0));
            colors.addView(swatch, weightParams());
        }
        content.addView(colors);
        addSection("ESCALA DEL PERSONAJE");
        SeekBar scale = new SeekBar(this); scale.setMax(45); scale.setProgress(20); content.addView(scale);
        TextView scaleValue = addText(content, "100%", 12, Color.LTGRAY, false, 0, 6);
        scale.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onProgressChanged(SeekBar seekBar, int progress, boolean fromUser) { scaleValue.setText((80 + progress) + "%"); }
            @Override public void onStartTrackingTouch(SeekBar seekBar) { }
            @Override public void onStopTrackingTouch(SeekBar seekBar) { updateProfile("", (80 + seekBar.getProgress()) / 100.0); }
        });
        button("SUBIR UNA CARA PNG / JPG / GIF", () -> {
            Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT); pick.setType("image/*"); pick.addCategory(Intent.CATEGORY_OPENABLE);
            startActivityForResult(pick, PICK_FACE);
        });
        button("DEJAR CABEZA SIN CARA", () -> api.post("/api/profile/face/clear", new JSONObject(), result -> toast("Cara quitada.")));
        addSection("CARAS DE LA COMUNIDAD");
        TextView loading = addText(content, "Cargando caras…", 13, Color.LTGRAY, false, 0, 8);
        api.get("/api/faces", new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject data) {
                content.removeView(loading);
                JSONArray faces = data.optJSONArray("faces");
                if (faces == null || faces.length() == 0) { addText(content, "No hay caras publicadas todavía.", 13, Color.LTGRAY, false, 0, 8); return; }
                for (int i = 0; i < faces.length(); i++) {
                    JSONObject face = faces.optJSONObject(i); if (face == null) continue;
                    LinearLayout box = card(); addCardLine(box, face.optString("name") + " · @" + face.optString("owner"), 14, true);
                    Button equip = smallButton("EQUIPAR CARA"); equip.setOnClickListener(v -> api.post("/api/faces/" + face.optString("id") + "/equip", new JSONObject(), result -> toast("Cara equipada."))); box.addView(equip);
                }
            }
            @Override public void onError(String message) { loading.setText(message); }
        });
    }

    private void updateProfile(String shirtColor, double scale) {
        JSONObject body = new JSONObject();
        try { if (!shirtColor.isEmpty()) body.put("shirtColor", shirtColor); else body.put("avatarScale", scale); }
        catch (JSONException ignored) {}
        api.patch("/api/profile", body, new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject data) { toast("Avatar guardado."); }
            @Override public void onError(String message) { toast(message); }
        });
    }

    // ---------------------------------------------------------------------
    // MÁS: catalog, Shorts, progress, settings, owner moderation.
    // ---------------------------------------------------------------------
    private void showMore() {
        reset("Más de Robad", "Funciones sociales, creadores y progreso de la cuenta.");
        button("CATÁLOGO Y ROBAD COINS", this::showCatalog);
        button("ROBAD SHORTS", this::showShorts);
        button("LOGROS Y RECOMPENSAS", this::showProgress);
        button("CHAT DE VOZ DE GRUPO", this::showVoiceGroups);
        button("DISPOSITIVOS CONECTADOS", this::showDevices);
        if (store.getUsername().equalsIgnoreCase("aemarcos")) button("MODERACIÓN OFICIAL", this::showModeration);
        button("CUENTA Y CONEXIÓN", () -> {
            if (store.getToken().isEmpty()) showLoginDialog(false);
            else new AlertDialog.Builder(this).setTitle("Cuenta")
                    .setMessage("Sesión: " + store.getUsername() + "\nServidor: " + store.getServerUrl())
                    .setPositiveButton("Cerrar sesión", (d, w) -> api.post("/api/logout", new JSONObject(), new ApiClient.Callback() {
                        @Override public void onSuccess(JSONObject data) { store.clearSession(); showGames(); }
                        @Override public void onError(String message) { store.clearSession(); showGames(); }
                    })).setNegativeButton("Cerrar", null).show();
        });
        button("CONFIGURAR SERVIDOR", this::showConnectionSettings);
    }

    private void showVoiceGroups() {
        if (store.getToken().isEmpty()) { showLoginDialog(false); return; }
        reset("Chat de voz", "Entra a una sala de voz de un grupo al que pertenezcas. El micrófono se activa solo después de conceder permiso.");
        TextView loading = addText(content, "Cargando grupos…", 13, Color.LTGRAY, false, 0, 8);
        api.get("/api/groups", new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject data) {
                content.removeView(loading);
                JSONArray groups = data.optJSONArray("groups");
                boolean found = false;
                if (groups != null) for (int i = 0; i < groups.length(); i++) {
                    JSONObject group = groups.optJSONObject(i);
                    if (group == null || !group.optBoolean("isMember")) continue;
                    found = true;
                    LinearLayout box = card();
                    addCardLine(box, group.optString("name", "Grupo"), 15, true);
                    addCardLine(box, "Hasta 8 participantes · audio en tiempo real", 11, false);
                    Button join = smallButton("ENTRAR A VOZ");
                    join.setOnClickListener(v -> openVoiceChat(group.optString("id"), group.optString("name")));
                    box.addView(join);
                }
                if (!found) addText(content, "No perteneces a ningún grupo con sala de voz. Únete a uno desde Social.", 13, Color.LTGRAY, false, 0, 8);
            }
            @Override public void onError(String message) { loading.setText(message); }
        });
    }

    private void showDevices() {
        if (store.getToken().isEmpty()) { showLoginDialog(false); return; }
        reset("Dispositivos conectados", "Revisa las sesiones que han iniciado sesión en tu cuenta y cierra las que no reconozcas.");
        button("CERRAR LAS OTRAS SESIONES", () -> new AlertDialog.Builder(this)
                .setTitle("Cerrar otras sesiones")
                .setMessage("Esto cerrará la sesión de tu cuenta en los demás dispositivos, pero conservará este teléfono conectado.")
                .setNegativeButton("Cancelar", null)
                .setPositiveButton("Cerrar sesiones", (d, w) -> api.post("/api/me/devices/revoke-others", new JSONObject(), new ApiClient.Callback() {
                    @Override public void onSuccess(JSONObject result) { toast(result.optString("message", "Sesiones cerradas.")); showDevices(); }
                    @Override public void onError(String message) { toast(message); }
                })).show());
        TextView loading = addText(content, "Cargando sesiones…", 13, Color.LTGRAY, false, 0, 8);
        api.get("/api/me/devices", new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject data) {
                content.removeView(loading);
                JSONArray devices = data.optJSONArray("devices");
                if (devices == null || devices.length() == 0) { addText(content, "No hay sesiones registradas.", 13, Color.LTGRAY, false, 0, 8); return; }
                for (int i = 0; i < devices.length(); i++) {
                    JSONObject device = devices.optJSONObject(i); if (device == null) continue;
                    LinearLayout box = card();
                    String title = device.optString("deviceLabel", "Dispositivo");
                    if (device.optBoolean("current")) title += " · ESTE DISPOSITIVO";
                    addCardLine(box, title, 15, true);
                    addCardLine(box, device.optString("browser", "Navegador desconocido"), 12, false);
                    long lastSeen = device.optLong("lastSeenAt");
                    String date = lastSeen > 0 ? DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT).format(new Date(lastSeen)) : "No disponible";
                    addCardLine(box, "Última actividad: " + date, 11, false);
                    if (!device.optBoolean("current")) {
                        Button revoke = smallButton("CERRAR ESTA SESIÓN");
                        revoke.setOnClickListener(v -> new AlertDialog.Builder(MainActivity.this)
                                .setMessage("¿Cerrar la sesión de " + title + "?")
                                .setNegativeButton("Cancelar", null)
                                .setPositiveButton("Cerrar", (dialog, which) -> api.delete("/api/me/devices/" + device.optString("sessionId"), new ApiClient.Callback() {
                                    @Override public void onSuccess(JSONObject result) { toast(result.optString("message", "Sesión cerrada.")); showDevices(); }
                                    @Override public void onError(String message) { toast(message); }
                                })).show());
                        box.addView(revoke);
                    }
                }
            }
            @Override public void onError(String message) { loading.setText(message); }
        });
    }

    private void showCatalog() {
        reset("Catálogo", "Modelos, accesorios y emotes creados por la comunidad.");
        if (!store.getToken().isEmpty()) {
            button("PUBLICAR UN OBJETO CLÁSICO", () -> requireLogin(() -> publishCatalogDialog(false)));
            button("PUBLICAR UN EMOTE DE DOS POSES", () -> requireLogin(() -> publishCatalogDialog(true)));
            button("PUBLICAR MODELO 3D GLB (HASTA 8 MB)", () -> requireLogin(this::publishCatalog3dDialog));
        }
        TextView wallet = addText(content, "Cargando saldo…", 13, Color.LTGRAY, false, 0, 8);
        api.get("/api/catalog", new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject data) {
                wallet.setText("Saldo: " + data.optInt("coins") + " ACoins · Objetos propios: " + (data.optJSONArray("ownedItems") == null ? 0 : data.optJSONArray("ownedItems").length()));
                JSONArray items = data.optJSONArray("items");
                JSONArray ownedItems = data.optJSONArray("ownedItems");
                java.util.HashSet<String> ownedIds = new java.util.HashSet<>();
                if (ownedItems != null) for (int i = 0; i < ownedItems.length(); i++) ownedIds.add(ownedItems.optString(i));
                if (items == null || items.length() == 0) { addText(content, "El catálogo todavía está vacío.", 13, Color.LTGRAY, false, 0, 8); return; }
                for (int i = 0; i < items.length(); i++) {
                    JSONObject item = items.optJSONObject(i); if (item == null) continue;
                    LinearLayout box = card();
                    addCardLine(box, item.optString("name"), 15, true);
                    String type = item.optString("assetType", "objeto");
                    addCardLine(box, type + " · @" + item.optString("owner") + " · " + item.optInt("price") + " ACoins", 11, false);
                    boolean owned = ownedIds.contains(item.optString("id"));
                    if (!owned && !item.optString("owner").equalsIgnoreCase(store.getUsername())) {
                        Button buy = smallButton("COMPRAR / CONSEGUIR");
                        buy.setOnClickListener(v -> requireLogin(() -> api.post("/api/catalog/" + item.optString("id") + "/buy", new JSONObject(), new ApiClient.Callback() {
                            @Override public void onSuccess(JSONObject result) { toast(result.optString("message", "Objeto conseguido.")); showCatalog(); }
                            @Override public void onError(String message) { toast(message); }
                        })));
                        box.addView(buy);
                    }
                    if (type.equals("model3d")) {
                        Button equip = smallButton("EQUIPAR MODELO EN MI AVATAR");
                        equip.setOnClickListener(v -> requireLogin(() -> equipCatalogModel(item)));
                        box.addView(equip);
                    } else if (type.equals("emote") && owned) {
                        Button equip = smallButton("EQUIPAR EMOTE");
                        equip.setOnClickListener(v -> requireLogin(() -> equipCatalogEmote(item)));
                        box.addView(equip);
                    }
                }
            }
            @Override public void onError(String message) { wallet.setText(message); }
        });
    }

    private void publishCatalog3dDialog() {
        LinearLayout form = new LinearLayout(this); form.setPadding(dp(16), 0, dp(16), 0); form.setOrientation(LinearLayout.VERTICAL);
        EditText name = edit("Nombre del modelo 3D", 1);
        Spinner attachment = new Spinner(this);
        String[] parts = {"head", "back", "torso", "waist", "left-hand", "right-hand"};
        attachment.setAdapter(new ArrayAdapter<>(this, android.R.layout.simple_spinner_dropdown_item, parts));
        EditText scale = edit("Tamaño (0.15 a 2.5)", 1); scale.setText("0.75");
        EditText x = edit("Posición X (-1.5 a 1.5)", 1); x.setText("0");
        EditText y = edit("Posición Y (-1.5 a 1.5)", 1); y.setText("0");
        EditText z = edit("Posición Z (-1.5 a 1.5)", 1); z.setText("0");
        form.addView(name); form.addView(attachment); form.addView(scale); form.addView(x); form.addView(y); form.addView(z);
        new AlertDialog.Builder(this).setTitle("Publicar accesorio GLB")
                .setMessage("Selecciona el punto de anclaje, escala y posición del modelo. Límite: 8 MB.")
                .setView(form).setNegativeButton("Cancelar", null).setPositiveButton("Elegir archivo", (d, w) -> {
                    try {
                        pendingModelName = name.getText().toString().trim();
                        pendingModelPlacement = new JSONObject()
                                .put("attachment", String.valueOf(attachment.getSelectedItem()))
                                .put("scale", Double.parseDouble(scale.getText().toString().trim()))
                                .put("x", Double.parseDouble(x.getText().toString().trim()))
                                .put("y", Double.parseDouble(y.getText().toString().trim()))
                                .put("z", Double.parseDouble(z.getText().toString().trim()));
                        Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT); pick.setType("*/*");
                        pick.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"model/gltf-binary", "application/octet-stream"});
                        pick.addCategory(Intent.CATEGORY_OPENABLE); startActivityForResult(pick, PICK_MODEL);
                    } catch (Exception error) { toast("Revisa los valores numéricos del modelo."); }
                }).show();
    }

    private void handleCatalogModelUpload(Uri uri) {
        try {
            String fileName = queryName(uri);
            String mime = getContentResolver().getType(uri);
            if (!fileName.toLowerCase(Locale.ROOT).endsWith(".glb") && !"model/gltf-binary".equalsIgnoreCase(mime)) {
                throw new IllegalArgumentException("Selecciona un archivo GLB.");
            }
            byte[] bytes = readUri(uri, 8 * 1024 * 1024);
            if (bytes.length < 12 || bytes[0] != 'g' || bytes[1] != 'l' || bytes[2] != 'T' || bytes[3] != 'F') {
                throw new IllegalArgumentException("El archivo no parece ser un GLB válido.");
            }
            JSONObject body = new JSONObject();
            body.put("name", pendingModelName);
            body.put("modelData", "data:model/gltf-binary;base64," + Base64.encodeToString(bytes, Base64.NO_WRAP));
            body.put("placement", pendingModelPlacement);
            api.post("/api/catalog/models", body, new ApiClient.Callback() {
                @Override public void onSuccess(JSONObject data) { toast(data.optString("message", "Modelo 3D publicado.")); showCatalog(); }
                @Override public void onError(String message) { toast(message); }
            });
        } catch (Exception error) { toast("No se pudo publicar el GLB: " + error.getMessage()); }
    }

    private void equipCatalogModel(JSONObject item) {
        JSONObject body = new JSONObject();
        try { body.put("equippedModelId", item.optString("id")); body.put("equippedModelPlacement", item.optJSONObject("placement") == null ? new JSONObject() : item.optJSONObject("placement")); }
        catch (JSONException ignored) { }
        api.patch("/api/profile", body, new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject data) { toast("Modelo equipado en tu avatar."); }
            @Override public void onError(String message) { toast(message); }
        });
    }

    private void equipCatalogEmote(JSONObject item) {
        JSONObject body = new JSONObject();
        try { body.put("equippedEmoteId", item.optString("id")); }
        catch (JSONException ignored) { }
        api.patch("/api/profile", body, new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject data) { toast("Emote equipado."); }
            @Override public void onError(String message) { toast(message); }
        });
    }

    private void publishCatalogDialog(boolean emote) {
        LinearLayout form = new LinearLayout(this); form.setPadding(dp(16), 0, dp(16), 0); form.setOrientation(LinearLayout.VERTICAL);
        EditText name = edit(emote ? "Nombre del emote" : "Nombre del objeto", 1);
        EditText price = edit("Precio en ACoins", 1); price.setText("0");
        form.addView(name); form.addView(price);
        new AlertDialog.Builder(this).setTitle(emote ? "Publicar emote R6" : "Publicar objeto cúbico")
                .setMessage("La versión Android publica un accesorio clásico o una animación R6 sencilla. El editor de poses avanzado sigue disponible en el cliente web de Studio.")
                .setView(form).setNegativeButton("Cancelar", null).setPositiveButton("Publicar", (d, w) -> {
                    try {
                        if (emote) {
                            JSONObject animation = new JSONObject(); animation.put("duration", 2);
                            JSONArray frames = new JSONArray();
                            frames.put(new JSONObject().put("time", 0).put("pose", new JSONObject().put("rightArmZ", 0)));
                            frames.put(new JSONObject().put("time", 2).put("pose", new JSONObject().put("rightArmZ", 65)));
                            JSONObject body = new JSONObject().put("name", name.getText().toString()).put("price", Integer.parseInt(price.getText().toString().trim())).put("animation", animation.put("frames", frames));
                            api.post("/api/catalog/emotes", body, result -> { toast(result.optString("message", "Emote publicado.")); showCatalog(); });
                        } else {
                            JSONObject body = new JSONObject().put("name", name.getText().toString()).put("price", Integer.parseInt(price.getText().toString().trim())).put("shape", "cube").put("color", "#c4c2b7");
                            api.post("/api/catalog", body, result -> { toast("Objeto publicado."); showCatalog(); });
                        }
                    } catch (Exception error) { toast("Revisa el precio: debe ser un número."); }
                }).show();
    }

    private void showShorts() {
        reset("AEmarcos Shorts", "Videos verticales MP4/WebM de 3 a 30 segundos. El servidor comprueba la duración real.");
        if (!store.getToken().isEmpty()) button("＋ PUBLICAR SHORT", () -> showShortUploadDialog());
        TextView loading = addText(content, "Cargando videos…", 13, Color.LTGRAY, false, 0, 8);
        api.get("/api/shorts/recommendations?limit=20", new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject data) {
                content.removeView(loading);
                String mode = data.optString("mode", "exploration");
                String engine = data.optString("engine", "AEmarcos Shorts");
                addText(content, engine + " · " + (mode.equals("personalized") ? "Recomendaciones personalizadas" : "Modo exploración"), 11, Color.LTGRAY, false, 0, 8);
                JSONArray shorts = data.optJSONArray("shorts");
                if (shorts == null || shorts.length() == 0) { addText(content, "No hay Shorts publicados.", 13, Color.LTGRAY, false, 0, 8); return; }
                for (int i = 0; i < shorts.length(); i++) {
                    JSONObject item = shorts.optJSONObject(i); if (item == null) continue;
                    LinearLayout box = card();
                    addCardLine(box, item.optString("title"), 15, true);
                    addCardLine(box, "@" + item.optString("owner") + " · " + item.optDouble("duration") + " s", 11, false);
                    addCardLine(box, "♥ " + item.optInt("likesCount") + "   Comentarios: " + item.optInt("commentsCount"), 11, false);
                    Button play = smallButton("REPRODUCIR"); play.setOnClickListener(v -> playShort(item)); box.addView(play);
                    LinearLayout actions = horizontal();
                    Button like = smallButton("ME GUSTA"); like.setOnClickListener(v -> reactShort(item.optString("id"), "like"));
                    Button dislike = smallButton("NO ME GUSTA"); dislike.setOnClickListener(v -> reactShort(item.optString("id"), "dislike"));
                    Button comments = smallButton("COMENTAR"); comments.setOnClickListener(v -> showShortComments(item.optString("id")));
                    actions.addView(like, weightParams()); actions.addView(dislike, weightParams()); actions.addView(comments, weightParams()); box.addView(actions);
                }
            }
            @Override public void onError(String message) { loading.setText(message); }
        });
    }

    private void playShort(JSONObject item) {
        String url = store.getServerUrl() + item.optString("videoUrl", "");
        android.widget.VideoView video = new android.widget.VideoView(this);
        video.setVideoURI(Uri.parse(url));
        video.setOnPreparedListener(mp -> { mp.setLooping(false); video.start(); });
        video.setOnCompletionListener(mp -> sendShortFeedback(item.optString("id"), "watch", 1.0));
        LinearLayout frame = new LinearLayout(this); frame.setPadding(dp(8), dp(8), dp(8), dp(8)); frame.addView(video, new LinearLayout.LayoutParams(-1, dp(440)));
        AlertDialog dialog = new AlertDialog.Builder(this).setTitle(item.optString("title")).setView(frame).setPositiveButton("Cerrar", null).create();
        dialog.setOnDismissListener(d -> {
            int duration = video.getDuration();
            double ratio = duration > 0 ? Math.max(0, Math.min(1, video.getCurrentPosition() / (double) duration)) : 0;
            if (ratio > 0) sendShortFeedback(item.optString("id"), "watch", ratio);
            video.stopPlayback();
        });
        dialog.show();
    }

    private void sendShortFeedback(String id, String type, double watchRatio) {
        JSONObject body = new JSONObject();
        try { body.put("type", type); body.put("watchRatio", watchRatio); }
        catch (JSONException ignored) { return; }
        api.post("/api/shorts/" + id + "/feedback", body, result -> { });
    }

    private void reactShort(String id, String reaction) {
        JSONObject body = new JSONObject(); try { body.put("reaction", reaction); } catch (JSONException ignored) {}
        api.post("/api/shorts/" + id + "/reaction", body, new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject data) { sendShortFeedback(id, reaction, 0); toast("Reacción guardada."); showShorts(); }
            @Override public void onError(String message) { toast(message); }
        });
    }

    private void showShortComments(String id) {
        api.get("/api/shorts/" + id + "/comments", new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject data) {
                JSONArray comments = data.optJSONArray("comments");
                StringBuilder text = new StringBuilder();
                if (comments != null) for (int i = 0; i < comments.length(); i++) {
                    JSONObject comment = comments.optJSONObject(i); if (comment != null) text.append('@').append(comment.optString("username")).append(": ").append(comment.optString("text")).append('\n');
                }
                EditText input = edit("Escribe un comentario", 2);
                new AlertDialog.Builder(MainActivity.this).setTitle("Comentarios")
                        .setMessage(text.length() == 0 ? "Todavía no hay comentarios." : text.toString())
                        .setView(input).setNegativeButton("Cerrar", null).setPositiveButton("Enviar", (d, w) -> {
                            JSONObject body = new JSONObject(); try { body.put("text", input.getText().toString()); } catch (JSONException ignored) {}
                            api.post("/api/shorts/" + id + "/comments", body, result -> { sendShortFeedback(id, "comment", 0); toast("Comentario enviado."); });
                        }).show();
            }
            @Override public void onError(String message) { toast(message); }
        });
    }

    private void showShortUploadDialog() {
        LinearLayout form = new LinearLayout(this); form.setPadding(dp(16), 0, dp(16), 0); form.setOrientation(LinearLayout.VERTICAL);
        EditText title = edit("Título del Short", 1); EditText caption = edit("Descripción", 2); EditText audio = edit("Audio usado", 1);
        form.addView(title); form.addView(caption); form.addView(audio);
        new AlertDialog.Builder(this).setTitle("Publicar Short").setView(form)
                .setNegativeButton("Cancelar", null).setPositiveButton("Elegir video", (d, w) -> {
                    pendingShortTitle = title.getText().toString().trim();
                    pendingShortCaption = caption.getText().toString().trim();
                    pendingShortAudio = audio.getText().toString().trim();
                    Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT); pick.setType("video/*"); pick.addCategory(Intent.CATEGORY_OPENABLE);
                    startActivityForResult(pick, PICK_SHORT);
                }).show();
    }

    private void showProgress() {
        reset("Progreso y logros", "Recompensas diarias, insignias, visitas y juegos favoritos.");
        if (store.getToken().isEmpty()) { button("INICIAR SESIÓN", () -> showLoginDialog(false)); return; }
        TextView loading = addText(content, "Cargando progreso…", 13, Color.LTGRAY, false, 0, 8);
        api.get("/api/me/progress", new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject data) {
                content.removeView(loading);
                JSONObject stats = data.optJSONObject("stats");
                if (stats != null) {
                    LinearLayout box = card(); addCardLine(box, "Visitas: " + stats.optInt("totalGameVisits"), 14, true);
                    addCardLine(box, "Tiempo jugado: " + (stats.optInt("totalPlaySeconds") / 60) + " minutos", 12, false);
                    addCardLine(box, "Experiencias publicadas: " + stats.optInt("publishedGames"), 12, false);
                }
                JSONObject reward = data.optJSONObject("dailyReward");
                if (reward != null) {
                    LinearLayout box = card(); addCardLine(box, "RECOMPENSA DIARIA", 15, true);
                    addCardLine(box, reward.optString("message", "Revisa tu recompensa"), 12, false);
                    Button claim = smallButton("RECLAMAR RECOMPENSA");
                    claim.setEnabled(!reward.optBoolean("claimed"));
                    claim.setOnClickListener(v -> api.post("/api/daily-reward/claim", new JSONObject(), new ApiClient.Callback() {
                        @Override public void onSuccess(JSONObject result) { toast(result.optString("message", "Recompensa reclamada.")); showProgress(); }
                        @Override public void onError(String message) { toast(message); }
                    })); box.addView(claim);
                }
                JSONArray achievements = data.optJSONArray("achievements");
                addSection("INSIGNIAS");
                if (achievements != null) for (int i = 0; i < achievements.length(); i++) {
                    JSONObject item = achievements.optJSONObject(i); if (item != null) addText(content, (item.optBoolean("unlocked") ? "✓ " : "○ ") + item.optString("name", item.optString("title")), 13, Color.WHITE, false, 0, 4);
                }
                JSONArray recent = data.optJSONArray("recent"); addSection("JUGADOS RECIENTEMENTE");
                if (recent != null) for (int i = 0; i < recent.length(); i++) { JSONObject g = recent.optJSONObject(i); if (g != null) addText(content, g.optString("title"), 12, Color.LTGRAY, false, 0, 4); }
                JSONArray favorites = data.optJSONArray("favorites"); addSection("FAVORITOS");
                if (favorites != null) for (int i = 0; i < favorites.length(); i++) { JSONObject g = favorites.optJSONObject(i); if (g != null) addText(content, g.optString("title"), 12, Color.LTGRAY, false, 0, 4); }
                JSONArray leaderboard = data.optJSONArray("leaderboard"); addSection("CLASIFICACIÓN DE JUGADORES");
                if (leaderboard != null) for (int i = 0; i < leaderboard.length(); i++) {
                    JSONObject player = leaderboard.optJSONObject(i);
                    if (player != null) addText(content, (i + 1) + ". @" + player.optString("username") + " · " + player.optInt("totalPlayMinutes") + " min · " + player.optInt("visits") + " visitas", 12, Color.LTGRAY, false, 0, 4);
                }
            }
            @Override public void onError(String message) { loading.setText(message); }
        });
    }

    private void showModeration() {
        reset("Moderación", "Herramientas reservadas a la cuenta oficial verificada AEmarcos.");
        api.get("/api/admin/moderation/status", new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject data) {
                addText(content, data.optString("model", "Modelo de moderación"), 13, Color.WHITE, true, 0, 8);
                addText(content, "Muestras pendientes: " + data.optInt("pending") + " · Acciones automáticas: " + data.optInt("automaticActions"), 12, Color.LTGRAY, false, 0, 10);
                api.get("/api/admin/moderation/queue?limit=25", new ApiClient.Callback() {
                    @Override public void onSuccess(JSONObject queueData) {
                        JSONArray samples = queueData.optJSONArray("samples");
                        if (samples == null || samples.length() == 0) { addText(content, "No hay muestras pendientes.", 12, Color.LTGRAY, false, 0, 5); return; }
                        for (int i = 0; i < samples.length(); i++) {
                            JSONObject sample = samples.optJSONObject(i); if (sample == null) continue;
                            LinearLayout box = card(); addCardLine(box, sample.optString("type") + " · " + sample.optString("username"), 13, true);
                            addCardLine(box, sample.optString("text"), 12, false);
                            LinearLayout actions = horizontal();
                            Button safe = smallButton("SEGURO"); safe.setOnClickListener(v -> reviewModeration(sample.optString("id"), 0));
                            Button violation = smallButton("INFRACCIÓN"); violation.setOnClickListener(v -> reviewModeration(sample.optString("id"), 1));
                            actions.addView(safe, weightParams()); actions.addView(violation, weightParams()); box.addView(actions);
                        }
                    }
                    @Override public void onError(String message) { addText(content, message, 12, Color.RED, false, 0, 8); }
                });
            }
            @Override public void onError(String message) { addText(content, message, 13, Color.LTGRAY, false, 0, 8); }
        });
        if (store.getUsername().equalsIgnoreCase("aemarcos")) {
            button("REINICIAR SERVIDOR", () -> new AlertDialog.Builder(this).setMessage("Solicitar reinicio del servidor AEmarcos?")
                    .setNegativeButton("Cancelar", null).setPositiveButton("Reiniciar", (d, w) -> api.post("/api/admin/restart", new JSONObject(), result -> toast("Solicitud de reinicio enviada."))).show());
        }
    }

    private void reviewModeration(String id, int label) {
        JSONObject body = new JSONObject(); try { body.put("sampleId", id); body.put("label", label); } catch (JSONException ignored) {}
        api.post("/api/admin/moderation/review", body, new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject data) { toast(data.optString("message", "Muestra revisada.")); showModeration(); }
            @Override public void onError(String message) { toast(message); }
        });
    }

    private void handleFaceUpload(Uri uri) {
        try {
            byte[] bytes = readUri(uri, 2 * 1024 * 1024);
            String mime = getContentResolver().getType(uri); if (mime == null) mime = "image/png";
            String name = queryName(uri); if (name == null || name.trim().isEmpty()) name = "Mi cara";
            JSONObject body = new JSONObject();
            body.put("name", name.replaceAll("\\.[^.]+$", ""));
            body.put("imageData", "data:" + mime + ";base64," + Base64.encodeToString(bytes, Base64.NO_WRAP));
            api.post("/api/faces", body, new ApiClient.Callback() {
                @Override public void onSuccess(JSONObject data) { toast("Cara publicada y equipada."); showAvatar(); }
                @Override public void onError(String message) { toast(message); }
            });
        } catch (Exception error) { toast("No se pudo leer la imagen: " + error.getMessage()); }
    }

    private void handleShortUpload(Uri uri) {
        try {
            byte[] bytes = readUri(uri, 20 * 1024 * 1024);
            String mime = getContentResolver().getType(uri);
            if (mime == null || !mime.startsWith("video/")) mime = queryName(uri).toLowerCase(Locale.ROOT).endsWith(".webm") ? "video/webm" : "video/mp4";
            if (!mime.equals("video/mp4") && !mime.equals("video/webm")) throw new IllegalArgumentException("Solo se permiten videos MP4 o WebM.");
            MediaMetadataRetriever retriever = new MediaMetadataRetriever();
            retriever.setDataSource(this, uri);
            String durationValue = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
            retriever.release();
            double duration = (durationValue == null ? 0 : Long.parseLong(durationValue)) / 1000.0;
            if (duration < 3 || duration > 30) throw new IllegalArgumentException("El video debe durar entre 3 y 30 segundos.");
            JSONObject metadata = new JSONObject();
            metadata.put("title", pendingShortTitle); metadata.put("caption", pendingShortCaption);
            metadata.put("audioTrack", pendingShortAudio);
            metadata.put("duration", duration);
            toast("Subiendo Short…");
            api.uploadShort(bytes, mime, metadata, new ApiClient.Callback() {
                @Override public void onSuccess(JSONObject data) { toast(data.optString("message", "Short publicado.")); showShorts(); }
                @Override public void onError(String message) { toast(message); }
            });
        } catch (Exception error) { toast("No se pudo publicar: " + error.getMessage()); }
    }

    private byte[] readUri(Uri uri, int maxBytes) throws Exception {
        try (InputStream input = getContentResolver().openInputStream(uri); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            if (input == null) throw new IllegalStateException("No se pudo abrir el archivo.");
            byte[] buffer = new byte[8192]; int count;
            while ((count = input.read(buffer)) != -1) {
                if (output.size() + count > maxBytes) throw new IllegalArgumentException("El archivo supera el límite permitido.");
                output.write(buffer, 0, count);
            }
            return output.toByteArray();
        }
    }

    private String queryName(Uri uri) {
        try (Cursor cursor = getContentResolver().query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (index >= 0) return cursor.getString(index);
            }
        } catch (Exception ignored) { }
        return "";
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (resultCode != RESULT_OK || data == null || data.getData() == null) return;
        if (requestCode == PICK_FACE) handleFaceUpload(data.getData());
        if (requestCode == PICK_SHORT) handleShortUpload(data.getData());
        if (requestCode == PICK_MODEL) handleCatalogModelUpload(data.getData());
    }

    private LinearLayout horizontal() {
        LinearLayout row = new LinearLayout(this); row.setOrientation(LinearLayout.HORIZONTAL); row.setGravity(Gravity.CENTER_VERTICAL); return row;
    }
    private LinearLayout.LayoutParams weightParams() {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(0, dp(44), 1); params.setMargins(dp(2), dp(2), dp(2), dp(2)); return params;
    }
    private int dp(float value) { return (int) (value * getResources().getDisplayMetrics().density + 0.5f); }
    private void toast(String message) { Toast.makeText(this, message == null ? "" : message, Toast.LENGTH_LONG).show(); }
}
