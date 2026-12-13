package com.flingengine.game;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.pm.PackageManager;
import android.Manifest;
import android.os.Build;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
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

import org.json.JSONArray;
import org.json.JSONObject;

/** FlingEngine login, server settings and published-games menu. */
public class MainActivity extends Activity {
    private static final int DEFAULT_PORT = BuildConfig.ROBAD_DEFAULT_PORT;
    private static final String PREFS = "fling_engine_settings";

    private final NetBridge net = new NetBridge();
    private final Handler handler = new Handler();
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final List<String[]> games = new ArrayList<>();

    private EditText hostField, portField, userField, passField;
    private TextView statusText, accountText, gamesEmptyText, walletBalanceText;
    private Button coinsButton, friendsButton, supportButton;
    private LinearLayout gamesContainer;
    private Button connectButton, registerButton, loginButton, playButton;
    private ScrollView scrollView;

    private volatile boolean connected = false;
    private volatile boolean connecting = false;
    private String serverHost = BuildConfig.ROBAD_DEFAULT_HOST;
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
    private String pendingDeepLinkGameId = null;
    private volatile String apiToken = null;
    private volatile String apiBase = null;
    private volatile boolean apiReady = false;
    private static final String SUPPORT_CHANNEL = "robad_support_updates";
    private final Runnable supportNotificationPoll = new Runnable() {
        @Override public void run() {
            if (isFinishing() || !apiReady || loggedInUser == null || !"aemarcos".equalsIgnoreCase(loggedInUser)) return;
            checkSupportInbox();
            handler.postDelayed(this, 60000L);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        String defaultHost = BuildConfig.ROBAD_DEFAULT_HOST == null || BuildConfig.ROBAD_DEFAULT_HOST.trim().isEmpty()
                ? "127.0.0.1" : BuildConfig.ROBAD_DEFAULT_HOST.trim();
        serverHost = prefs.getString("host", defaultHost);
        serverPort = prefs.getInt("port", DEFAULT_PORT);
        acceptGameDeepLink(getIntent());
        hasRememberedSession = SessionStore.hasStoredSession(this);
        SessionStore.Credentials remembered = SessionStore.load(this);
        if (remembered != null) {
            rememberedUsername = remembered.username;
            rememberedPassword = remembered.password;
        }
        setContentView(buildUi());
        createSupportNotificationChannel();
        requestSupportNotificationPermission();
        if (rememberedUsername != null && userField != null) userField.setText(rememberedUsername);
        updateAuthControls();
        connectToServer(false);
        handler.post(pollRunnable);
    }

    private View buildUi() {
        scrollView = new ScrollView(this);
        scrollView.setFillViewport(true);
        scrollView.setBackgroundColor(Color.rgb(17, 17, 22));

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(16), dp(18), dp(16), dp(28));
        scrollView.addView(root);

        LinearLayout header = new LinearLayout(this);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(dp(4), dp(4), dp(4), dp(12));
        ImageView logo = image(R.drawable.robad_logo, 52, 52, "Robad");
        header.addView(logo);
        LinearLayout titleColumn = new LinearLayout(this);
        titleColumn.setOrientation(LinearLayout.VERTICAL);
        titleColumn.setPadding(dp(12), 0, 0, 0);
        TextView title = label("Robad", 26, Color.WHITE, true);
        TextView subtitle = label("Inicio · juega, crea y conecta", 12, Color.rgb(185, 185, 197), false);
        titleColumn.addView(title);
        titleColumn.addView(subtitle);
        header.addView(titleColumn, new LinearLayout.LayoutParams(0, -2, 1));
        root.addView(header);

        ImageView hero = image(R.drawable.classic_town_scene, -1, 176, "FlingEngine classic town");
        hero.setScaleType(ImageView.ScaleType.CENTER_CROP);
        hero.setBackground(rounded(Color.rgb(31, 31, 39), 0, 18));
        hero.setClipToOutline(true);
        root.addView(hero, new LinearLayout.LayoutParams(-1, dp(176)));

        TextView welcome = label("Juega, crea tu cuenta y entra al mundo", 17, Color.WHITE, true);
        welcome.setPadding(dp(2), dp(16), dp(2), dp(10));
        root.addView(welcome);

        LinearLayout serverCard = card();
        serverCard.addView(sectionTitle("CONEXIÓN AL SERVIDOR"));
        LinearLayout hostRow = new LinearLayout(this);
        hostRow.setGravity(Gravity.CENTER_VERTICAL);
        hostField = editField("Dominio público o IP (sin https://)", InputType.TYPE_CLASS_TEXT);
        hostField.setText(serverHost);
        hostRow.addView(hostField, new LinearLayout.LayoutParams(0, dp(50), 1));
        portField = editField("Puerto", InputType.TYPE_CLASS_NUMBER);
        portField.setText(String.valueOf(serverPort));
        LinearLayout.LayoutParams portParams = new LinearLayout.LayoutParams(dp(92), dp(50));
        portParams.leftMargin = dp(8);
        hostRow.addView(portField, portParams);
        serverCard.addView(hostRow);
        TextView networkHint = label("Internet: escribe tu dominio público. Los dominios públicos usan TLS; las IP privadas conservan la conexión local.", 12, Color.rgb(150, 176, 201), false);
        networkHint.setPadding(dp(2), dp(5), dp(2), dp(2));
        serverCard.addView(networkHint);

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
        LinearLayout profileRow = new LinearLayout(this);
        profileRow.setGravity(Gravity.CENTER_VERTICAL);
        profileRow.setPadding(0, 0, 0, dp(10));
        profileRow.addView(image(R.drawable.classic_avatar, 48, 48, "Avatar de perfil"));
        LinearLayout profileLabels = new LinearLayout(this);
        profileLabels.setOrientation(LinearLayout.VERTICAL);
        profileLabels.setPadding(dp(12), 0, 0, 0);
        profileLabels.addView(label("Tu perfil", 18, Color.WHITE, true));
        profileLabels.addView(label("Cuenta de Robad", 12, Color.rgb(185, 185, 197), false));
        profileRow.addView(profileLabels, new LinearLayout.LayoutParams(0, -2, 1));
        accountCard.addView(profileRow);
        userField = editField("Nombre de usuario", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            userField.setAutofillHints(View.AUTOFILL_HINT_USERNAME);
            userField.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_YES);
        }
        accountCard.addView(userField, new LinearLayout.LayoutParams(-1, dp(50)));
        passField = editField("Contraseña", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            passField.setAutofillHints("newPassword", View.AUTOFILL_HINT_PASSWORD);
            passField.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_YES);
        }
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

        LinearLayout communityCard = card();
        communityCard.addView(sectionTitle("ROBAd COINS Y COMUNIDAD"));
        walletBalanceText = label("Inicia sesión para consultar tu saldo.", 16, Color.rgb(255, 213, 112), true);
        walletBalanceText.setPadding(0, 0, 0, dp(9));
        communityCard.addView(walletBalanceText);
        LinearLayout communityRow = new LinearLayout(this);
        communityRow.setGravity(Gravity.CENTER_VERTICAL);
        coinsButton = actionButton("Robad Coins", Color.rgb(157, 111, 26));
        coinsButton.setOnClickListener(v -> openCoinStore());
        friendsButton = actionButton("Amigos", Color.rgb(43, 104, 173));
        friendsButton.setOnClickListener(v -> openFriends());
        supportButton = actionButton("Soporte", Color.rgb(89, 68, 116));
        supportButton.setOnClickListener(v -> openSupport());
        LinearLayout.LayoutParams featureButton = new LinearLayout.LayoutParams(0, dp(48), 1);
        communityRow.addView(coinsButton, featureButton);
        LinearLayout.LayoutParams featureButton2 = new LinearLayout.LayoutParams(0, dp(48), 1);
        featureButton2.leftMargin = dp(6);
        communityRow.addView(friendsButton, featureButton2);
        LinearLayout.LayoutParams featureButton3 = new LinearLayout.LayoutParams(0, dp(48), 1);
        featureButton3.leftMargin = dp(6);
        communityRow.addView(supportButton, featureButton3);
        communityCard.addView(communityRow);
        root.addView(communityCard);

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
        studioButton.setOnClickListener(v -> {
            try {
                Intent studioIntent = new Intent(MainActivity.this, RobadStudioActivity.class);
                studioIntent.putExtra("studio_url", RobadApiClient.studioUrlForHost(serverHost));
                startActivity(studioIntent);
            } catch (IllegalArgumentException invalidHost) {
                Toast.makeText(MainActivity.this, invalidHost.getMessage(), Toast.LENGTH_LONG).show();
            }
        });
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
        box.setBackground(rounded(Color.rgb(32, 32, 42), Color.rgb(55, 55, 66), 16));
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, -2);
        p.topMargin = dp(12);
        box.setLayoutParams(p);
        return box;
    }

    private TextView sectionTitle(String text) {
        TextView t = label(text, 13, Color.rgb(198, 198, 209), true);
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
        e.setHintTextColor(Color.rgb(143, 143, 155));
        e.setHint(hint);
        e.setInputType(inputType);
        e.setPadding(dp(12), 0, dp(12), 0);
        e.setBackground(rounded(Color.rgb(21, 21, 28), Color.rgb(73, 73, 87), 10));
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
        tile.setBackground(rounded(Color.rgb(30, 30, 39), Color.rgb(55, 55, 66), 12));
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
        tile.setBackground(rounded(Color.rgb(30, 30, 39), Color.rgb(55, 55, 66), 14));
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
            if (host.isEmpty() || host.contains("://") || host.contains("/") ||
                    host.contains("\\") || host.contains("@") || host.matches(".*\\s+.*") ||
                    port < 1 || port > 65535) throw new NumberFormatException();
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
        if (!username.matches("[A-Za-z0-9_]{3,16}")) {
            setStatus("El usuario debe tener entre 3 y 16 letras, números o guion bajo.", true);
            return;
        }
        if (password.length() > 72 || (register && password.length() < 10)) {
            setStatus("La contraseña nueva debe tener entre 10 y 72 caracteres.", true);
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
        if (accountText != null) accountText.setText(loggedInUser == null ? "No has iniciado sesión" :
                (apiReady ? "Sesión iniciada: " + loggedInUser + " · Robad conectado" : "Sesión nativa: " + loggedInUser + " · Sincronizando Robad…"));
        if (coinsButton != null) coinsButton.setEnabled(apiReady);
        if (friendsButton != null) friendsButton.setEnabled(apiReady);
        if (supportButton != null) supportButton.setEnabled(apiReady);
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
            final String webUser = loggedInUser;
            final String webPassword = activePassword;
            if (webUser != null && webPassword != null) syncRobadApiSession(webUser, webPassword);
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
            tryAutoLaunchPendingGame();
        }
    }

    private void acceptGameDeepLink(Intent intent) {
        if (intent == null || !Intent.ACTION_VIEW.equals(intent.getAction())) return;
        Uri uri = intent.getData();
        if (uri == null || !"robad".equalsIgnoreCase(uri.getScheme())
                || !"game".equalsIgnoreCase(uri.getHost())) return;
        String gameId = uri.getLastPathSegment();
        if (gameId == null || !gameId.matches("[A-Za-z0-9._-]{1,100}")) {
            setStatus("El enlace de juego de Robad no es válido.", true);
            return;
        }
        String oldHost = serverHost;
        int oldPort = serverPort;
        String linkedHost = uri.getQueryParameter("host");
        if (linkedHost != null && linkedHost.matches("[A-Za-z0-9.:-]{1,253}")
                && !linkedHost.contains("..")) serverHost = linkedHost;
        String linkedPort = uri.getQueryParameter("port");
        if (linkedPort != null) {
            try {
                int candidatePort = Integer.parseInt(linkedPort);
                if (candidatePort >= 1 && candidatePort <= 65535) serverPort = candidatePort;
            } catch (NumberFormatException ignored) { }
        }
        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                .putString("host", serverHost).putInt("port", serverPort).apply();
        if (hostField != null) hostField.setText(serverHost);
        if (portField != null) portField.setText(String.valueOf(serverPort));
        pendingDeepLinkGameId = gameId;
        if (connected && (oldHost == null || !oldHost.equals(serverHost) || oldPort != serverPort)) {
            connectToServer(false);
        } else if (connected && socketAuthenticated) {
            tryAutoLaunchPendingGame();
        } else if (connected) {
            startRememberedLoginIfNeeded();
        } else if (!connecting && hostField != null) {
            connectToServer(false);
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        acceptGameDeepLink(intent);
    }

    private void tryAutoLaunchPendingGame() {
        if (pendingDeepLinkGameId == null || !connected || !socketAuthenticated
                || loggedInUser == null || activePassword == null) return;
        for (int i = 0; i < games.size(); i++) {
            if (pendingDeepLinkGameId.equals(games.get(i)[0])) {
                selectedGameIndex = i;
                pendingDeepLinkGameId = null;
                updateAuthControls();
                setStatus("Abriendo " + games.get(i)[1] + " desde Robad...", false);
                launchSelectedGame();
                return;
            }
        }
        setStatus("No se encontró el juego solicitado en el servidor: " + pendingDeepLinkGameId, true);
        pendingDeepLinkGameId = null;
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

    private String apiBaseForCurrentHost() {
        return RobadApiClient.baseUrlForHost(serverHost);
    }

    /** Creates/reuses the shared Robad web session after the native TCP server authenticates the player. */
    private void syncRobadApiSession(String username, String password) {
        apiReady = false;
        apiToken = null;
        apiBase = apiBaseForCurrentHost();
        updateAuthControls();
        io.execute(() -> {
            try {
                JSONObject body = new JSONObject(); body.put("username", username); body.put("password", password);
                JSONObject result;
                try {
                    result = RobadApiClient.request(apiBase, "/api/login", "POST", body, null);
                } catch (RobadApiClient.ApiException loginError) {
                    if (loginError.statusCode != 401) throw loginError;
                    try {
                        result = RobadApiClient.request(apiBase, "/api/register", "POST", body, null);
                    } catch (RobadApiClient.ApiException registerError) {
                        if (registerError.statusCode != 409) throw registerError;
                        result = RobadApiClient.request(apiBase, "/api/login", "POST", body, null);
                    }
                }
                String token = result.optString("token", "");
                if (token.length() != 64) throw new java.io.IOException("Robad no devolvió un token de sesión válido.");
                apiToken = token;
                apiReady = true;
                JSONObject wallet = RobadApiClient.request(apiBase, "/api/wallet", "GET", null, token);
                int balance = wallet.optInt("balance", 0);
                runOnUiThread(() -> {
                    if (walletBalanceText != null) walletBalanceText.setText("Saldo: " + balance + " Robad Coins");
                    setStatus("Cuenta conectada a Robad. Amigos, chat, tienda y soporte disponibles.", false);
                    updateAuthControls();
                    if ("aemarcos".equalsIgnoreCase(loggedInUser)) handler.post(supportNotificationPoll);
                });
            } catch (Exception error) {
                apiReady = false;
                apiToken = null;
                runOnUiThread(() -> {
                    if (walletBalanceText != null) walletBalanceText.setText("Saldo Robad no disponible");
                    setStatus("La sesión del juego funciona, pero no se pudo sincronizar con Robad: " + error.getMessage(), true);
                    updateAuthControls();
                });
            }
        });
    }

    private void requireApiSession() {
        if (!apiReady || apiToken == null || apiBase == null) {
            Toast.makeText(this, "Primero inicia sesión y espera la sincronización con Robad.", Toast.LENGTH_LONG).show();
        }
    }

    private void openCoinStore() {
        if (!apiReady) { requireApiSession(); return; }
        Intent intent = new Intent(this, CoinStoreActivity.class);
        intent.putExtra("api_base", apiBase); intent.putExtra("api_token", apiToken);
        intent.putExtra("api_username", loggedInUser);
        startActivity(intent);
    }

    private void openFriends() {
        if (!apiReady) { requireApiSession(); return; }
        Intent intent = new Intent(this, FriendsActivity.class);
        intent.putExtra("api_base", apiBase); intent.putExtra("api_token", apiToken);
        startActivity(intent);
    }

    private void openSupport() {
        if (!apiReady) { requireApiSession(); return; }
        Intent intent = new Intent(this, SupportActivity.class);
        intent.putExtra("api_base", apiBase); intent.putExtra("api_token", apiToken);
        intent.putExtra("is_admin", "aemarcos".equalsIgnoreCase(loggedInUser));
        startActivity(intent);
    }

    private void createSupportNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(SUPPORT_CHANNEL, "Soporte de Robad", NotificationManager.IMPORTANCE_DEFAULT);
            channel.setDescription("Avisos de nuevas solicitudes recibidas por el soporte de Robad.");
            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) manager.createNotificationChannel(channel);
        }
    }

    private void requestSupportNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 402);
        }
    }

    private void checkSupportInbox() {
        if (!apiReady || apiToken == null || loggedInUser == null || !"aemarcos".equalsIgnoreCase(loggedInUser)) return;
        SharedPreferences preferences = getSharedPreferences(PREFS, MODE_PRIVATE);
        long after = preferences.getLong("support_last_seen_ms", 0L);
        io.execute(() -> {
            try {
                JSONObject result = RobadApiClient.request(apiBase,
                        "/api/admin/support/tickets?after=" + after, "GET", null, apiToken);
                JSONArray tickets = result.optJSONArray("tickets");
                long latest = result.optLong("latestAt", after);
                if (after == 0L) {
                    preferences.edit().putLong("support_last_seen_ms", latest).apply();
                    return;
                }
                if (tickets != null && tickets.length() > 0) {
                    JSONObject first = tickets.optJSONObject(0);
                    String who = first == null ? "Un jugador" : first.optString("username", "Un jugador");
                    String subject = first == null ? "Nueva solicitud" : first.optString("subject", "Nueva solicitud");
                    showSupportNotification(tickets.length(), who, subject);
                    preferences.edit().putLong("support_last_seen_ms", Math.max(after, latest)).apply();
                }
            } catch (Exception error) {
                Log.w("RobadSupport", "No se pudo consultar el buzón de soporte", error);
            }
        });
    }

    private void showSupportNotification(int count, String who, String subject) {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        PendingIntent pending = PendingIntent.getActivity(this, 403,
                new Intent(this, MainActivity.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, SUPPORT_CHANNEL) : new Notification.Builder(this);
        Notification notification = builder.setSmallIcon(R.drawable.ic_launcher)
                .setContentTitle(count == 1 ? "Nueva solicitud de soporte Robad" : count + " nuevas solicitudes de soporte")
                .setContentText(who + ": " + subject)
                .setStyle(new Notification.BigTextStyle().bigText(who + ": " + subject))
                .setContentIntent(pending).setAutoCancel(true).build();
        manager.notify(403, notification);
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
        if (apiReady && "aemarcos".equalsIgnoreCase(loggedInUser)) handler.removeCallbacks(supportNotificationPoll);
        if (apiReady && "aemarcos".equalsIgnoreCase(loggedInUser)) handler.post(supportNotificationPoll);
        // Returning from a native game may find the home-screen socket closed.
        // Reconnect and authenticate again without asking the player to log in.
        if (!connected && !connecting && hostField != null && portField != null) {
            connectToServer(false);
        }
    }

    @Override protected void onDestroy() {
        persistActiveSession("onDestroy");
        handler.removeCallbacks(pollRunnable);
        handler.removeCallbacks(supportNotificationPoll);
        io.execute(net::nativeDisconnect);
        io.shutdown();
        pendingPassword = null;
        activePassword = null;
        super.onDestroy();
    }
}
