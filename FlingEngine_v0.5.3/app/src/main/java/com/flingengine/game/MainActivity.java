package com.flingengine.game;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.SystemClock;
import android.text.InputType;
import android.view.Gravity;
import android.util.Log;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** FlingEngine login, server settings and published-games menu. */
public class MainActivity extends Activity {
    private static final int DEFAULT_PORT = 7777;
    private static final String PREFS = "fling_engine_settings";

    private final NetBridge net = new NetBridge();
    private final Handler handler = new Handler();
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final List<String[]> games = new ArrayList<>();

    private EditText hostField, portField, userField, passField;
    private TextView statusText, accountText, gamesEmptyText;
    private LinearLayout gamesContainer;
    private Button connectButton, registerButton, loginButton, playButton;
    private ScrollView scrollView;

    private volatile boolean connected = false;
    private volatile boolean connecting = false;
    private String serverHost = "127.0.0.1";
    private int serverPort = DEFAULT_PORT;
    private String loggedInUser = null;
    private String pendingPassword = null;
    private String activePassword = null;
    private String rememberedUsername = null;
    private String rememberedPassword = null;
    private boolean rememberedLoginInFlight = false;
    // A TCP connection is not authenticated until this socket receives LoginOk.
    private boolean socketAuthenticated = false;
    private int selectedGameIndex = -1;
    private long nextReconnectAtMs = 0L;
    private boolean hasRememberedSession = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        serverHost = prefs.getString("host", "127.0.0.1");
        serverPort = prefs.getInt("port", DEFAULT_PORT);
        hasRememberedSession = SessionStore.hasStoredSession(this);
        SessionStore.Credentials remembered = SessionStore.load(this);
        if (remembered != null) {
            rememberedUsername = remembered.username;
            rememberedPassword = remembered.password;
        }
        setContentView(buildUi());
        if (rememberedUsername != null && userField != null) userField.setText(rememberedUsername);
        updateAuthControls();
        connectToServer(false);
        handler.post(pollRunnable);
    }

    private View buildUi() {
        scrollView = new ScrollView(this);
        scrollView.setFillViewport(true);
        scrollView.setBackgroundColor(Color.rgb(15, 25, 39));

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(16), dp(18), dp(16), dp(28));
        scrollView.addView(root);

        LinearLayout header = new LinearLayout(this);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(dp(4), dp(4), dp(4), dp(12));
        ImageView logo = image(R.drawable.ic_launcher, 52, 52, "FlingEngine");
        header.addView(logo);
        LinearLayout titleColumn = new LinearLayout(this);
        titleColumn.setOrientation(LinearLayout.VERTICAL);
        titleColumn.setPadding(dp(12), 0, 0, 0);
        TextView title = label("FLING ENGINE", 24, Color.WHITE, true);
        TextView subtitle = label("Classic multiplayer playground", 12, Color.rgb(177, 196, 218), false);
        titleColumn.addView(title);
        titleColumn.addView(subtitle);
        header.addView(titleColumn, new LinearLayout.LayoutParams(0, -2, 1));
        root.addView(header);

        ImageView hero = image(R.drawable.classic_town_scene, -1, 176, "FlingEngine classic town");
        hero.setScaleType(ImageView.ScaleType.CENTER_CROP);
        hero.setBackground(rounded(Color.rgb(39, 57, 77), 0, 18));
        hero.setClipToOutline(true);
        root.addView(hero, new LinearLayout.LayoutParams(-1, dp(176)));

        TextView welcome = label("Juega, crea tu cuenta y entra al mundo", 17, Color.WHITE, true);
        welcome.setPadding(dp(2), dp(16), dp(2), dp(10));
        root.addView(welcome);

        LinearLayout serverCard = card();
        serverCard.addView(sectionTitle("CONEXIÓN AL SERVIDOR"));
        LinearLayout hostRow = new LinearLayout(this);
        hostRow.setGravity(Gravity.CENTER_VERTICAL);
        hostField = editField("IP o host del servidor", InputType.TYPE_CLASS_TEXT);
        hostField.setText(serverHost);
        hostRow.addView(hostField, new LinearLayout.LayoutParams(0, dp(50), 1));
        portField = editField("Puerto", InputType.TYPE_CLASS_NUMBER);
        portField.setText(String.valueOf(serverPort));
        LinearLayout.LayoutParams portParams = new LinearLayout.LayoutParams(dp(92), dp(50));
        portParams.leftMargin = dp(8);
        hostRow.addView(portField, portParams);
        serverCard.addView(hostRow);

        connectButton = actionButton("Conectar / Reintentar", Color.rgb(36, 117, 207));
        connectButton.setCompoundDrawablesWithIntrinsicBounds(R.drawable.server_network_icon, 0, 0, 0);
        connectButton.setOnClickListener(v -> connectToServer(true));
        LinearLayout.LayoutParams connectParams = new LinearLayout.LayoutParams(-1, dp(50));
        connectParams.topMargin = dp(9);
        serverCard.addView(connectButton, connectParams);

        statusText = label("Preparando conexión...", 13, Color.rgb(199, 215, 232), false);
        statusText.setPadding(0, dp(10), 0, 0);
        serverCard.addView(statusText);
        root.addView(serverCard);

        LinearLayout accountCard = card();
        accountCard.addView(sectionTitle("CUENTA"));
        userField = editField("Nombre de usuario", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        accountCard.addView(userField, new LinearLayout.LayoutParams(-1, dp(50)));
        passField = editField("Contraseña", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        LinearLayout.LayoutParams passParams = new LinearLayout.LayoutParams(-1, dp(50));
        passParams.topMargin = dp(8);
        accountCard.addView(passField, passParams);

        LinearLayout authRow = new LinearLayout(this);
        Button create = actionButton("Crear cuenta", Color.rgb(30, 145, 87));
        registerButton = create;
        create.setOnClickListener(v -> submitAuth(true));
        Button enter = actionButton("Entrar", Color.rgb(37, 105, 190));
        loginButton = enter;
        enter.setOnClickListener(v -> submitAuth(false));
        LinearLayout.LayoutParams half = new LinearLayout.LayoutParams(0, dp(50), 1);
        authRow.addView(create, half);
        LinearLayout.LayoutParams half2 = new LinearLayout.LayoutParams(0, dp(50), 1);
        half2.leftMargin = dp(8);
        authRow.addView(enter, half2);
        LinearLayout.LayoutParams authParams = new LinearLayout.LayoutParams(-1, -2);
        authParams.topMargin = dp(10);
        accountCard.addView(authRow, authParams);
        accountText = label("No has iniciado sesión", 13, Color.rgb(190, 207, 224), false);
        accountText.setPadding(0, dp(10), 0, 0);
        accountCard.addView(accountText);
        root.addView(accountCard);

        TextView quickTitle = label("ACCESOS RÁPIDOS", 16, Color.WHITE, true);
        quickTitle.setPadding(dp(3), dp(16), dp(3), dp(8));
        root.addView(quickTitle);
        LinearLayout quickRow = new LinearLayout(this);
        quickRow.setGravity(Gravity.CENTER);
        quickRow.addView(actionTile(R.drawable.play_button_icon, "Juegos", () -> showGames()));
        quickRow.addView(actionTile(R.drawable.classic_avatar, "Avatar", () -> showAvatar()));
        quickRow.addView(actionTile(R.drawable.profile_button_icon, "Perfil", () -> showProfile()));
        quickRow.addView(actionTile(R.drawable.settings_button_icon, "Ajustes", () -> showSettings()));
        root.addView(quickRow);

        LinearLayout studioCard = card();
        studioCard.addView(sectionTitle("CREACIÓN DE JUEGOS"));
        TextView studioDescription = label(
                "Robad Studio: editor 3D, Explorer, propiedades, scripts Lua, herramientas, inventario y publicación.",
                13, Color.rgb(187, 204, 222), false);
        studioDescription.setPadding(0, dp(2), 0, dp(10));
        studioCard.addView(studioDescription);
        Button studioButton = actionButton("Abrir Robad Studio", Color.rgb(153, 48, 62));
        studioButton.setOnClickListener(v -> startActivity(
                new Intent(MainActivity.this, RobadStudioActivity.class)));
        studioCard.addView(studioButton, new LinearLayout.LayoutParams(-1, dp(52)));
        root.addView(studioCard);

        TextView galleryTitle = label("MUNDOS, PERSONAJES Y OBJETOS", 14, Color.WHITE, true);
        galleryTitle.setPadding(dp(3), dp(16), dp(3), dp(8));
        root.addView(galleryTitle);
        HorizontalScrollView galleryScroll = new HorizontalScrollView(this);
        galleryScroll.setHorizontalScrollBarEnabled(false);
        LinearLayout galleryRow = new LinearLayout(this);
        galleryRow.setOrientation(LinearLayout.HORIZONTAL);
        galleryRow.addView(galleryThumb(R.drawable.grass_terrain_block, "Terreno"));
        galleryRow.addView(galleryThumb(R.drawable.obstacle_course_platform, "Obby"));
        galleryRow.addView(galleryThumb(R.drawable.floating_island_scene, "Isla"));
        galleryRow.addView(galleryThumb(R.drawable.red_cap_avatar, "Avatar rojo"));
        galleryRow.addView(galleryThumb(R.drawable.blue_cap_avatar, "Avatar azul"));
        galleryRow.addView(galleryThumb(R.drawable.friends_button_icon, "Amigos"));
        galleryRow.addView(galleryThumb(R.drawable.backpack_button_icon, "Mochila"));
        galleryRow.addView(galleryThumb(R.drawable.gold_coins_icon, "Monedas"));
        galleryRow.addView(galleryThumb(R.drawable.home_button_icon, "Inicio"));
        galleryScroll.addView(galleryRow);
        root.addView(galleryScroll, new LinearLayout.LayoutParams(-1, dp(112)));

        LinearLayout gamesCard = card();
        gamesCard.addView(sectionTitle("JUEGOS PUBLICADOS"));
        gamesEmptyText = label("Conéctate e inicia sesión para cargar los juegos.", 13, Color.rgb(187, 204, 222), false);
        gamesEmptyText.setPadding(0, dp(4), 0, dp(8));
        gamesCard.addView(gamesEmptyText);
        gamesContainer = new LinearLayout(this);
        gamesContainer.setOrientation(LinearLayout.VERTICAL);
        gamesCard.addView(gamesContainer);
        playButton = actionButton("Jugar al juego seleccionado", Color.rgb(33, 157, 91));
        playButton.setEnabled(false);
        playButton.setOnClickListener(v -> launchSelectedGame());
        LinearLayout.LayoutParams playParams = new LinearLayout.LayoutParams(-1, dp(52));
        playParams.topMargin = dp(10);
        gamesCard.addView(playButton, playParams);
        root.addView(gamesCard);

        TextView footer = label("FlingEngine · C++ Native Engine + Robad Studio · 7777 / 8081", 11, Color.rgb(130, 151, 174), false);
        footer.setGravity(Gravity.CENTER);
        footer.setPadding(0, dp(16), 0, 0);
        root.addView(footer);
        return scrollView;
    }

    private LinearLayout card() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(14), dp(14), dp(14), dp(14));
        box.setBackground(rounded(Color.rgb(28, 43, 62), Color.rgb(53, 75, 100), 16));
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, -2);
        p.topMargin = dp(12);
        box.setLayoutParams(p);
        return box;
    }

    private TextView sectionTitle(String text) {
        TextView t = label(text, 13, Color.rgb(123, 190, 255), true);
        t.setPadding(0, 0, 0, dp(10));
        return t;
    }

    private TextView label(String text, float size, int color, boolean bold) {
        TextView t = new TextView(this);
        t.setText(text);
        t.setTextSize(size);
        t.setTextColor(color);
        if (bold) t.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return t;
    }

    private EditText editField(String hint, int inputType) {
        EditText e = new EditText(this);
        e.setSingleLine(true);
        e.setTextSize(15);
        e.setTextColor(Color.WHITE);
        e.setHintTextColor(Color.rgb(155, 174, 194));
        e.setHint(hint);
        e.setInputType(inputType);
        e.setPadding(dp(12), 0, dp(12), 0);
        e.setBackground(rounded(Color.rgb(16, 29, 45), Color.rgb(66, 91, 119), 10));
        return e;
    }

    private Button actionButton(String text, int color) {
        Button b = new Button(this);
        b.setText(text);
        b.setAllCaps(false);
        b.setTextSize(14);
        b.setTextColor(Color.WHITE);
        b.setGravity(Gravity.CENTER);
        b.setPadding(dp(10), 0, dp(10), 0);
        b.setBackground(rounded(color, 0, 12));
        return b;
    }

    private View galleryThumb(int imageRes, String title) {
        LinearLayout tile = new LinearLayout(this);
        tile.setOrientation(LinearLayout.VERTICAL);
        tile.setGravity(Gravity.CENTER);
        tile.setPadding(dp(5), dp(5), dp(5), dp(5));
        tile.setBackground(rounded(Color.rgb(28, 43, 62), Color.rgb(53, 75, 100), 12));
        tile.addView(image(imageRes, 62, 62, title));
        TextView caption = label(title, 10, Color.WHITE, false);
        caption.setGravity(Gravity.CENTER);
        caption.setPadding(0, dp(2), 0, 0);
        tile.addView(caption);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(dp(88), dp(102));
        p.setMargins(dp(3), 0, dp(3), 0);
        tile.setLayoutParams(p);
        return tile;
    }

    private View actionTile(int imageRes, String title, Runnable action) {
        LinearLayout tile = new LinearLayout(this);
        tile.setOrientation(LinearLayout.VERTICAL);
        tile.setGravity(Gravity.CENTER);
        tile.setPadding(dp(5), dp(8), dp(5), dp(8));
        tile.setBackground(rounded(Color.rgb(28, 43, 62), Color.rgb(53, 75, 100), 14));
        ImageView icon = image(imageRes, 54, 54, title);
        tile.addView(icon);
        TextView caption = label(title, 12, Color.WHITE, true);
        caption.setGravity(Gravity.CENTER);
        caption.setPadding(0, dp(5), 0, 0);
        tile.addView(caption);
        tile.setOnClickListener(v -> action.run());
        tile.setClickable(true);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(0, dp(105), 1);
        p.setMargins(dp(3), 0, dp(3), 0);
        tile.setLayoutParams(p);
        return tile;
    }

    private ImageView image(int resource, int widthDp, int heightDp, String description) {
        ImageView img = new ImageView(this);
        img.setImageResource(resource);
        img.setContentDescription(description);
        img.setScaleType(ImageView.ScaleType.FIT_CENTER);
        if (widthDp > 0 || heightDp > 0) {
            img.setLayoutParams(new LinearLayout.LayoutParams(widthDp < 0 ? -1 : dp(widthDp), heightDp < 0 ? -1 : dp(heightDp)));
        }
        return img;
    }

    private GradientDrawable rounded(int color, int stroke, int radiusDp) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(color);
        d.setCornerRadius(dp(radiusDp));
        if (stroke != 0) d.setStroke(dp(1), stroke);
        return d;
    }

    private int dp(float value) { return (int) (value * getResources().getDisplayMetrics().density + 0.5f); }

    private void connectToServer(boolean fromButton) {
        if (connecting) return;
        String host = hostField == null ? serverHost : hostField.getText().toString().trim();
        String portValue = portField == null ? String.valueOf(serverPort) : portField.getText().toString().trim();
        int port;
        try {
            port = Integer.parseInt(portValue);
            if (host.isEmpty() || port < 1 || port > 65535) throw new NumberFormatException();
        } catch (NumberFormatException ex) {
            setStatus("Escribe un host y un puerto válido (1-65535).", true);
            return;
        }

        serverHost = host;
        serverPort = port;
        getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString("host", host).putInt("port", port).apply();
        connecting = true;
        connected = false;
        socketAuthenticated = false;
        updateAuthControls();
        if (connectButton != null) connectButton.setText("Conectando...");
        setStatus("Conectando con " + host + ":" + port + "...", false);

        io.execute(() -> {
            net.nativeDisconnect();
            boolean ok = net.nativeConnect(host, port);
            runOnUiThread(() -> {
                connecting = false;
                connected = ok;
                socketAuthenticated = false;
                nextReconnectAtMs = ok ? 0L : SystemClock.uptimeMillis() + 5000L;
                if (connectButton != null) connectButton.setText("Conectar / Reintentar");
                setStatus(ok ? "Conectado a " + host + ":" + port + ". Ya puedes entrar o registrarte." :
                        "No se pudo conectar. Inicia el servidor en Termux y pulsa Reintentar.", !ok);
                updateAuthControls();
                if (ok) startRememberedLoginIfNeeded();
                if (fromButton && !ok) Toast.makeText(this, "Servidor no disponible", Toast.LENGTH_SHORT).show();
            });
        });
    }

    private void startRememberedLoginIfNeeded() {
        if (!connected || socketAuthenticated || rememberedLoginInFlight) return;
        // Read again after the TCP connection is ready. This also covers a
        // device Keystore that was not ready during the earliest Activity call.
        if (rememberedUsername == null || rememberedPassword == null) {
            SessionStore.Credentials stored = SessionStore.load(this);
            if (stored != null) {
                rememberedUsername = stored.username;
                rememberedPassword = stored.password;
            }
        }
        final String user = rememberedUsername != null ? rememberedUsername : loggedInUser;
        final String password = rememberedPassword != null ? rememberedPassword : activePassword;
        if (user == null || password == null) return;
        rememberedLoginInFlight = true;
        pendingPassword = password;
        if (userField != null) userField.setText(user);
        if (passField != null) passField.setText(password);
        setStatus("Restaurando la sesión de " + user + "...", false);
        io.execute(() -> net.nativeLogin(user, password));
    }

    private void submitAuth(boolean register) {
        String username = userField.getText().toString().trim();
        String password = passField.getText().toString();
        if (username.isEmpty() || password.isEmpty()) {
            setStatus("Completa usuario y contraseña.", true);
            return;
        }
        if (username.contains("|") || password.contains("|")) {
            setStatus("No uses el carácter | en usuario o contraseña.", true);
            return;
        }
        if (!connected) {
            setStatus("Primero conecta el servidor con el botón azul.", true);
            return;
        }
        pendingPassword = password;
        setStatus(register ? "Enviando registro..." : "Comprobando cuenta...", false);
        io.execute(() -> {
            if (register) net.nativeRegister(username, password);
            else net.nativeLogin(username, password);
            runOnUiThread(() -> setStatus("Solicitud enviada. Esperando respuesta del servidor...", false));
        });
    }

    private void updateAuthControls() {
        if (registerButton != null) registerButton.setEnabled(connected && !connecting);
        if (loginButton != null) loginButton.setEnabled(connected && !connecting);
        if (connectButton != null) connectButton.setEnabled(!connecting);
        if (playButton != null) playButton.setEnabled(connected && loggedInUser != null &&
                activePassword != null && selectedGameIndex >= 0);
        if (accountText != null) accountText.setText(loggedInUser == null ? "No has iniciado sesión" : "Sesión iniciada: " + loggedInUser);
    }

    private void setStatus(String message, boolean error) {
        if (statusText != null) {
            statusText.setText(message);
            statusText.setTextColor(error ? Color.rgb(255, 132, 132) : Color.rgb(177, 220, 255));
        }
    }

    private final Runnable pollRunnable = new Runnable() {
        @Override public void run() {
            String event;
            while ((event = net.nativePollEvent()) != null) handleServerEvent(event);
            boolean nativeConnected = net.nativeIsConnected();
            if (connected && !nativeConnected) {
                connected = false;
                socketAuthenticated = false;
                if (loggedInUser != null && activePassword != null) {
                    persistActiveSession("socket-disconnect");
                    rememberedUsername = loggedInUser;
                    rememberedPassword = activePassword;
                    loggedInUser = null;
                    activePassword = null;
                }
                // Let the next successful connection try the saved credentials again.
                rememberedLoginInFlight = false;
                pendingPassword = null;
                setStatus("Se perdió la conexión. La sesión se conserva; reconecta para restaurarla.", true);
                updateAuthControls();
            }
            if (!connected && !connecting && !isFinishing() &&
                    (hasRememberedSession || rememberedUsername != null ||
                            (loggedInUser != null && activePassword != null)) &&
                    SystemClock.uptimeMillis() >= nextReconnectAtMs) {
                connectToServer(false);
            }
            if (!isFinishing()) handler.postDelayed(this, 180);
        }
    };

    private void handleServerEvent(String encoded) {
        int sep = encoded.indexOf('|');
        if (sep < 0) return;
        int type;
        try { type = Integer.parseInt(encoded.substring(0, sep)); }
        catch (NumberFormatException ex) { return; }
        String payload = encoded.substring(sep + 1);
        if (type == 3) {
            // Keep the remembered password encrypted with a device-bound Android Keystore key.
            loggedInUser = payload;
            socketAuthenticated = true;
            activePassword = pendingPassword;
            if (activePassword == null && rememberedUsername != null &&
                    rememberedUsername.equals(payload)) {
                activePassword = rememberedPassword;
            }
            if (activePassword == null && passField != null) {
                String visibleEntry = passField.getText().toString();
                if (!visibleEntry.isEmpty()) activePassword = visibleEntry;
            }
            pendingPassword = null;
            rememberedLoginInFlight = false;
            rememberedUsername = null;
            rememberedPassword = null;
            boolean sessionSaved = activePassword != null;
            if (activePassword != null) {
                try {
                    SessionStore.save(this, loggedInUser, activePassword);
                    hasRememberedSession = true;
                } catch (Exception storageError) {
                    sessionSaved = false;
                    Log.e("FlingSession", "Could not persist encrypted login", storageError);
                }
            }
            setStatus(sessionSaved
                    ? "Sesión iniciada como " + loggedInUser + ". Cargando juegos..."
                    : "Sesión iniciada como " + loggedInUser + ", pero no se pudo guardar el acceso en este dispositivo.",
                    !sessionSaved);
            updateAuthControls();
            io.execute(net::nativeRequestGameList);
        } else if (type == 4 || type == 99) {
            // A rejected auto-login or a generic server error must not erase the
            // encrypted device session. Temporary server/account-file problems
            // are not proof that the locally saved password is invalid.
            boolean restoring = rememberedLoginInFlight;
            rememberedLoginInFlight = false;
            socketAuthenticated = false;
            activePassword = null;
            pendingPassword = null;
            updateAuthControls();
            if (restoring) {
                setStatus("No se pudo restaurar la sesión automáticamente. El acceso guardado se conserva; inicia sesión manualmente si es necesario. " + payload, true);
            } else {
                setStatus("Error del servidor: " + payload, true);
            }
        } else if (type == 6) {
            games.clear();
            for (String entry : payload.split(";")) {
                if (entry.isEmpty()) continue;
                String[] fields = entry.split(",", 4);
                if (fields.length >= 2) games.add(fields);
            }
            renderGames();
        }
    }

    private void renderGames() {
        gamesContainer.removeAllViews();
        selectedGameIndex = -1;
        if (games.isEmpty()) {
            gamesEmptyText.setText("No hay juegos publicados en este servidor.");
        } else {
            gamesEmptyText.setText("Toca un juego para seleccionarlo.");
            for (int i = 0; i < games.size(); i++) {
                final int index = i;
                String[] game = games.get(i);
                LinearLayout row = new LinearLayout(this);
                row.setOrientation(LinearLayout.HORIZONTAL);
                row.setGravity(Gravity.CENTER_VERTICAL);
                row.setPadding(dp(10), dp(9), dp(10), dp(9));
                row.setBackground(rounded(Color.rgb(17, 31, 48), Color.rgb(58, 80, 106), 10));
                ImageView icon = image(gameThumbnail(game), 76, 54, "Miniatura del juego " + game[1]);
                icon.setScaleType(ImageView.ScaleType.CENTER_CROP);
                row.addView(icon);
                LinearLayout details = new LinearLayout(this);
                details.setOrientation(LinearLayout.VERTICAL);
                details.setPadding(dp(10), 0, 0, 0);
                details.addView(label(game[1], 15, Color.WHITE, true));
                String description = game.length > 2 ? game[2] : "Experiencia FlingEngine";
                details.addView(label(description, 11, Color.rgb(170, 190, 210), false));
                row.addView(details, new LinearLayout.LayoutParams(0, -2, 1));
                row.setOnClickListener(v -> {
                    selectedGameIndex = index;
                    for (int j = 0; j < gamesContainer.getChildCount(); j++) {
                        gamesContainer.getChildAt(j).setBackground(rounded(
                                j == index ? Color.rgb(35, 74, 110) : Color.rgb(17, 31, 48),
                                Color.rgb(58, 80, 106), 10));
                    }
                    updateAuthControls();
                    setStatus("Seleccionado: " + games.get(index)[1], false);
                });
                LinearLayout.LayoutParams rowParams = new LinearLayout.LayoutParams(-1, -2);
                rowParams.bottomMargin = dp(7);
                gamesContainer.addView(row, rowParams);
            }
        }
        updateAuthControls();
    }

    private void launchSelectedGame() {
        if (!connected || loggedInUser == null || activePassword == null ||
                selectedGameIndex < 0 || selectedGameIndex >= games.size()) {
            setStatus("Conecta el servidor, inicia sesión y selecciona un juego.", true);
            return;
        }
        persistActiveSession("launchGame");
        String[] selectedGame = games.get(selectedGameIndex);
        String gameId = selectedGame[0];
        Intent intent = new Intent(this, GameNativeActivity.class);
        intent.putExtra("game_id", gameId);
        intent.putExtra("game_title", selectedGame.length > 1 ? selectedGame[1] : "Partida FlingEngine");
        intent.putExtra("game_thumbnail_res", gameThumbnail(selectedGame));
        intent.putExtra("server_host", serverHost);
        intent.putExtra("server_port", serverPort);
        intent.putExtra("player_name", loggedInUser);
        intent.putExtra("player_password", activePassword == null ? "" : activePassword);
        startActivity(intent);
    }

    private int gameThumbnail(String[] game) {
        String id = game != null && game.length > 0 && game[0] != null
                ? game[0].toLowerCase(java.util.Locale.ROOT) : "";
        String text = game != null && game.length > 2 && game[2] != null
                ? game[2].toLowerCase(java.util.Locale.ROOT) : "";
        if (id.contains("obby") || text.contains("obstaculo") || text.contains("obstacle")) {
            return R.drawable.obstacle_course_platform;
        }
        if (id.contains("island") || text.contains("isla")) {
            return R.drawable.floating_island_scene;
        }
        return R.drawable.classic_town_scene;
    }

    private void showGames() {
        scrollView.smoothScrollTo(0, gamesContainer.getTop());
        if (connected && loggedInUser != null) io.execute(net::nativeRequestGameList);
        else Toast.makeText(this, "Conecta e inicia sesión para cargar los juegos", Toast.LENGTH_SHORT).show();
    }

    private void showAvatar() {
        ImageView avatar = image(R.drawable.classic_avatar, 220, 220, "Avatar clásico FlingEngine");
        LinearLayout box = new LinearLayout(this);
        box.setGravity(Gravity.CENTER);
        box.setPadding(dp(18), dp(12), dp(18), dp(12));
        box.addView(avatar);
        new AlertDialog.Builder(this).setTitle("Avatar clásico").setView(box)
                .setPositiveButton("Cerrar", null).show();
    }

    private void showProfile() {
        String name = loggedInUser == null ? "No has iniciado sesión" : "Usuario: " + loggedInUser;
        new AlertDialog.Builder(this).setTitle("Perfil FlingEngine").setMessage(name + "\nServidor: " + serverHost + ":" + serverPort)
                .setPositiveButton("Cerrar", null).show();
    }

    private void showSettings() {
        LinearLayout box = new LinearLayout(this);
        box.setPadding(dp(18), dp(8), dp(18), dp(8));
        box.setOrientation(LinearLayout.VERTICAL);
        EditText host = editField("IP o host", InputType.TYPE_CLASS_TEXT);
        host.setText(serverHost);
        EditText port = editField("Puerto", InputType.TYPE_CLASS_NUMBER);
        port.setText(String.valueOf(serverPort));
        box.addView(host, new LinearLayout.LayoutParams(-1, dp(50)));
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, dp(50));
        p.topMargin = dp(8);
        box.addView(port, p);
        new AlertDialog.Builder(this).setTitle("Ajustes de conexión").setView(box)
                .setNegativeButton("Cancelar", null)
                .setPositiveButton("Guardar y conectar", (dialog, which) -> {
                    hostField.setText(host.getText().toString().trim());
                    portField.setText(port.getText().toString().trim());
                    connectToServer(true);
                }).show();
    }

    /** Commit the remembered login before Android backgrounds or destroys this Activity. */
    private void persistActiveSession(String reason) {
        if (loggedInUser == null || activePassword == null || activePassword.isEmpty()) return;
        try {
            SessionStore.save(this, loggedInUser, activePassword);
            hasRememberedSession = true;
            Log.i("FlingSession", "Remembered session committed during " + reason);
        } catch (Exception error) {
            Log.e("FlingSession", "Could not persist session during " + reason, error);
        }
    }

    @Override protected void onPause() {
        persistActiveSession("onPause");
        super.onPause();
    }

    @Override protected void onStop() {
        persistActiveSession("onStop");
        super.onStop();
    }

    @Override protected void onResume() {
        super.onResume();
        // Returning from a native game may find the home-screen socket closed.
        // Reconnect and authenticate again without asking the player to log in.
        if (!connected && !connecting && hostField != null && portField != null) {
            connectToServer(false);
        }
    }

    @Override protected void onDestroy() {
        persistActiveSession("onDestroy");
        handler.removeCallbacks(pollRunnable);
        io.execute(net::nativeDisconnect);
        io.shutdown();
        pendingPassword = null;
        activePassword = null;
        super.onDestroy();
    }
}
