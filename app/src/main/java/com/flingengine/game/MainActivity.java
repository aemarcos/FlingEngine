package com.flingengine.game;

import android.app.Activity;
import android.animation.ObjectAnimator;
import android.animation.ValueAnimator;
import android.app.AlertDialog;
import android.app.Dialog;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.Manifest;
import android.os.Build;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.LayerDrawable;
import android.graphics.drawable.RippleDrawable;
import android.content.res.ColorStateList;
import android.os.Bundle;
import android.os.Handler;
import android.os.SystemClock;
import android.text.InputType;
import android.view.Gravity;
import android.view.Window;
import android.view.WindowManager;
import android.view.animation.LinearInterpolator;
import android.util.Base64;
import android.util.Base64InputStream;
import android.util.Log;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.Locale;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import org.json.JSONArray;
import org.json.JSONObject;

/** FlingEngine login, server settings and published-games menu. */
public class MainActivity extends Activity {
    private static final int DEFAULT_PORT = 7777;
    private static final String PREFS = "fling_engine_settings";

    private final NetBridge net = new NetBridge();
    private LanDiscoveryManager lanDiscovery;
    private String selectedLanHost = null;
    private int selectedLanPort = DEFAULT_PORT;
    private boolean lanModeSelected = false;
    private final Handler handler = new Handler();
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final List<String[]> games = new ArrayList<>();
    private final Map<String, Bitmap> serverAvatarFaceCache = new HashMap<>();

    private EditText hostField, portField, userField, passField, ageField;
    private int pendingRegistrationAge = -1;
    private TextView statusText, accountText, gamesEmptyText, walletBalanceText, dailyRewardText;
    private Button coinsButton, friendsButton, supportButton, inviteButton, dailyRewardButton, surpriseGameButton;
    private LinearLayout gamesContainer;
    private ProgressBar homeGamesProgress;
    private TextView homeGamesLoadingText;
    private boolean homeGamesLoading = false;
    private boolean preJoinAiPlayerMode = false;
    private final Runnable homeGamesLoadingTimeout = () -> {
        if (!homeGamesLoading) return;
        setHomeGamesLoading(false);
        if (games.isEmpty() && gamesEmptyText != null) {
            gamesEmptyText.setText("El catálogo está tardando más de lo habitual. Puedes volver a intentarlo desde Juegos.");
        }
    };
    private Button connectButton, registerButton, loginButton, playButton;
    private boolean dailyRewardRequestInFlight = false;
    private boolean dailyRewardLoaded = false;
    private boolean dailyRewardClaimAvailable = false;
    private ScrollView scrollView;
    private LinearLayout homeFriendsContainer, homePlayingContainer;
    private TextView homeFriendsHeading, homePlayingHeading;
    private JSONArray lastHomeFriends = new JSONArray();

    private volatile boolean connected = false;
    private volatile boolean connecting = false;
    private String serverHost = "127.0.0.1";
    private int serverPort = DEFAULT_PORT;
    private String loggedInUser = null;
    private String pendingPassword = null;
    private String activePassword = null;
    private String rememberedUsername = null;
    private String rememberedPassword = null;
    private String rememberedApiToken = null;
    private boolean rememberedLoginInFlight = false;
    // A TCP connection is not authenticated until this socket receives LoginOk.
    private boolean socketAuthenticated = false;
    private int selectedGameIndex = -1;
    private String selectedServerInstanceId = null;
    private long nextReconnectAtMs = 0L;
    private boolean hasRememberedSession = false;
    private String pendingDeepLinkGameId = null;
    private String pendingDeepLinkServerInstanceId = null;
    private volatile String apiToken = null;
    private volatile String apiBase = null;
    private volatile String avatarShirtColor = "#F07824";
    private volatile boolean apiReady = false;
    private volatile String pendingDeepLinkApiBase = null;
    private volatile boolean serverCheckInFlight = false;
    private long lastServerCheckAtMs = 0L;
    private static final String SUPPORT_CHANNEL = "robad_support_updates";
    private static final String FRIEND_CHANNEL = "robad_friend_activity";
    private static final long FRIEND_PRESENCE_INTERVAL_MS = 15_000L;
    private static final long PRE_JOIN_DELAY_MS = 4_000L;
    private static final long STARTUP_SPLASH_DURATION_MS = 1_250L;
    private Dialog preJoinDialog;
    private boolean preJoinPending = false;
    private String preJoinGameId = null;
    private final Map<String, String> lastFriendGameByUsername = new HashMap<>();
    private boolean friendPresencePrimed = false;
    private int friendPresenceConsecutiveFailures = 0;
    private volatile boolean friendPresencePollInFlight = false;
    private volatile boolean apiSyncInFlight = false;
    private volatile long apiSyncGeneration = 0L;
    private boolean authScreenVisible = true;
    private boolean outageScreenVisible = false;
    private boolean offlineMode = false;
    private int connectionGeneration = 0;
    private int graphicsQuality = 0;
    private Bitmap officialAvatarBitmap;
    private Bitmap buttonTextureBitmap;
    private ImageView profileAvatarPreview;
    private final Runnable supportNotificationPoll = new Runnable() {
        @Override public void run() {
            if (isFinishing() || !apiReady || loggedInUser == null || !"aemarcos".equalsIgnoreCase(loggedInUser)) return;
            checkSupportInbox();
            handler.postDelayed(this, 60000L);
        }
    };

    private final Runnable friendPresencePoll = new Runnable() {
        @Override public void run() {
            if (isFinishing() || !apiReady || apiToken == null || apiBase == null) return;
            if (!friendPresencePollInFlight) {
                friendPresencePollInFlight = true;
                final String base = apiBase;
                final String token = apiToken;
                io.execute(() -> {
                    try {
                        JSONObject result = RobadApiClient.request(base, "/api/friends", "GET", null, token);
                        JSONArray friends = result.optJSONArray("friends");
                        runOnUiThread(() -> {
                            if (isFinishing() || !apiReady) return;
                            friendPresenceConsecutiveFailures = 0;
                            updateFriendPresence(friends);
                            if (outageScreenVisible && connected && socketAuthenticated && loggedInUser != null) {
                                showHomeScreen();
                            }
                        });
                    } catch (Exception error) {
                        Log.w("RobadFriends", "No se pudo consultar la actividad de amigos", error);
                        runOnUiThread(() -> {
                            if (isFinishing()) return;
                            friendPresenceConsecutiveFailures++;
                            if (friendPresenceConsecutiveFailures >= 2 && !outageScreenVisible) {
                                showFatalOutageScreen();
                            }
                        });
                    } finally {
                        friendPresencePollInFlight = false;
                    }
                });
            }
            handler.postDelayed(this, FRIEND_PRESENCE_INTERVAL_MS);
        }
    };

    private final Runnable apiSyncRetry = new Runnable() {
        @Override public void run() {
            if (isFinishing() || apiReady || apiSyncInFlight || !connected) return;
            String user = loggedInUser != null ? loggedInUser : rememberedUsername;
            String password = activePassword != null ? activePassword : rememberedPassword;
            if (user == null || password == null) return;
            syncRobadApiSession(user, password, false);
        }
    };

    private final Runnable finishPreJoinDelay = new Runnable() {
        @Override public void run() {
            if (!preJoinPending || isFinishing()) return;
            String requestedGameId = preJoinGameId;
            boolean requestedAiMode = preJoinAiPlayerMode;
            preJoinPending = false;
            preJoinGameId = null;
            preJoinAiPlayerMode = false;
            dismissPreJoinDialog();

            int targetIndex = -1;
            for (int i = 0; i < games.size(); i++) {
                if (requestedGameId != null && requestedGameId.equals(games.get(i)[0])) {
                    targetIndex = i;
                    break;
                }
            }
            if (targetIndex < 0) {
                setStatus("El juego seleccionado ya no está disponible.", true);
                return;
            }
            selectedGameIndex = targetIndex;
            updateAuthControls();
            launchSelectedGameNow(requestedAiMode);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        lanDiscovery = new LanDiscoveryManager(this);
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        serverHost = "127.0.0.1";
        serverPort = DEFAULT_PORT;
        apiBase = prefs.getString("api_base", null);
        graphicsQuality = Math.max(0, Math.min(2, prefs.getInt("graphics_quality", 1)));
        acceptGameDeepLink(getIntent());
        hasRememberedSession = SessionStore.hasStoredSession(this);
        SessionStore.Credentials remembered = SessionStore.load(this);
        if (remembered != null) {
            rememberedUsername = remembered.username;
            rememberedPassword = remembered.password;
            rememberedApiToken = remembered.apiToken;
        }

        // Show the supplied full Robad wordmark on a clean white screen first.
        // The account/home screen is selected only after this brief startup phase.
        setContentView(buildStartupSplashUi());
        createSupportNotificationChannel();
        handler.postDelayed(() -> {
            if (isFinishing() || isDestroyed()) return;

            // A saved session is restored automatically; users without one see sign-in.
            setContentView(remembered != null ? buildSessionRestoreUi() : buildAuthUi());
            if (rememberedUsername != null && userField != null) {
                userField.setText(rememberedUsername);
            }
            updateAuthControls();
            if (remembered == null && hasRememberedSession) {
                setStatus("Robad encontró un acceso guardado, pero Android no pudo desbloquearlo. Tus datos no se borraron; inicia sesión para volver a guardarlo.", true);
            }

            requestSupportNotificationPermission();
            connectToServer(false);
            handler.post(pollRunnable);
        }, STARTUP_SPLASH_DURATION_MS);
    }

    /** White, full-screen Robad splash using the exact supplied wordmark artwork. */
    private View buildStartupSplashUi() {
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.WHITE);

        ImageView logo = new ImageView(this);
        logo.setContentDescription("Logotipo completo de Robad");
        Bitmap splashBitmap = null;
        try (InputStream encodedLogo = new Base64InputStream(
                getAssets().open("robad_splash_logo.png.b64"), Base64.DEFAULT)) {
            splashBitmap = BitmapFactory.decodeStream(encodedLogo);
        } catch (Exception error) {
            Log.e("RobadSplash", "No se pudo cargar el logotipo de inicio", error);
        }
        if (splashBitmap != null) {
            logo.setImageBitmap(splashBitmap);
        } else {
            logo.setImageResource(R.drawable.robad_logo);
        }
        logo.setScaleType(ImageView.ScaleType.FIT_CENTER);

        int availableWidth = getResources().getDisplayMetrics().widthPixels - dp(32);
        int logoWidth = Math.min(dp(336), Math.max(dp(180), availableWidth));
        LinearLayout splashContent = new LinearLayout(this);
        splashContent.setOrientation(LinearLayout.VERTICAL);
        splashContent.setGravity(Gravity.CENTER);
        splashContent.addView(logo, new LinearLayout.LayoutParams(logoWidth, dp(100)));
        ProgressBar progress = new ProgressBar(this);
        progress.setIndeterminate(true);
        LinearLayout.LayoutParams progressParams = new LinearLayout.LayoutParams(dp(34), dp(34));
        progressParams.topMargin = dp(22);
        splashContent.addView(progress, progressParams);
        TextView loading = label("Cargando Robad...", 13, Color.rgb(95, 95, 95), false);
        loading.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams loadingParams = new LinearLayout.LayoutParams(-1, -2);
        loadingParams.topMargin = dp(9);
        splashContent.addView(loading, loadingParams);
        root.addView(splashContent, new FrameLayout.LayoutParams(-1, -2, Gravity.CENTER));
        return root;
    }

    /** Full-screen account gate. Account creation is no longer buried in the home page. */
    private View buildAuthUi() {
        ScrollView page = new ScrollView(this);
        page.setFillViewport(true);
        page.setBackgroundColor(Color.rgb(14, 16, 23));

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER_HORIZONTAL);
        root.setPadding(dp(24), dp(30), dp(24), dp(28));
        page.addView(root, new ScrollView.LayoutParams(-1, -1));

        ImageView logo = image(R.drawable.robad_logo, 92, 92, "Robad");
        LinearLayout.LayoutParams logoParams = new LinearLayout.LayoutParams(dp(92), dp(92));
        logoParams.topMargin = dp(18);
        root.addView(logo, logoParams);

        TextView title = label("Bienvenido a Robad", 28, Color.WHITE, true);
        title.setGravity(Gravity.CENTER);
        title.setPadding(0, dp(14), 0, dp(5));
        root.addView(title);

        TextView subtitle = label("Inicia sesión o crea tu cuenta para jugar.", 14,
                Color.rgb(181, 190, 207), false);
        subtitle.setGravity(Gravity.CENTER);
        root.addView(subtitle);

        LinearLayout accountCard = card();
        accountCard.setPadding(dp(17), dp(18), dp(17), dp(18));
        accountCard.addView(sectionTitle("TU CUENTA ROBAD"));

        userField = editField("Nombre de usuario", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            userField.setAutofillHints(View.AUTOFILL_HINT_USERNAME);
            userField.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_YES);
        }
        accountCard.addView(userField, new LinearLayout.LayoutParams(-1, dp(52)));

        passField = editField("Contraseña", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            passField.setAutofillHints(View.AUTOFILL_HINT_PASSWORD);
            passField.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_YES);
        }
        LinearLayout.LayoutParams passwordParams = new LinearLayout.LayoutParams(-1, dp(52));
        passwordParams.topMargin = dp(9);
        accountCard.addView(passField, passwordParams);

        ageField = editField("Edad en años (solo al crear cuenta)", InputType.TYPE_CLASS_NUMBER);
        LinearLayout.LayoutParams ageParams = new LinearLayout.LayoutParams(-1, dp(52));
        ageParams.topMargin = dp(9);
        accountCard.addView(ageField, ageParams);
        TextView childSafetyNotice = label("Seguridad infantil: Robad guarda solo el grupo de edad. No se admiten cuentas menores de 13 años hasta disponer de consentimiento parental verificable.", 11, Color.rgb(181, 190, 207), false);
        childSafetyNotice.setPadding(dp(2), dp(8), dp(2), 0);
        accountCard.addView(childSafetyNotice);

        LinearLayout actions = new LinearLayout(this);
        actions.setGravity(Gravity.CENTER);
        actions.setOrientation(LinearLayout.HORIZONTAL);
        registerButton = actionButton("Crear cuenta", Color.rgb(30, 145, 87));
        registerButton.setOnClickListener(v -> submitAuth(true));
        loginButton = actionButton("Iniciar sesión", Color.rgb(37, 105, 190));
        loginButton.setOnClickListener(v -> submitAuth(false));
        LinearLayout.LayoutParams left = new LinearLayout.LayoutParams(0, dp(50), 1);
        actions.addView(registerButton, left);
        LinearLayout.LayoutParams right = new LinearLayout.LayoutParams(0, dp(50), 1);
        right.leftMargin = dp(8);
        actions.addView(loginButton, right);
        LinearLayout.LayoutParams actionsParams = new LinearLayout.LayoutParams(-1, -2);
        actionsParams.topMargin = dp(13);
        accountCard.addView(actions, actionsParams);
        root.addView(accountCard);

        statusText = label("Conectando con los servidores de Robad…", 13,
                Color.rgb(188, 211, 238), false);
        statusText.setGravity(Gravity.CENTER);
        statusText.setPadding(dp(4), dp(15), dp(4), dp(12));
        root.addView(statusText);

        connectButton = actionButton("Reintentar conexión", Color.rgb(36, 117, 207));
        connectButton.setOnClickListener(v -> connectToServer(true));
        root.addView(connectButton, new LinearLayout.LayoutParams(-1, dp(50)));

        Button publicServerButton = actionButton("Introducir enlace público", Color.rgb(230, 126, 34));
        publicServerButton.setOnClickListener(v -> showPublicServerDialog());
        LinearLayout.LayoutParams publicServerParams = new LinearLayout.LayoutParams(-1, dp(48));
        publicServerParams.topMargin = dp(8);
        root.addView(publicServerButton, publicServerParams);

        Button offlineButton = actionButton("Probar juegos oficiales sin conexión", Color.rgb(27, 145, 104));
        offlineButton.setOnClickListener(v -> enterOfflineMode());
        LinearLayout.LayoutParams offlineParams = new LinearLayout.LayoutParams(-1, dp(50));
        offlineParams.topMargin = dp(10);
        root.addView(offlineButton, offlineParams);

        // Hidden legacy fields are retained for backwards compatibility; the host is fixed to Robad.
        LinearLayout hiddenConnectionFields = new LinearLayout(this);
        hiddenConnectionFields.setVisibility(View.GONE);
        hostField = editField("IP o host del servidor", InputType.TYPE_CLASS_TEXT);
        hostField.setText(serverHost);
        portField = editField("Puerto", InputType.TYPE_CLASS_NUMBER);
        portField.setText(String.valueOf(serverPort));
        hiddenConnectionFields.addView(hostField);
        hiddenConnectionFields.addView(portField);
        root.addView(hiddenConnectionFields);

        return page;
    }

    /** Temporary screen shown while a previously saved account is being restored. */
    private View buildSessionRestoreUi() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setPadding(dp(28), dp(28), dp(28), dp(28));
        root.setBackgroundColor(Color.rgb(14, 16, 23));

        ImageView logo = image(R.drawable.robad_logo, 92, 92, "Robad");
        root.addView(logo, new LinearLayout.LayoutParams(dp(92), dp(92)));

        TextView title = label("Restaurando tu sesión", 25, Color.WHITE, true);
        title.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(-1, -2);
        titleParams.topMargin = dp(18);
        root.addView(title, titleParams);

        TextView subtitle = label("Estamos recuperando tu cuenta guardada. No necesitas crear otra cuenta.", 14,
                Color.rgb(181, 190, 207), false);
        subtitle.setGravity(Gravity.CENTER);
        subtitle.setPadding(0, dp(8), 0, dp(14));
        root.addView(subtitle, new LinearLayout.LayoutParams(-1, -2));

        ProgressBar progress = new ProgressBar(this);
        progress.setIndeterminate(true);
        root.addView(progress, new LinearLayout.LayoutParams(dp(42), dp(42)));

        statusText = label("Conectando con Robad…", 13, Color.rgb(188, 211, 238), false);
        statusText.setGravity(Gravity.CENTER);
        statusText.setPadding(dp(4), dp(15), dp(4), dp(12));
        root.addView(statusText, new LinearLayout.LayoutParams(-1, -2));

        connectButton = actionButton("Reintentar conexión", Color.rgb(36, 117, 207));
        connectButton.setOnClickListener(v -> connectToServer(true));
        LinearLayout.LayoutParams retryParams = new LinearLayout.LayoutParams(-1, dp(50));
        retryParams.topMargin = dp(8);
        root.addView(connectButton, retryParams);

        Button publicServerButton = actionButton("Introducir enlace público", Color.rgb(230, 126, 34));
        publicServerButton.setOnClickListener(v -> showPublicServerDialog());
        LinearLayout.LayoutParams publicServerParams = new LinearLayout.LayoutParams(-1, dp(48));
        publicServerParams.topMargin = dp(8);
        root.addView(publicServerButton, publicServerParams);

        Button otherAccount = actionButton("Usar otra cuenta", Color.rgb(68, 72, 88));
        otherAccount.setOnClickListener(v -> signOutAndShowAuth());
        LinearLayout.LayoutParams otherParams = new LinearLayout.LayoutParams(-1, dp(48));
        otherParams.topMargin = dp(9);
        root.addView(otherAccount, otherParams);
        return root;
    }

    private void showAuthScreen() {
        authScreenVisible = true;
        outageScreenVisible = false;
        setContentView(buildAuthUi());
        if (rememberedUsername != null && userField != null) userField.setText(rememberedUsername);
        updateAuthControls();
    }

    private void showHomeScreen() {
        authScreenVisible = false;
        outageScreenVisible = false;
        homeGamesLoading = !offlineMode && loggedInUser != null;
        handler.removeCallbacks(homeGamesLoadingTimeout);
        setContentView(buildUi());
        setHomeGamesLoading(homeGamesLoading);
        if (homeGamesLoading) handler.postDelayed(homeGamesLoadingTimeout, 18_000L);
        updateAuthControls();
        renderHomeFriends(lastHomeFriends);
    }

    /** Load the home catalog here; the 3D renderer is reserved for a selected game. */
    private void setHomeGamesLoading(boolean loading) {
        homeGamesLoading = loading;
        if (homeGamesProgress != null) homeGamesProgress.setVisibility(loading ? View.VISIBLE : View.GONE);
        if (homeGamesLoadingText != null) homeGamesLoadingText.setVisibility(loading ? View.VISIBLE : View.GONE);
        if (gamesEmptyText != null) gamesEmptyText.setVisibility(loading ? View.GONE : View.VISIBLE);
    }

    /** Branded recovery view for an unavailable native or REST server. */
    private void showFatalOutageScreen() {
        outageScreenVisible = true;
        authScreenVisible = false;

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setPadding(dp(26), dp(28), dp(26), dp(28));
        root.setBackgroundColor(Color.WHITE);

        ImageView cloud = new ImageView(this);
        cloud.setContentDescription("Nube triste de Robad");
        try {
            byte[] bytes = Base64.decode(getString(R.string.robad_sad_cloud_base64), Base64.DEFAULT);
            Bitmap bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
            if (bitmap != null) cloud.setImageBitmap(bitmap);
        } catch (Exception error) {
            Log.e("RobadOutage", "No se pudo cargar la ilustración de recuperación", error);
        }
        cloud.setScaleType(ImageView.ScaleType.FIT_CENTER);
        root.addView(cloud, new LinearLayout.LayoutParams(dp(190), dp(190)));

        TextView heading = label("Robad no está disponible", 23, Color.rgb(35, 42, 58), true);
        heading.setGravity(Gravity.CENTER);
        heading.setPadding(0, dp(20), 0, dp(10));
        root.addView(heading);

        TextView message = label(
                "Tenemos problemas fatales. Por favor, vuelve pronto. Estamos arreglando todo lo posible.",
                15, Color.rgb(62, 69, 83), false);
        message.setGravity(Gravity.CENTER);
        message.setLineSpacing(dp(3), 1f);
        root.addView(message);

        boolean savedAccount = hasRememberedSession || rememberedUsername != null
                || (loggedInUser != null && activePassword != null);
        if (savedAccount) {
            TextView savedMessage = label(
                    "Hubo un error al intentar conectarse a nuestros servidores. Tu cuenta guardada sigue segura.",
                    14, Color.rgb(100, 105, 119), false);
            savedMessage.setGravity(Gravity.CENTER);
            savedMessage.setPadding(0, dp(14), 0, dp(4));
            root.addView(savedMessage);
        }

        connectButton = actionButton("Reintentar conexión", Color.rgb(43, 111, 190));
        connectButton.setOnClickListener(v -> connectToServer(true));
        LinearLayout.LayoutParams retryParams = new LinearLayout.LayoutParams(-1, dp(52));
        retryParams.topMargin = dp(24);
        root.addView(connectButton, retryParams);

        Button login = actionButton("Volver al inicio de sesión", Color.rgb(74, 79, 94));
        login.setOnClickListener(v -> showAuthScreen());
        LinearLayout.LayoutParams loginParams = new LinearLayout.LayoutParams(-1, dp(48));
        loginParams.topMargin = dp(9);
        root.addView(login, loginParams);

        Button offline = actionButton("Probar juegos oficiales sin Internet", Color.rgb(27, 145, 104));
        offline.setOnClickListener(v -> enterOfflineMode());
        LinearLayout.LayoutParams offlineParams = new LinearLayout.LayoutParams(-1, dp(50));
        offlineParams.topMargin = dp(10);
        root.addView(offline, offlineParams);

        setContentView(root);
    }

    private void signOutAndShowAuth() {
        SessionStore.clear(this);
        hasRememberedSession = false;
        rememberedUsername = null;
        rememberedPassword = null;
        rememberedApiToken = null;
        loggedInUser = null;
        pendingPassword = null;
        activePassword = null;
        socketAuthenticated = false;
        apiSyncGeneration++;
        apiSyncInFlight = false;
        handler.removeCallbacks(apiSyncRetry);
        handler.removeCallbacks(friendPresencePoll);
        friendPresencePollInFlight = false;
        friendPresenceConsecutiveFailures = 0;
        apiReady = false;
        apiToken = null;
        apiBase = null;
        lastFriendGameByUsername.clear();
        friendPresencePrimed = false;
        connected = false;
        io.execute(net::nativeDisconnect);
        showAuthScreen();
        connectToServer(false);
    }

    private void updateFriendPresence(JSONArray friends) {
        renderHomeFriends(friends);
        if (friends == null) return;
        Set<String> seen = new HashSet<>();
        if (!friendPresencePrimed) {
            for (int i = 0; i < friends.length(); i++) {
                JSONObject friend = friends.optJSONObject(i);
                if (friend == null) continue;
                String key = friend.optString("username", "").trim().toLowerCase(java.util.Locale.ROOT);
                if (key.isEmpty()) continue;
                seen.add(key);
                lastFriendGameByUsername.put(key, friend.optString("playingGameId", ""));
            }
            friendPresencePrimed = true;
            return;
        }

        for (int i = 0; i < friends.length(); i++) {
            JSONObject friend = friends.optJSONObject(i);
            if (friend == null) continue;
            String username = friend.optString("username", "").trim();
            String key = username.toLowerCase(java.util.Locale.ROOT);
            if (key.isEmpty()) continue;
            seen.add(key);
            String gameId = friend.optString("playingGameId", "");
            String previousGameId = lastFriendGameByUsername.get(key);
            if (previousGameId != null && !gameId.isEmpty() && !gameId.equals(previousGameId)) {
                showFriendJoinedNotification(username, gameId,
                        friend.optString("playingGameTitle", "una partida"),
                        friend.optString("playingServerUrl", ""));
            }
            lastFriendGameByUsername.put(key, gameId);
        }
        lastFriendGameByUsername.keySet().retainAll(seen);
    }

    private void showFriendJoinedNotification(String username, String gameId, String gameTitle, String serverUrl) {
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;

        String joinApiBase = apiBase == null ? "" : apiBase;
        try {
            Uri serverUri = Uri.parse(serverUrl);
            if ("https".equalsIgnoreCase(serverUri.getScheme())
                    && serverUri.getHost() != null && !serverUri.getHost().trim().isEmpty()) {
                Uri.Builder origin = new Uri.Builder()
                        .scheme("https")
                        .authority(serverUri.getAuthority());
                joinApiBase = origin.build().toString();
            }
        } catch (Exception ignored) { }

        Uri deepLink = new Uri.Builder()
                .scheme("robad")
                .authority("game")
                .appendPath(gameId)
                .appendQueryParameter("api_base", joinApiBase)
                .build();
        Intent intent = new Intent(Intent.ACTION_VIEW, deepLink, this, MainActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        int requestCode = 5200 + (username.toLowerCase(java.util.Locale.ROOT).hashCode() & 0x3fff);
        PendingIntent pending = PendingIntent.getActivity(this, requestCode, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, FRIEND_CHANNEL) : new Notification.Builder(this);
        Notification notification = builder.setSmallIcon(R.drawable.ic_launcher)
                .setContentTitle("Tu amigo se unió a un juego")
                .setContentText(username + " está jugando " + gameTitle + ". Toca para unirte.")
                .setStyle(new Notification.BigTextStyle().bigText(
                        username + " está jugando " + gameTitle + ". Toca la notificación para entrar automáticamente."))
                .setContentIntent(pending)
                .setAutoCancel(true)
                .build();
        manager.notify(requestCode, notification);
    }

    private View buildUi() {
        FrameLayout page = new FrameLayout(this);
        page.setBackgroundColor(Color.rgb(238, 239, 242));
        scrollView = new ScrollView(this);
        scrollView.setFillViewport(true);
        scrollView.setBackgroundColor(Color.rgb(238, 239, 242));
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(0, 0, 0, dp(82));
        scrollView.addView(root, new ScrollView.LayoutParams(-1, -2));

        LinearLayout header = new LinearLayout(this);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(dp(13), dp(9), dp(10), dp(9));
        header.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{Color.rgb(36, 151, 210), Color.rgb(13, 101, 167)}));
        ImageView logo = image(R.drawable.robad_logo, 42, 42, "Robad");
        logo.setOnClickListener(v -> showOfficialRobadProfile());
        header.addView(logo);
        LinearLayout headerTitle = new LinearLayout(this);
        headerTitle.setOrientation(LinearLayout.VERTICAL);
        headerTitle.setPadding(dp(10), 0, 0, 0);
        headerTitle.addView(label("Home", 23, Color.WHITE, true));
        headerTitle.addView(label(loggedInUser == null ? "Robad" : "@" + loggedInUser,
                11, Color.rgb(220, 239, 252), false));
        header.addView(headerTitle, new LinearLayout.LayoutParams(0, -2, 1f));
        coinsButton = actionButton("R$", Color.rgb(20, 91, 151));
        coinsButton.setOnClickListener(v -> openCoinStore());
        header.addView(coinsButton, new LinearLayout.LayoutParams(dp(46), dp(42)));
        connectButton = actionButton("↻", Color.rgb(20, 91, 151));
        connectButton.setTextSize(20);
        connectButton.setOnClickListener(v -> connectToServer(true));
        LinearLayout.LayoutParams cp = new LinearLayout.LayoutParams(dp(42), dp(42));
        cp.leftMargin = dp(4);
        header.addView(connectButton, cp);
        Button more = actionButton("•••", Color.rgb(20, 91, 151));
        more.setOnClickListener(v -> showHomeMoreMenu());
        LinearLayout.LayoutParams mp = new LinearLayout.LayoutParams(dp(46), dp(42));
        mp.leftMargin = dp(4);
        header.addView(more, mp);
        root.addView(header);

        LinearLayout info = new LinearLayout(this);
        info.setGravity(Gravity.CENTER_VERTICAL);
        info.setPadding(dp(15), dp(7), dp(15), dp(7));
        info.setBackgroundColor(Color.rgb(228, 230, 234));
        statusText = label(offlineMode ? "Modo sin conexión"
                : apiReady ? "Conectado a Robad" : "Conectando con Robad...",
                11, Color.rgb(88, 96, 108), false);
        info.addView(statusText, new LinearLayout.LayoutParams(0, -2, 1f));
        walletBalanceText = label("Robad Coins", 12, Color.rgb(124, 88, 19), true);
        info.addView(walletBalanceText);
        root.addView(info);

        LinearLayout account = new LinearLayout(this);
        account.setGravity(Gravity.CENTER_VERTICAL);
        account.setPadding(dp(15), dp(14), dp(15), dp(12));
        account.setBackgroundColor(Color.WHITE);
        profileAvatarPreview = image(R.drawable.classic_avatar, 52, 52, "Tu avatar de Robad");
        profileAvatarPreview.setScaleType(ImageView.ScaleType.CENTER_CROP);
        GradientDrawable ownBg = new GradientDrawable();
        ownBg.setShape(GradientDrawable.OVAL);
        ownBg.setColor(Color.rgb(65, 110, 156));
        profileAvatarPreview.setBackground(ownBg);
        profileAvatarPreview.setClipToOutline(true);
        account.addView(profileAvatarPreview);
        LinearLayout who = new LinearLayout(this);
        who.setOrientation(LinearLayout.VERTICAL);
        who.setPadding(dp(12), 0, 0, 0);
        who.addView(label(loggedInUser == null ? "Invitado" : loggedInUser,
                19, Color.rgb(36, 39, 45), true));
        accountText = label(offlineMode ? "Modo offline"
                : loggedInUser == null ? "Inicia sesión para ver a tus amigos"
                : "Tu cuenta de Robad", 12, Color.rgb(115, 119, 126), false);
        who.addView(accountText);
        account.addView(who, new LinearLayout.LayoutParams(0, -2, 1f));
        TextView profile = label("Perfil  ›", 13, Color.rgb(0, 126, 200), true);
        profile.setOnClickListener(v -> showProfile());
        account.addView(profile);
        root.addView(account);

        LinearLayout friends = homeSection();
        LinearLayout friendsHeader = new LinearLayout(this);
        friendsHeader.setGravity(Gravity.CENTER_VERTICAL);
        homeFriendsHeading = label("Friends (0)", 20, Color.rgb(57, 60, 66), false);
        friendsHeader.addView(homeFriendsHeading, new LinearLayout.LayoutParams(0, -2, 1f));
        friendsButton = actionButton("Ver todos", Color.rgb(18, 151, 214));
        friendsButton.setTextSize(12);
        friendsButton.setOnClickListener(v -> openFriends());
        friendsHeader.addView(friendsButton, new LinearLayout.LayoutParams(dp(92), dp(38)));
        friends.addView(friendsHeader);
        HorizontalScrollView fs = new HorizontalScrollView(this);
        fs.setHorizontalScrollBarEnabled(false);
        homeFriendsContainer = new LinearLayout(this);
        homeFriendsContainer.setGravity(Gravity.CENTER_VERTICAL);
        fs.addView(homeFriendsContainer, new HorizontalScrollView.LayoutParams(-2, -2));
        LinearLayout.LayoutParams fsp = new LinearLayout.LayoutParams(-1, dp(120));
        fsp.topMargin = dp(7);
        friends.addView(fs, fsp);
        root.addView(friends);

        LinearLayout playing = homeSection();
        LinearLayout playingHeader = new LinearLayout(this);
        playingHeader.setGravity(Gravity.CENTER_VERTICAL);
        homePlayingHeading = label("Jugando ahora (0)", 19, Color.rgb(57, 60, 66), false);
        playingHeader.addView(homePlayingHeading, new LinearLayout.LayoutParams(0, -2, 1f));
        TextView refresh = label("Actualizar", 12, Color.rgb(0, 126, 200), true);
        refresh.setOnClickListener(v -> {
            if (apiReady && !friendPresencePollInFlight) {
                handler.removeCallbacks(friendPresencePoll);
                handler.post(friendPresencePoll);
            }
        });
        playingHeader.addView(refresh);
        playing.addView(playingHeader);
        HorizontalScrollView ps = new HorizontalScrollView(this);
        ps.setHorizontalScrollBarEnabled(false);
        homePlayingContainer = new LinearLayout(this);
        homePlayingContainer.setGravity(Gravity.CENTER_VERTICAL);
        ps.addView(homePlayingContainer, new HorizontalScrollView.LayoutParams(-2, -2));
        LinearLayout.LayoutParams psp = new LinearLayout.LayoutParams(-1, dp(122));
        psp.topMargin = dp(7);
        playing.addView(ps, psp);
        root.addView(playing);

        LinearLayout gameSection = homeSection();
        LinearLayout gameHeader = new LinearLayout(this);
        gameHeader.setGravity(Gravity.CENTER_VERTICAL);
        gameHeader.addView(label("Continue Playing", 20, Color.rgb(57, 60, 66), false),
                new LinearLayout.LayoutParams(0, -2, 1f));
        TextView search = label("⌕", 25, Color.rgb(0, 126, 200), false);
        search.setGravity(Gravity.CENTER);
        search.setOnClickListener(v -> showGameSearchDialog());
        gameHeader.addView(search, new LinearLayout.LayoutParams(dp(40), dp(38)));
        TextView all = label("Ver todos", 12, Color.rgb(0, 126, 200), true);
        all.setGravity(Gravity.CENTER);
        all.setOnClickListener(v -> showGames());
        gameHeader.addView(all, new LinearLayout.LayoutParams(dp(70), dp(38)));
        gameSection.addView(gameHeader);

        LinearLayout loading = new LinearLayout(this);
        loading.setGravity(Gravity.CENTER_VERTICAL);
        homeGamesProgress = new ProgressBar(this);
        homeGamesProgress.setIndeterminate(true);
        homeGamesProgress.setVisibility(homeGamesLoading ? View.VISIBLE : View.GONE);
        LinearLayout.LayoutParams hpp = new LinearLayout.LayoutParams(dp(20), dp(20));
        hpp.rightMargin = dp(8);
        loading.addView(homeGamesProgress, hpp);
        homeGamesLoadingText = label("Cargando juegos de Robad...", 12, Color.GRAY, false);
        homeGamesLoadingText.setVisibility(homeGamesLoading ? View.VISIBLE : View.GONE);
        loading.addView(homeGamesLoadingText);
        gameSection.addView(loading);
        gamesEmptyText = label(offlineMode ? "Juegos oficiales disponibles sin conexión."
                : "Inicia sesión para cargar las experiencias.", 13, Color.GRAY, false);
        gamesEmptyText.setPadding(0, dp(6), 0, dp(8));
        gamesEmptyText.setVisibility(homeGamesLoading ? View.GONE : View.VISIBLE);
        gameSection.addView(gamesEmptyText);
        HorizontalScrollView gs = new HorizontalScrollView(this);
        gs.setHorizontalScrollBarEnabled(false);
        gamesContainer = new LinearLayout(this);
        gamesContainer.setOrientation(LinearLayout.HORIZONTAL);
        gs.addView(gamesContainer, new HorizontalScrollView.LayoutParams(-2, -2));
        gameSection.addView(gs, new LinearLayout.LayoutParams(-1, dp(230)));
        LinearLayout gameActions = new LinearLayout(this);
        gameActions.setGravity(Gravity.CENTER_VERTICAL);
        playButton = actionButton("Abrir juego", Color.rgb(26, 145, 89));
        playButton.setEnabled(false);
        playButton.setOnClickListener(v -> openGameDetails(selectedGameIndex));
        gameActions.addView(playButton, new LinearLayout.LayoutParams(0, dp(43), 1f));
        inviteButton = actionButton("Invitar", Color.rgb(44, 122, 174));
        inviteButton.setTextSize(12);
        inviteButton.setContentDescription("Invitar amigos a esta partida");
        inviteButton.setOnClickListener(v -> shareSelectedGameInvite());
        LinearLayout.LayoutParams ip = new LinearLayout.LayoutParams(0, dp(43), 1f);
        ip.leftMargin = dp(7);
        gameActions.addView(inviteButton, ip);
        gameSection.addView(gameActions);
        root.addView(gameSection);

        LinearLayout reward = homeSection();
        reward.setOrientation(LinearLayout.HORIZONTAL);
        reward.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout rewardLabels = new LinearLayout(this);
        rewardLabels.setOrientation(LinearLayout.VERTICAL);
        rewardLabels.addView(label("🔥 Recompensa diaria", 15, Color.rgb(57, 60, 66), true));
        dailyRewardText = label("Consulta tu racha de Robad.", 11, Color.GRAY, false);
        rewardLabels.addView(dailyRewardText);
        reward.addView(rewardLabels, new LinearLayout.LayoutParams(0, -2, 1f));
        dailyRewardButton = actionButton("Reclamar", Color.rgb(212, 139, 30));
        dailyRewardButton.setTextSize(12);
        dailyRewardButton.setOnClickListener(v -> requestDailyReward(dailyRewardLoaded && dailyRewardClaimAvailable));
        reward.addView(dailyRewardButton, new LinearLayout.LayoutParams(dp(106), dp(42)));
        root.addView(reward);

        LinearLayout tools = homeSection();
        tools.setOrientation(LinearLayout.HORIZONTAL);
        tools.setGravity(Gravity.CENTER_VERTICAL);
        Button studio = actionButton("＋ Crear", Color.rgb(36, 133, 190));
        studio.setOnClickListener(v -> openHomeStudio());
        tools.addView(studio, new LinearLayout.LayoutParams(0, dp(45), 1f));
        Button friendsAction = actionButton("Amigos", Color.rgb(22, 143, 190));
        friendsAction.setOnClickListener(v -> openFriends());
        LinearLayout.LayoutParams fap = new LinearLayout.LayoutParams(0, dp(45), 1f);
        fap.leftMargin = dp(7);
        tools.addView(friendsAction, fap);
        Button support = actionButton("Soporte", Color.rgb(94, 82, 145));
        support.setOnClickListener(v -> openSupport());
        LinearLayout.LayoutParams sap = new LinearLayout.LayoutParams(0, dp(45), 1f);
        sap.leftMargin = dp(7);
        tools.addView(support, sap);
        root.addView(tools);

        page.addView(scrollView, new FrameLayout.LayoutParams(-1, -1));
        page.addView(buildOfficialProfileBar(),
                new FrameLayout.LayoutParams(-1, dp(68), Gravity.BOTTOM));
        renderHomeFriends(lastHomeFriends);
        updateAuthControls();
        return page;
    }

    private LinearLayout homeSection() {
        LinearLayout section = new LinearLayout(this);
        section.setOrientation(LinearLayout.VERTICAL);
        section.setPadding(dp(15), dp(14), dp(15), dp(13));
        section.setBackgroundColor(Color.WHITE);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, -2);
        p.topMargin = dp(1);
        section.setLayoutParams(p);
        return section;
    }

    private void renderHomeFriends(JSONArray friends) {
        lastHomeFriends = friends == null ? new JSONArray() : friends;
        if (homeFriendsContainer == null || homePlayingContainer == null) return;
        homeFriendsContainer.removeAllViews();
        homePlayingContainer.removeAllViews();
        int total = lastHomeFriends.length();
        int playingCount = 0;
        if (homeFriendsHeading != null) homeFriendsHeading.setText("Friends (" + total + ")");
        for (int i = 0; i < total; i++) {
            JSONObject friend = lastHomeFriends.optJSONObject(i);
            if (friend == null) continue;
            homeFriendsContainer.addView(homeFriendTile(friend, false));
            if (friend.optBoolean("online", false)
                    && !friend.optString("playingGameId", "").trim().isEmpty()) {
                playingCount++;
                homePlayingContainer.addView(homeFriendTile(friend, true));
            }
        }
        if (total == 0) {
            TextView empty = label(!apiReady || offlineMode
                    ? "Inicia sesión para mostrar aquí a tus amigos reales."
                    : "Todavía no tienes amigos. Aquí aparecerán cuando los agregues.",
                    12, Color.rgb(116, 120, 128), false);
            empty.setPadding(dp(5), dp(18), dp(16), dp(18));
            homeFriendsContainer.addView(empty);
        }
        if (homePlayingHeading != null) homePlayingHeading.setText("Jugando ahora (" + playingCount + ")");
        if (playingCount == 0) {
            TextView none = label("Tus amigos no están dentro de una partida ahora mismo.",
                    12, Color.rgb(116, 120, 128), false);
            none.setPadding(dp(5), dp(18), dp(16), dp(18));
            homePlayingContainer.addView(none);
        }
    }

    private View homeFriendTile(JSONObject friend, boolean showGame) {
        String username = friend.optString("username", "Jugador");
        String displayName = friend.optString("displayName", username);
        boolean online = friend.optBoolean("online", false);
        String gameTitle = friend.optString("playingGameTitle", "");
        String avatarColor = friend.optString("avatarColor", "#416e9c");
        JSONObject currentAvatar = friend.optJSONObject("currentAvatar");
        if (currentAvatar != null) avatarColor = currentAvatar.optString("shirtColor", avatarColor);
        int tint;
        try { tint = Color.parseColor(avatarColor); }
        catch (Exception invalidColor) { tint = Color.rgb(65, 110, 156); }

        LinearLayout tile = new LinearLayout(this);
        tile.setOrientation(LinearLayout.VERTICAL);
        tile.setGravity(Gravity.CENTER_HORIZONTAL);
        tile.setPadding(dp(5), dp(3), dp(5), dp(3));
        FrameLayout frame = new FrameLayout(this);
        GradientDrawable circle = new GradientDrawable();
        circle.setShape(GradientDrawable.OVAL);
        circle.setColor(tint);
        circle.setStroke(dp(1), Color.rgb(215, 219, 224));
        ImageView avatar = new ImageView(this);
        avatar.setImageResource(R.drawable.classic_avatar);
        avatar.setScaleType(ImageView.ScaleType.CENTER_CROP);
        avatar.setBackground(circle);
        avatar.setClipToOutline(true);
        avatar.setContentDescription("Avatar de " + username);
        frame.addView(avatar, new FrameLayout.LayoutParams(dp(66), dp(66)));
        String faceUrl = friend.optString("faceUrl", "");
        if (!faceUrl.trim().isEmpty()) loadServerAvatarFace(avatar, faceUrl);
        if (online) {
            View dot = new View(this);
            GradientDrawable dotBg = new GradientDrawable();
            dotBg.setShape(GradientDrawable.OVAL);
            dotBg.setColor(Color.rgb(36, 190, 125));
            dotBg.setStroke(dp(2), Color.WHITE);
            dot.setBackground(dotBg);
            frame.addView(dot, new FrameLayout.LayoutParams(dp(15), dp(15), Gravity.BOTTOM | Gravity.RIGHT));
        }
        tile.addView(frame, new LinearLayout.LayoutParams(dp(66), dp(66)));
        TextView name = label(displayName, 11, Color.rgb(73, 77, 84), false);
        name.setGravity(Gravity.CENTER);
        name.setMaxLines(1);
        tile.addView(name, new LinearLayout.LayoutParams(dp(78), -2));
        if (showGame) {
            TextView game = label(gameTitle.isEmpty() ? "En partida" : gameTitle,
                    9, Color.rgb(20, 143, 95), false);
            game.setGravity(Gravity.CENTER);
            game.setMaxLines(2);
            tile.addView(game, new LinearLayout.LayoutParams(dp(82), -2));
        }
        tile.setOnClickListener(v -> openFriends());
        return tile;
    }

    private void showGameSearchDialog() {
        EditText query = editField("Nombre del juego", InputType.TYPE_CLASS_TEXT);
        new AlertDialog.Builder(this).setTitle("Buscar juegos de Robad").setView(query)
                .setNegativeButton("Cancelar", null)
                .setPositiveButton("Buscar", (dialog, which) -> {
                    String term = query.getText().toString().trim().toLowerCase(Locale.ROOT);
                    if (term.isEmpty()) { showGames(); return; }
                    List<Integer> matches = new ArrayList<>();
                    List<String> titles = new ArrayList<>();
                    for (int i = 0; i < games.size(); i++) {
                        if (games.get(i)[1].toLowerCase(Locale.ROOT).contains(term)) {
                            matches.add(i);
                            titles.add(games.get(i)[1]);
                        }
                    }
                    if (matches.isEmpty()) {
                        Toast.makeText(this, "No se encontraron juegos con ese nombre.", Toast.LENGTH_SHORT).show();
                        return;
                    }
                    new AlertDialog.Builder(this).setTitle("Resultados")
                            .setItems(titles.toArray(new String[0]), (d, index) -> {
                                if (index >= 0 && index < matches.size()) openGameDetails(matches.get(index));
                            }).setNegativeButton("Cerrar", null).show();
                }).show();
    }

    private void showHomeMoreMenu() {
        String[] options = {"Robad Coins", "Amigos", "Soporte", "Recompensa diaria",
                "Robad Studio", "Avatar 3D", "Catálogo 3D", "Estado de servicios",
                "Tu año en Robad", "Gráficos", "Actualizar conexión",
                "Compartir servidor", "Evento especial", "Cambiar de cuenta", "Modo offline"};
        new AlertDialog.Builder(this).setTitle("Más opciones de Robad").setItems(options, (d, which) -> {
            switch (which) {
                case 0: openCoinStore(); break;
                case 1: openFriends(); break;
                case 2: openSupport(); break;
                case 3: requestDailyReward(false); break;
                case 4: openHomeStudio(); break;
                case 5: openAvatarEditor(); break;
                case 6: openNativeCatalog(); break;
                case 7: openServiceStatus(); break;
                case 8: openYearInReview(); break;
                case 9: showGraphicsSettings(); break;
                case 10: connectToServer(true); break;
                case 11: sharePublicServerLink(); break;
                case 12: openChristmasEvent(); break;
                case 13:
                    if (offlineMode) {
                        offlineMode = false;
                        showAuthScreen();
                        connectToServer(false);
                    } else signOutAndShowAuth();
                    break;
                case 14: enterOfflineMode(); break;
                default: break;
            }
        }).show();
    }

    private void openHomeStudio() {
        Intent intent = new Intent(MainActivity.this, RobadStudioActivity.class);
        intent.putExtra("offline_mode", offlineMode);
        intent.putExtra("api_base", apiBase);
        intent.putExtra("api_token", apiToken);
        intent.putExtra("username", loggedInUser);
        intent.putExtra("can_publish", !offlineMode && apiReady
                && apiBase != null && apiToken != null && !apiToken.isEmpty());
        startActivity(intent);
    }

private View buildOfficialProfileBar() {
        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER);
        bar.setPadding(dp(8), dp(5), dp(8), dp(4));
        bar.setBackgroundColor(Color.rgb(10, 10, 11));
        bar.setElevation(dp(8));
        addHomeNavItem(bar, "⌂", "Home", Color.WHITE,
                () -> { if (scrollView != null) scrollView.smoothScrollTo(0, 0); });
        addHomeNavItem(bar, "▶", "Shorts", Color.rgb(205, 205, 210), () -> openShorts());
        LinearLayout add = new LinearLayout(this);
        add.setGravity(Gravity.CENTER);
        TextView plus = label("＋", 27, Color.rgb(25, 25, 28), true);
        plus.setGravity(Gravity.CENTER);
        GradientDrawable plusBg = new GradientDrawable();
        plusBg.setShape(GradientDrawable.OVAL);
        plusBg.setColor(Color.WHITE);
        add.addView(plus, new LinearLayout.LayoutParams(dp(44), dp(44)));
        add.setOnClickListener(v -> openHomeStudio());
        bar.addView(add, new LinearLayout.LayoutParams(0, -1, 1f));
        addHomeNavItem(bar, "☺", "Perfil", Color.rgb(205, 205, 210), () -> showProfile());
        return bar;
    }

    private void addHomeNavItem(LinearLayout bar, String glyph, String caption, int color, Runnable action) {
        LinearLayout item = new LinearLayout(this);
        item.setOrientation(LinearLayout.VERTICAL);
        item.setGravity(Gravity.CENTER);
        TextView icon = label(glyph, 23, color, true);
        icon.setGravity(Gravity.CENTER);
        TextView text = label(caption, 10, color, true);
        text.setGravity(Gravity.CENTER);
        item.addView(icon);
        item.addView(text);
        item.setOnClickListener(v -> action.run());
        bar.addView(item, new LinearLayout.LayoutParams(0, -1, 1f));
    }

    private Bitmap officialAvatarBitmap() {
        if (officialAvatarBitmap != null && !officialAvatarBitmap.isRecycled()) return officialAvatarBitmap;
        try (java.io.InputStream input = getAssets().open("robad_official_avatar.webp.b64");
             java.io.ByteArrayOutputStream output = new java.io.ByteArrayOutputStream()) {
            byte[] buffer = new byte[4096];
            int count;
            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
            byte[] encoded = Base64.decode(output.toByteArray(), Base64.DEFAULT);
            officialAvatarBitmap = BitmapFactory.decodeByteArray(encoded, 0, encoded.length);
        } catch (Exception error) {
            Log.w("RobadAvatar", "No se pudo cargar el retrato 3D generado de la cuenta oficial.", error);
        }
        return officialAvatarBitmap;
    }

    private Bitmap buttonTextureBitmap() {
        if (buttonTextureBitmap != null && !buttonTextureBitmap.isRecycled()) return buttonTextureBitmap;
        try (java.io.InputStream input = getAssets().open("robad_button_texture.webp.b64");
             java.io.ByteArrayOutputStream output = new java.io.ByteArrayOutputStream()) {
            byte[] buffer = new byte[2048];
            int count;
            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
            byte[] encoded = Base64.decode(output.toByteArray(), Base64.DEFAULT);
            buttonTextureBitmap = BitmapFactory.decodeByteArray(encoded, 0, encoded.length);
        } catch (Exception error) {
            Log.w("RobadTexture", "No se pudo cargar la textura generada de los botones.", error);
        }
        return buttonTextureBitmap;
    }

    private int withAlpha(int color, int alpha) {
        return (color & 0x00FFFFFF) | ((alpha & 0xFF) << 24);
    }

    private ImageView officialAvatarView() {
        ImageView view = new ImageView(this);
        Bitmap bitmap = officialAvatarBitmap();
        if (bitmap != null) view.setImageBitmap(bitmap);
        else view.setImageResource(R.drawable.classic_avatar);
        view.setScaleType(ImageView.ScaleType.CENTER_CROP);
        view.setBackground(rounded(Color.rgb(25, 70, 104), 0xFF74D2FF, 16));
        view.setClipToOutline(true);
        view.setContentDescription("Avatar 3D de Robad con gorra roja");
        return view;
    }

    private void showOfficialRobadProfile() {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER);
        card.setPadding(dp(22), dp(16), dp(22), dp(16));
        ImageView avatar = officialAvatarView();
        card.addView(avatar, new LinearLayout.LayoutParams(dp(132), dp(132)));
        TextView title = label("Robad  ✓", 22, Color.WHITE, true);
        title.setPadding(0, dp(10), 0, dp(3));
        card.addView(title);
        card.addView(label("@robad · Cuenta oficial de la plataforma", 13, Color.rgb(194, 219, 238), false));
        new AlertDialog.Builder(this).setTitle("Perfil oficial").setView(card)
                .setPositiveButton("Cerrar", null).show();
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
        GradientDrawable glossy = new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{blend(color, Color.WHITE, 0.22f), color, blend(color, Color.BLACK, 0.16f)});
        glossy.setCornerRadius(dp(12));
        glossy.setStroke(dp(1), 0x66FFFFFF);
        Bitmap texture = buttonTextureBitmap();
        if (texture != null) {
            BitmapDrawable material = new BitmapDrawable(getResources(), texture);
            material.setGravity(Gravity.FILL);
            GradientDrawable colorWash = new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
                    new int[]{withAlpha(blend(color, Color.WHITE, 0.18f), 0xA8),
                            withAlpha(color, 0x9A),
                            withAlpha(blend(color, Color.BLACK, 0.18f), 0xB0)});
            colorWash.setCornerRadius(dp(12));
            colorWash.setStroke(dp(1), 0x66FFFFFF);
            LayerDrawable layers = new LayerDrawable(new Drawable[]{material, colorWash});
            GradientDrawable mask = new GradientDrawable();
            mask.setColor(Color.WHITE);
            mask.setCornerRadius(dp(12));
            b.setBackground(new RippleDrawable(ColorStateList.valueOf(0x66FFFFFF), layers, mask));
        } else {
            b.setBackground(glossy);
        }
        b.setElevation(dp(2));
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

    private int blend(int base, int overlay, float amount) {
        float t = Math.max(0f, Math.min(1f, amount));
        return Color.rgb(
                Math.round(Color.red(base) * (1f - t) + Color.red(overlay) * t),
                Math.round(Color.green(base) * (1f - t) + Color.green(overlay) * t),
                Math.round(Color.blue(base) * (1f - t) + Color.blue(overlay) * t));
    }

    private String graphicsQualityName() {
        return graphicsQuality == 0 ? "Baja" : graphicsQuality == 1 ? "Media" : "Alta";
    }

    private void showGraphicsSettings() {
        String[] options = new String[]{
                "Baja · prioriza estabilidad y batería",
                "Media · equilibrio visual y rendimiento",
                "Alta · iluminación 3D completa"
        };
        new AlertDialog.Builder(this).setTitle("Gráficos de Robad")
                .setSingleChoiceItems(options, graphicsQuality, (dialog, which) -> {
                    graphicsQuality = Math.max(0, Math.min(2, which));
                    getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                            .putInt("graphics_quality", graphicsQuality).apply();
                    Toast.makeText(this, "Gráficos guardados: " + graphicsQualityName()
                            + ". Se aplicarán al próximo juego.", Toast.LENGTH_LONG).show();
                    dialog.dismiss();
                }).setNegativeButton("Cerrar", null).show();
    }

    private void enterOfflineMode() {
        lanModeSelected = false;
        selectedLanHost = null;
        selectedLanPort = DEFAULT_PORT;
        if (lanDiscovery != null) lanDiscovery.stopDiscovery();
        offlineMode = true;
        connectionGeneration++;
        connected = false;
        connecting = false;
        socketAuthenticated = false;
        rememberedLoginInFlight = false;
        pendingPassword = null;
        apiSyncGeneration++;
        apiSyncInFlight = false;
        apiReady = false;
        apiToken = null;
        apiBase = null;
        handler.removeCallbacks(apiSyncRetry);
        handler.removeCallbacks(friendPresencePoll);
        handler.removeCallbacks(supportNotificationPoll);
        nextReconnectAtMs = Long.MAX_VALUE;
        io.execute(net::nativeDisconnect);

        games.clear();
        games.add(new String[]{"classic-baseplate", "Robad Baseplate",
                "Mundo clásico oficial de Robad para explorar sin conexión.", "0"});
        games.add(new String[]{"classic-obby", "Obby clásico",
                "Circuito de obstáculos incluido en Robad.", "0"});
        games.add(new String[]{"classic-stairs", "Escaleras 2008",
                "Escalera de bloques incluida en Robad.", "0"});
        games.add(new String[]{"obby-tower", "Torre imposible",
                "24 plataformas elevadas, saltos alternados y caídas al vacío.", "0"});
        games.add(new String[]{"obby-lava", "Cruce de lava",
                "Islas estrechas en zigzag y obstáculos rojos.", "0"});
        games.add(new String[]{"obby-precision", "Obby de precisión",
                "30 plataformas pequeñas con recorrido serpenteante.", "0"});
        games.add(new String[]{"fling-control-training", "Academia Fling Control",
                "Entrenamiento offline guiado: aprende a dirigir el avatar durante un Fling y aterriza en la zona verde.", "0"});
        games.add(new String[]{"murder-mystery", "Murder Mystery",
                "Rondas locales con 10 bots, roles aleatorios y votación de mapas.", "0"});
        games.add(new String[]{"christmas-event-2026", "Evento de Navidad 2026",
                "Explora la plaza helada, visita el portal y encuentra los 10 regalos escondidos.", "0"});
        authScreenVisible = false;
        outageScreenVisible = false;
        showHomeScreen();
        renderGames();
        if (gamesContainer != null && gamesContainer.getChildCount() > 0) {
            gamesContainer.getChildAt(0).performClick();
        }
        setStatus("Modo offline activado. No se necesita iniciar sesión ni conectarse a Internet.", false);
    }

    private void connectToServer(boolean fromButton) {
        offlineMode = false;
        if (connecting) return;

        final int attemptGeneration = ++connectionGeneration;
        connecting = true;
        connected = false;
        socketAuthenticated = false;
        apiReady = false;
        updateAuthControls();
        if (connectButton != null) connectButton.setText("Buscando Robad...");
        setStatus("Buscando el servidor público de Robad y verificando el enlace seguro...", false);

        io.execute(() -> {
            String selectedBase = null;
            Exception lastError = null;
            final List<String> candidates = new ArrayList<>();

            if (pendingDeepLinkApiBase != null && !pendingDeepLinkApiBase.isEmpty()) {
                candidates.add(pendingDeepLinkApiBase);
            }

            // The Termux device exposes the freshly generated Quick Tunnel URL
            // through its local API. This is preferred over any saved old URL.
            try {
                JSONObject discovery = RobadApiClient.request(
                        "http://127.0.0.1:8081", "/api/public-origin", "GET", null, null);
                String discovered = discovery.optString("url", "");
                if (isHttpsApiBase(discovered)) candidates.add(RobadApiClient.baseUrlForHost(discovered));
            } catch (Exception discoveryError) {
                lastError = discoveryError;
            }

            // A second phone must reuse its saved private-LAN HTTP address after
            // Android recreates the menu activity; public HTTP hosts remain rejected.
            if (apiBase != null && isRememberedApiBase(apiBase)) candidates.add(apiBase);
            candidates.add("http://127.0.0.1:8081");

            for (String candidate : candidates) {
                try {
                    verifyRobadServer(candidate);
                    selectedBase = RobadApiClient.baseUrlForHost(candidate);
                    break;
                } catch (Exception candidateError) {
                    lastError = candidateError;
                }
            }

            // A second phone has no 127.0.0.1 Termux endpoint or saved public URL.
            // Discover the host's local HTTP API so it can log in and load published games.
            if (selectedBase == null && lanDiscovery != null) {
                try {
                    String localApi = lanDiscovery.discoverApiServer(7000);
                    if (localApi != null) {
                        verifyRobadServer(localApi);
                        selectedBase = RobadApiClient.baseUrlForHost(localApi);
                    }
                } catch (Exception localApiError) {
                    lastError = localApiError;
                }
            }

            final String resolvedBase = selectedBase;
            final String failure = lastError == null
                    ? "No se encontró el servidor oficial de Robad."
                    : (lastError.getMessage() == null ? "No se pudo verificar el servidor de Robad." : lastError.getMessage());

            runOnUiThread(() -> {
                if (attemptGeneration != connectionGeneration || offlineMode || isFinishing()) return;
                connecting = false;
                if (connectButton != null) connectButton.setText("Conectar con Robad");
                if (resolvedBase == null) {
                    connected = false;
                    socketAuthenticated = false;
                    apiReady = false;
                    nextReconnectAtMs = SystemClock.uptimeMillis() + 5000L;
                    setStatus("Robad no está disponible. Inicia start-all-termux.sh en el teléfono anfitrión y conecta ambos teléfonos a la misma Wi-Fi. " + failure, true);
                    updateAuthControls();
                    if (fromButton) Toast.makeText(this, "Servidor Robad no disponible", Toast.LENGTH_SHORT).show();
                    return;
                }

                apiBase = resolvedBase;
                serverHost = "127.0.0.1";
                serverPort = DEFAULT_PORT;
                nextReconnectAtMs = 0L;
                lastServerCheckAtMs = SystemClock.uptimeMillis();
                getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                        .putString("api_base", resolvedBase)
                        .putString("host", "127.0.0.1")
                        .putInt("port", DEFAULT_PORT)
                        .apply();
                connected = true;
                socketAuthenticated = false;
                apiReady = false;
                if (connectButton != null) connectButton.setText("Conectado a Robad");
                setStatus(resolvedBase.startsWith("https://")
                        ? "Servidor oficial conectado mediante HTTPS/WSS. Inicia sesión para jugar con amigos."
                        : "Servidor local de Robad conectado. El enlace público HTTPS todavía no está listo.", false);
                updateAuthControls();

                if (outageScreenVisible && rememberedUsername == null && loggedInUser == null) showAuthScreen();
                startRememberedLoginIfNeeded();
            });
        });
    }

    private static boolean isHttpsApiBase(String value) {
        if (value == null || !value.startsWith("https://")) return false;
        Uri parsed = Uri.parse(value);
        return "https".equalsIgnoreCase(parsed.getScheme())
                && parsed.getHost() != null && parsed.getUserInfo() == null;
    }

    /**
     * Allows a second Android device to join a Termux-hosted Quick Tunnel.
     * A Cloudflare Quick Tunnel hostname is random and cannot be discovered
     * from another device via 127.0.0.1 or LAN multicast, so the owner shares
     * the HTTPS origin and the receiving device saves it here.
     */
    private void showPublicServerDialog() {
        EditText urlField = editField("https://xxxxx.trycloudflare.com",
                InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        String current = apiBase;
        if (!isHttpsApiBase(current)) {
            current = getSharedPreferences(PREFS, MODE_PRIVATE).getString("api_base", "");
        }
        if (isHttpsApiBase(current)) urlField.setText(current);

        new AlertDialog.Builder(this)
                .setTitle("Enlace público de Robad")
                .setMessage("En el teléfono que ejecuta Termux, copia la dirección HTTPS que aparece como Servidor público Robad y pégala aquí. No pegues una IP local ni el puerto 7777.")
                .setView(urlField)
                .setPositiveButton("Guardar y conectar", (dialog, which) -> {
                    String entered = urlField.getText() == null ? "" : urlField.getText().toString().trim();
                    if (!entered.contains("://") && !entered.isEmpty()) entered = "https://" + entered;
                    Uri parsed = Uri.parse(entered);
                    String path = parsed.getPath();
                    if (!isHttpsApiBase(entered)
                            || (path != null && !path.isEmpty() && !"/".equals(path))
                            || parsed.getQuery() != null || parsed.getFragment() != null) {
                        Toast.makeText(this, "Usa el enlace HTTPS completo del servidor Robad, sin rutas ni parámetros.",
                                Toast.LENGTH_LONG).show();
                        return;
                    }

                    final String normalized;
                    try {
                        normalized = RobadApiClient.baseUrlForHost(entered);
                    } catch (IllegalArgumentException invalidUrl) {
                        Toast.makeText(this, "El enlace del servidor no es válido.", Toast.LENGTH_LONG).show();
                        return;
                    }
                    getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                            .putString("api_base", normalized)
                            .apply();
                    apiBase = normalized;
                    pendingDeepLinkApiBase = normalized;
                    connectToServer(true);
                })
                .setNegativeButton("Cancelar", null)
                .show();
    }

    private void sharePublicServerLink() {
        String publicUrl = apiBase;
        if (!isHttpsApiBase(publicUrl)) {
            Toast.makeText(this, "Primero conecta Robad en este teléfono para obtener el enlace público.",
                    Toast.LENGTH_LONG).show();
            return;
        }
        Intent share = new Intent(Intent.ACTION_SEND);
        share.setType("text/plain");
        share.putExtra(Intent.EXTRA_SUBJECT, "Servidor público de Robad");
        share.putExtra(Intent.EXTRA_TEXT, publicUrl);
        startActivity(Intent.createChooser(share, "Compartir enlace de Robad"));
    }

    private static boolean isRememberedApiBase(String value) {
        if (isHttpsApiBase(value)) return true;
        if (value == null) return false;
        Uri parsed = Uri.parse(value);
        if (!"http".equalsIgnoreCase(parsed.getScheme()) || parsed.getHost() == null
                || parsed.getUserInfo() != null) return false;
        String host = parsed.getHost().toLowerCase(Locale.ROOT);
        if ("localhost".equals(host) || host.endsWith(".local") || "::1".equals(host)) return true;

        String[] octets = host.split("\\.");
        if (octets.length != 4) return false;
        int[] ip = new int[4];
        try {
            for (int i = 0; i < 4; i++) {
                ip[i] = Integer.parseInt(octets[i]);
                if (ip[i] < 0 || ip[i] > 255) return false;
            }
        } catch (NumberFormatException invalidIp) {
            return false;
        }
        return ip[0] == 10
                || (ip[0] == 192 && ip[1] == 168)
                || (ip[0] == 172 && ip[1] >= 16 && ip[1] <= 31)
                || (ip[0] == 169 && ip[1] == 254)
                || (ip[0] == 100 && ip[1] >= 64 && ip[1] <= 127)
                || (ip[0] == 127);
    }

    private static void verifyRobadServer(String base) throws java.io.IOException {
        JSONObject status = RobadApiClient.request(base, "/api/status", "GET", null, null);
        if (status.optBoolean("shuttingDown", false)) {
            throw new java.io.IOException("El servidor Robad está reiniciándose.");
        }
        JSONObject nativeHealth = RobadApiClient.request(base, "/api/native-bridge/health", "GET", null, null);
        JSONObject tcpHealth = nativeHealth.optJSONObject("tcp");
        if (!nativeHealth.optBoolean("ok", false) || tcpHealth == null || !tcpHealth.optBoolean("reachable", false)) {
            throw new java.io.IOException("El servidor nativo de partidas todavía no está listo.");
        }
    }

    private void startRememberedLoginIfNeeded() {
        if (!connected || socketAuthenticated || rememberedLoginInFlight || apiSyncInFlight) return;
        if (rememberedUsername == null || rememberedPassword == null) {
            SessionStore.Credentials stored = SessionStore.load(this);
            if (stored != null) {
                rememberedUsername = stored.username;
                rememberedPassword = stored.password;
            }
        }
        final String user = rememberedUsername != null ? rememberedUsername : loggedInUser;
        final String password = rememberedPassword != null ? rememberedPassword : activePassword;
        final String savedToken = rememberedApiToken != null ? rememberedApiToken : apiToken;
        if (user == null || password == null) return;
        rememberedLoginInFlight = true;
        if (userField != null) userField.setText(user);
        syncRobadApiSession(user, password, false, savedToken);
    }

    private void submitAuth(boolean register) {
        String username = userField == null ? "" : userField.getText().toString().trim();
        String password = passField == null ? "" : passField.getText().toString();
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
        if (register) {
            String ageText = ageField == null ? "" : ageField.getText().toString().trim();
            try {
                pendingRegistrationAge = Integer.parseInt(ageText);
            } catch (NumberFormatException invalidAge) {
                setStatus("Indica tu edad en años para crear la cuenta.", true);
                return;
            }
            if (pendingRegistrationAge < 13) {
                setStatus("Robad no puede crear cuentas para menores de 13 años hasta disponer de consentimiento parental verificable. No uses la edad de otra persona.", true);
                return;
            }
            if (pendingRegistrationAge > 120) {
                setStatus("La edad indicada no es válida.", true);
                return;
            }
        }
        if (!connected || apiBase == null) {
            setStatus("Primero conecta con el servidor oficial de Robad.", true);
            return;
        }
        rememberedLoginInFlight = false;
        rememberedApiToken = null;
        setStatus(register ? "Creando tu cuenta segura en Robad..." : "Iniciando sesión en Robad...", false);
        syncRobadApiSession(username, password, register);
    }

    private void requestDailyReward(boolean claim) {
        if (!apiReady || apiBase == null || apiToken == null || offlineMode) {
            if (dailyRewardText != null) dailyRewardText.setText("Inicia sesión para reclamar Robad Coins diarios.");
            return;
        }
        if (dailyRewardRequestInFlight) return;
        if (claim && (!dailyRewardLoaded || !dailyRewardClaimAvailable)) {
            requestDailyReward(false);
            return;
        }

        dailyRewardRequestInFlight = true;
        updateAuthControls();
        final String base = apiBase;
        final String token = apiToken;
        io.execute(() -> {
            JSONObject response = null;
            String failure = null;
            try {
                response = RobadApiClient.request(base,
                        claim ? "/api/daily-reward/claim" : "/api/daily-reward",
                        claim ? "POST" : "GET",
                        claim ? new JSONObject() : null, token);
            } catch (Exception error) {
                failure = error.getMessage() == null ? "Error de conexión." : error.getMessage();
            }
            final JSONObject result = response;
            final String errorMessage = failure;
            runOnUiThread(() -> {
                dailyRewardRequestInFlight = false;
                if (isFinishing()) return;
                if (!base.equals(apiBase) || !token.equals(apiToken)) {
                    updateAuthControls();
                    return;
                }
                if (errorMessage != null || result == null) {
                    if (!claim) dailyRewardLoaded = false;
                    if (dailyRewardText != null) {
                        dailyRewardText.setText("No se pudo cargar la recompensa diaria. Comprueba la conexión y vuelve a intentarlo.");
                    }
                    if (dailyRewardButton != null) dailyRewardButton.setText("Reintentar recompensa");
                    Log.w("RobadDailyReward", "No se pudo consultar o reclamar la recompensa diaria: " + errorMessage);
                    updateAuthControls();
                    return;
                }

                dailyRewardLoaded = true;
                boolean claimedToday = result.optBoolean("claimedToday", false);
                dailyRewardClaimAvailable = !claimedToday;
                int streak = Math.max(0, result.optInt("streak", 0));
                int nextStreak = Math.max(1, result.optInt("nextStreak", 1));
                int nextReward = Math.max(0, result.optInt("nextReward", 25));
                if (dailyRewardText != null) {
                    if (claimedToday) {
                        dailyRewardText.setText("✅ Recompensa de hoy reclamada. 🔥 Racha actual: "
                                + streak + (streak == 1 ? " día." : " días.")
                                + "\nVuelve mañana para continuar tu racha.");
                    } else {
                        String streakText = streak == 0
                                ? "Empieza hoy tu racha."
                                : "🔥 Racha actual: " + streak + (streak == 1 ? " día." : " días.");
                        dailyRewardText.setText(streakText + " Mañana llegarías a " + nextStreak
                                + (nextStreak == 1 ? " día." : " días.")
                                + " Reclama hoy " + nextReward + " Robad Coins.");
                    }
                }
                if (dailyRewardButton != null) {
                    dailyRewardButton.setText(claimedToday
                            ? "RECOMPENSA RECLAMADA ✓"
                            : "RECLAMAR +" + nextReward + " ROBAD COINS");
                }
                int updatedCoins = result.optInt("coins", -1);
                if (updatedCoins >= 0 && walletBalanceText != null) {
                    walletBalanceText.setText("Saldo: " + updatedCoins + " Robad Coins");
                }
                if (claim && result.optBoolean("claimed", false)) {
                    Toast.makeText(this, result.optString("message", "¡Recompensa diaria recibida!"),
                            Toast.LENGTH_LONG).show();
                } else if (claim) {
                    Toast.makeText(this, result.optString("message", "La recompensa de hoy ya fue reclamada."),
                            Toast.LENGTH_SHORT).show();
                }
                updateAuthControls();
            });
        });
    }

    private void selectSurpriseGame() {
        if (games.isEmpty()) {
            Toast.makeText(this, "Todavía no hay juegos para elegir. Conéctate o activa el modo offline.",
                    Toast.LENGTH_LONG).show();
            return;
        }
        int index = (int) (Math.random() * games.size());
        if (games.size() > 1 && index == selectedGameIndex) index = (index + 1) % games.size();
        selectedGameIndex = index;
        selectedServerInstanceId = null;
        setStatus("🎲 Tu juego sorpresa: " + games.get(index)[1], false);
        openGameDetails(index);
    }

    private void updateAuthControls() {
        if (registerButton != null) registerButton.setEnabled(connected && !connecting && !apiSyncInFlight);
        if (loginButton != null) loginButton.setEnabled(connected && !connecting && !apiSyncInFlight);
        if (connectButton != null) connectButton.setEnabled(!connecting);
        if (playButton != null) playButton.setEnabled(offlineMode
                ? selectedGameIndex >= 0
                : connected && socketAuthenticated && loggedInUser != null
                        && activePassword != null && apiReady && selectedGameIndex >= 0);
        if (accountText != null) accountText.setText(offlineMode
                ? "Modo offline · Invitado · sin cuenta ni Internet"
                : loggedInUser == null ? "No has iniciado sesión"
                : (apiReady ? "Sesión iniciada: " + loggedInUser + " · Robad conectado"
                : "Sesión nativa: " + loggedInUser + " · Sincronizando Robad…"));
        if (coinsButton != null) coinsButton.setEnabled(apiReady && !offlineMode);
        if (friendsButton != null) friendsButton.setEnabled(apiReady && !offlineMode);
        if (supportButton != null) supportButton.setEnabled(apiReady && !offlineMode);
        if (dailyRewardButton != null) dailyRewardButton.setEnabled(apiReady && !offlineMode
                && !dailyRewardRequestInFlight);
        if (surpriseGameButton != null) surpriseGameButton.setEnabled(!games.isEmpty());
        if (inviteButton != null) inviteButton.setEnabled(apiReady && !offlineMode && selectedGameIndex >= 0
                && apiBase != null && apiBase.startsWith("https://"));
    }

    private void setStatus(String message, boolean error) {
        if (statusText != null) {
            statusText.setText(message);
            statusText.setTextColor(error ? Color.rgb(255, 132, 132) : Color.rgb(177, 220, 255));
        }
    }

    private final Runnable pollRunnable = new Runnable() {
        @Override public void run() {
            if (!isFinishing() && !offlineMode) {
                if (lanDiscovery != null) {
                    lanDiscovery.advertiseIfLocalServerAvailable(io);
                    lanDiscovery.advertiseIfLocalApiAvailable(io);
                }
                long now = SystemClock.uptimeMillis();
                if (!connected && !connecting && now >= nextReconnectAtMs) {
                    connectToServer(false);
                } else if (connected && apiBase != null && !serverCheckInFlight
                        && now - lastServerCheckAtMs >= 20000L) {
                    serverCheckInFlight = true;
                    lastServerCheckAtMs = now;
                    final String base = apiBase;
                    io.execute(() -> {
                        boolean healthy = true;
                        String message = "";
                        try {
                            verifyRobadServer(base);
                        } catch (Exception error) {
                            healthy = false;
                            message = error.getMessage() == null ? "Se perdió la conexión con Robad." : error.getMessage();
                        }
                        final boolean ok = healthy;
                        final String detail = message;
                        runOnUiThread(() -> {
                            serverCheckInFlight = false;
                            if (isFinishing() || offlineMode || !base.equals(apiBase)) return;
                            if (!ok) {
                                if (loggedInUser != null && activePassword != null) {
                                    rememberedUsername = loggedInUser;
                                    rememberedPassword = activePassword;
                                }
                                connected = false;
                                socketAuthenticated = false;
                                apiReady = false;
                                if (apiToken != null) rememberedApiToken = apiToken;
                                apiToken = null;
                                nextReconnectAtMs = SystemClock.uptimeMillis() + 1200L;
                                setStatus("Se perdió la conexión segura con Robad. Buscando el nuevo enlace... " + detail, true);
                                updateAuthControls();
                            }
                        });
                    });
                }
            }
            if (!isFinishing()) handler.postDelayed(this, 2500L);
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
                    SessionStore.save(this, loggedInUser, activePassword, apiToken);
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
            if (authScreenVisible || outageScreenVisible) showHomeScreen();
            updateAuthControls();
            // Fetch native game list immediately. Robad REST login/wallet can
            // be slower on mobile data and must never hold up the play menu.
            io.execute(net::nativeRequestGameList);
            final String webUser = loggedInUser;
            final String webPassword = activePassword;
            if (webUser != null && webPassword != null) syncRobadApiSession(webUser, webPassword);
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
        String previousApiBase = apiBase;
        boolean apiBaseChanged = false;
        String linkedApiBase = uri.getQueryParameter("api_base");
        if (isHttpsApiBase(linkedApiBase)) {
            pendingDeepLinkApiBase = RobadApiClient.baseUrlForHost(linkedApiBase);
            apiBaseChanged = !pendingDeepLinkApiBase.equals(previousApiBase);
            apiBase = pendingDeepLinkApiBase;
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString("api_base", apiBase).apply();
        }
        serverHost = "127.0.0.1";
        serverPort = DEFAULT_PORT;
        pendingDeepLinkGameId = gameId;
        String linkedInstanceId = uri.getQueryParameter("server_id");
        pendingDeepLinkServerInstanceId = linkedInstanceId != null
                && linkedInstanceId.matches("[A-Za-z0-9._-]{1,100}")
                ? linkedInstanceId : "default";
        if (hostField != null) hostField.setText(serverHost);
        if (portField != null) portField.setText(String.valueOf(serverPort));
        if (!connected || !socketAuthenticated || apiBaseChanged) {
            connectToServer(false);
        } else {
            tryAutoLaunchPendingGame();
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        acceptGameDeepLink(intent);
    }

    private void tryAutoLaunchPendingGame() {
        if (pendingDeepLinkGameId == null || !connected || !socketAuthenticated || !apiReady
                || loggedInUser == null || activePassword == null) return;
        for (int i = 0; i < games.size(); i++) {
            if (pendingDeepLinkGameId.equals(games.get(i)[0])) {
                selectedGameIndex = i;
                selectedServerInstanceId = pendingDeepLinkServerInstanceId == null
                        ? "default" : pendingDeepLinkServerInstanceId;
                pendingDeepLinkGameId = null;
                pendingDeepLinkServerInstanceId = null;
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
        handler.removeCallbacks(homeGamesLoadingTimeout);
        setHomeGamesLoading(false);
        gamesContainer.removeAllViews();
        gamesContainer.setOrientation(LinearLayout.HORIZONTAL);
        selectedGameIndex = -1;
        if (games.isEmpty()) {
            gamesEmptyText.setText(offlineMode ? "No hay juegos oficiales incluidos para mostrar."
                    : "No hay juegos publicados en este servidor.");
            gamesEmptyText.setVisibility(View.VISIBLE);
        } else {
            gamesEmptyText.setVisibility(View.GONE);
            for (int i = 0; i < games.size(); i++) {
                final int index = i;
                String[] game = games.get(i);
                LinearLayout tile = new LinearLayout(this);
                tile.setOrientation(LinearLayout.VERTICAL);
                tile.setPadding(dp(8), dp(8), dp(8), dp(9));
                tile.setBackground(rounded(Color.WHITE, Color.rgb(214, 218, 223), 7));
                tile.setClipToOutline(true);
                ImageView thumb = image(gameThumbnail(game), -1, 100, "Miniatura de " + game[1]);
                thumb.setScaleType(ImageView.ScaleType.CENTER_CROP);
                thumb.setBackground(rounded(Color.rgb(224, 231, 238), 0, 5));
                thumb.setClipToOutline(true);
                tile.addView(thumb, new LinearLayout.LayoutParams(-1, dp(100)));
                TextView title = label(game[1], 14, Color.rgb(44, 48, 54), true);
                title.setPadding(dp(1), dp(8), dp(1), dp(3));
                title.setMaxLines(1);
                tile.addView(title);
                String description = game.length > 2 && !game[2].trim().isEmpty()
                        ? game[2] : "Experiencia de Robad";
                TextView desc = label(description, 10, Color.rgb(113, 119, 127), false);
                desc.setMaxLines(2);
                tile.addView(desc, new LinearLayout.LayoutParams(-1, dp(29)));
                int players = 0;
                if (game.length > 3) {
                    try { players = Math.max(0, Integer.parseInt(game[3].trim())); }
                    catch (NumberFormatException ignored) { players = 0; }
                }
                TextView count = label(players + " jugadores conectados",
                        10, Color.rgb(74, 115, 151), true);
                count.setPadding(0, dp(6), 0, 0);
                tile.addView(count);
                tile.setOnClickListener(v -> {
                    selectedGameIndex = index;
                    selectedServerInstanceId = null;
                    updateAuthControls();
                    openGameDetails(index);
                });
                LinearLayout.LayoutParams tp = new LinearLayout.LayoutParams(dp(174), dp(214));
                tp.rightMargin = dp(9);
                gamesContainer.addView(tile, tp);
            }
        }
        updateAuthControls();
    }

    private void openGameDetails(int gameIndex) {
        lanModeSelected = false;
        selectedLanHost = null;
        selectedLanPort = DEFAULT_PORT;
        if (gameIndex < 0 || gameIndex >= games.size()) {
            Toast.makeText(this, "Selecciona un juego primero.", Toast.LENGTH_SHORT).show();
            return;
        }
        selectedGameIndex = gameIndex;
        selectedServerInstanceId = null;
        String[] game = games.get(gameIndex);

        Dialog dialog = new Dialog(this);
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(dp(16), dp(15), dp(16), dp(14));
        content.setBackground(rounded(Color.rgb(19, 27, 39), Color.rgb(62, 83, 108), 16));

        TextView heading = label("ACERCA DE ESTE JUEGO", 12, Color.rgb(255, 202, 105), true);
        heading.setPadding(0, 0, 0, dp(9));
        content.addView(heading);

        ImageView thumbnail = image(gameThumbnail(game), -1, 170, "Miniatura de " + game[1]);
        thumbnail.setScaleType(ImageView.ScaleType.CENTER_CROP);
        thumbnail.setBackground(rounded(Color.rgb(34, 48, 65), Color.rgb(83, 119, 153), 12));
        thumbnail.setClipToOutline(true);
        content.addView(thumbnail, new LinearLayout.LayoutParams(-1, dp(170)));

        TextView title = label(game[1], 21, Color.WHITE, true);
        title.setPadding(0, dp(12), 0, dp(4));
        content.addView(title);
        String description = game.length > 2 && !game[2].trim().isEmpty()
                ? game[2] : "Explora esta experiencia de Robad.";
        TextView details = label(description, 13, Color.rgb(190, 205, 222), false);
        content.addView(details);
        String online = game.length > 3 ? game[3] : "0";
        TextView players = label("Jugadores conectados: " + online, 11,
                Color.rgb(150, 184, 211), false);
        players.setPadding(0, dp(8), 0, dp(12));
        content.addView(players);

        Button servers = actionButton(offlineMode ? "Jugar sin conexión" : "Lista de servidores activos",
                Color.rgb(33, 143, 95));
        servers.setOnClickListener(v -> {
            dialog.dismiss();
            if (offlineMode) {
                selectedServerInstanceId = "offline";
                launchSelectedGame();
            } else {
                openGameServers(gameIndex);
            }
        });
        content.addView(servers, new LinearLayout.LayoutParams(-1, dp(49)));

        Button neuralPlay = actionButton("Jugar con IA neuronal", Color.rgb(123, 82, 176));
        neuralPlay.setOnClickListener(v -> {
            dialog.dismiss();
            lanModeSelected = false;
            selectedLanHost = null;
            selectedLanPort = DEFAULT_PORT;
            selectedServerInstanceId = offlineMode ? "offline" : "default";
            Toast.makeText(this, "La IA neuronal controlará tu avatar y aprenderá mientras juega.",
                    Toast.LENGTH_LONG).show();
            launchSelectedGame(true);
        });
        LinearLayout.LayoutParams neuralParams = new LinearLayout.LayoutParams(-1, dp(49));
        neuralParams.topMargin = dp(7);
        content.addView(neuralPlay, neuralParams);

        Button lanServers = actionButton("Servidores en la misma Wi-Fi", Color.rgb(33, 112, 177));
        lanServers.setEnabled(!offlineMode);
        lanServers.setOnClickListener(v -> {
            dialog.dismiss();
            openLanGameServers(gameIndex);
        });
        LinearLayout.LayoutParams lanParams = new LinearLayout.LayoutParams(-1, dp(47));
        lanParams.topMargin = dp(7);
        content.addView(lanServers, lanParams);

        Button close = actionButton("Volver", Color.rgb(68, 78, 94));
        close.setOnClickListener(v -> dialog.dismiss());
        LinearLayout.LayoutParams closeParams = new LinearLayout.LayoutParams(-1, dp(43));
        closeParams.topMargin = dp(7);
        content.addView(close, closeParams);

        dialog.setContentView(content);
        dialog.setCancelable(true);
        dialog.show();
        Window window = dialog.getWindow();
        if (window != null) {
            window.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            window.setLayout(Math.min(getResources().getDisplayMetrics().widthPixels - dp(28), dp(440)),
                    WindowManager.LayoutParams.WRAP_CONTENT);
        }
    }


    private void openLanGameServers(int gameIndex) {
        if (offlineMode) {
            Toast.makeText(this, "El modo Wi-Fi necesita una sesión conectada.", Toast.LENGTH_LONG).show();
            return;
        }
        if (!apiReady || loggedInUser == null || activePassword == null) {
            requireApiSession();
            return;
        }
        if (lanDiscovery == null) lanDiscovery = new LanDiscoveryManager(this);
        if (gameIndex < 0 || gameIndex >= games.size()) return;

        selectedGameIndex = gameIndex;
        final String gameId = games.get(gameIndex)[0];
        final Dialog dialog = new Dialog(this);
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(14), dp(14), dp(14), dp(12));
        root.setBackground(rounded(Color.rgb(16, 23, 34), Color.rgb(62, 83, 108), 16));

        LinearLayout header = new LinearLayout(this);
        header.setGravity(Gravity.CENTER_VERTICAL);
        TextView title = label("SERVIDORES DE TU WI-FI", 17, Color.WHITE, true);
        header.addView(title, new LinearLayout.LayoutParams(0, -2, 1f));
        ImageView spinner = image(R.drawable.robad_lan_spinner, 48, 48, "Buscando servidores Wi-Fi");
        spinner.setScaleType(ImageView.ScaleType.FIT_CENTER);
        ObjectAnimator spinnerRotation = ObjectAnimator.ofFloat(spinner, View.ROTATION, 0f, 360f);
        spinnerRotation.setDuration(680L);
        spinnerRotation.setRepeatCount(ValueAnimator.INFINITE);
        spinnerRotation.setInterpolator(new LinearInterpolator());
        spinnerRotation.start();
        header.addView(spinner, new LinearLayout.LayoutParams(dp(48), dp(48)));
        root.addView(header);

        TextView status = label("Buscando juegos publicados en la misma red…", 12,
                Color.rgb(177, 195, 215), false);
        status.setPadding(0, dp(4), 0, dp(8));
        root.addView(status);

        ScrollView scroll = new ScrollView(this);
        LinearLayout serverList = new LinearLayout(this);
        serverList.setOrientation(LinearLayout.VERTICAL);
        scroll.addView(serverList);
        root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1f));

        Button retry = actionButton("Inténtalo de nuevo", Color.rgb(37, 105, 190));
        retry.setVisibility(View.GONE);
        LinearLayout.LayoutParams retryParams = new LinearLayout.LayoutParams(-1, dp(47));
        retryParams.topMargin = dp(8);
        root.addView(retry, retryParams);

        Button close = actionButton("Cerrar", Color.rgb(65, 73, 88));
        LinearLayout.LayoutParams closeParams = new LinearLayout.LayoutParams(-1, dp(42));
        closeParams.topMargin = dp(7);
        root.addView(close, closeParams);

        dialog.setContentView(root);
        dialog.setCancelable(true);
        dialog.show();
        Window window = dialog.getWindow();
        if (window != null) {
            window.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            window.setLayout(Math.min(getResources().getDisplayMetrics().widthPixels - dp(20), dp(480)),
                    Math.min(getResources().getDisplayMetrics().heightPixels - dp(50), dp(680)));
        }

        final java.util.Set<String> queried = new java.util.HashSet<>();
        final java.util.Map<String, java.util.List<View>> cardsByServer = new java.util.HashMap<>();
        final Runnable[] timeoutTask = new Runnable[1];
        final Runnable[] startSearch = new Runnable[1];
        final int[] searchGeneration = new int[]{0};

        final LanDiscoveryManager.Listener listener = new LanDiscoveryManager.Listener() {
            @Override public void onServerFound(LanDiscoveryManager.LanServer server) {
                if (!dialog.isShowing() || !queried.add(server.key)) return;
                final int requestGeneration = searchGeneration[0];
                io.execute(() -> {
                    try {
                        java.util.List<LanServerClient.Room> rooms = LanServerClient.fetchRooms(
                                server, gameId, loggedInUser, activePassword, 7000);
                        runOnUiThread(() -> {
                            if (isFinishing() || !dialog.isShowing()
                                    || requestGeneration != searchGeneration[0]) return;
                            java.util.List<View> cardViews = new java.util.ArrayList<>();
                            for (LanServerClient.Room room : rooms) {
                                View card = createLanServerCard(gameIndex, server, room, dialog);
                                if (card != null) {
                                    serverList.addView(card);
                                    cardViews.add(card);
                                }
                            }
                            if (!cardViews.isEmpty()) {
                                cardsByServer.put(server.key, cardViews);
                                spinnerRotation.cancel();
                                spinner.setVisibility(View.GONE);
                                status.setText(serverList.getChildCount() + " servidor(es) disponible(s) en esta red.");
                            }
                        });
                    } catch (Exception error) {
                        Log.w("RobadLAN", "No se pudo consultar el servidor local " + server.host, error);
                    }
                });
            }

            @Override public void onServerLost(String key) {
                runOnUiThread(() -> {
                    java.util.List<View> oldCards = cardsByServer.remove(key);
                    if (oldCards != null) {
                        for (View old : oldCards) serverList.removeView(old);
                    }
                    if (dialog.isShowing() && serverList.getChildCount() == 0) {
                        status.setText("Server error · el servidor Wi-Fi se desconectó.");
                        spinnerRotation.cancel();
                        spinner.setVisibility(View.GONE);
                        retry.setVisibility(View.VISIBLE);
                    }
                });
            }

            @Override public void onDiscoveryError(String reason) {
                runOnUiThread(() -> {
                    if (!dialog.isShowing()) return;
                    status.setText("Connection error · " + reason);
                    spinnerRotation.cancel();
                    spinner.setVisibility(View.GONE);
                    retry.setVisibility(View.VISIBLE);
                });
            }
        };

        startSearch[0] = () -> {
            if (!dialog.isShowing()) return;
            searchGeneration[0]++;
            if (timeoutTask[0] != null) handler.removeCallbacks(timeoutTask[0]);
            lanDiscovery.stopDiscovery();
            queried.clear();
            cardsByServer.clear();
            serverList.removeAllViews();
            retry.setVisibility(View.GONE);
            spinner.setVisibility(View.VISIBLE);
            spinner.setRotation(0f);
            spinnerRotation.start();
            status.setText("Buscando juegos publicados en la misma red…");
            timeoutTask[0] = () -> {
                if (!dialog.isShowing()) return;
                lanDiscovery.stopDiscovery();
                spinnerRotation.cancel();
                spinner.setVisibility(View.GONE);
                if (serverList.getChildCount() == 0) {
                    status.setText("Connection error · no se encontraron servidores en 7 segundos.");
                    retry.setVisibility(View.VISIBLE);
                } else {
                    status.setText(serverList.getChildCount() + " servidor(es) disponible(s) en esta red.");
                }
            };
            handler.postDelayed(timeoutTask[0], 7000L);
            lanDiscovery.startDiscovery(listener);
        };
        retry.setOnClickListener(v -> startSearch[0].run());
        close.setOnClickListener(v -> dialog.dismiss());
        dialog.setOnDismissListener(ignored -> {
            if (timeoutTask[0] != null) handler.removeCallbacks(timeoutTask[0]);
            searchGeneration[0]++;
            spinnerRotation.cancel();
            lanDiscovery.stopDiscovery();
        });
        startSearch[0].run();
    }

    private View createLanServerCard(int gameIndex, LanDiscoveryManager.LanServer server,
                                     LanServerClient.Room room, Dialog dialog) {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(11), dp(10), dp(11), dp(10));
        card.setBackground(rounded(Color.rgb(27, 38, 53), Color.rgb(58, 80, 106), 12));
        LinearLayout.LayoutParams cardParams = new LinearLayout.LayoutParams(-1, -2);
        cardParams.bottomMargin = dp(8);

        TextView name = label(server.name + " · " + room.instanceId, 15, Color.WHITE, true);
        card.addView(name);
        TextView endpoint = label(server.host + ":" + server.port, 10,
                Color.rgb(140, 176, 207), false);
        endpoint.setPadding(0, dp(2), 0, dp(3));
        card.addView(endpoint);

        int players = room.players.size();
        TextView occupancy = label(players + " de 12 jugadores", 11,
                Color.rgb(177, 197, 218), false);
        occupancy.setPadding(0, dp(2), 0, dp(7));
        card.addView(occupancy);

        if (players > 0) {
            HorizontalScrollView avatarScroll = new HorizontalScrollView(this);
            avatarScroll.setHorizontalScrollBarEnabled(false);
            LinearLayout avatars = new LinearLayout(this);
            avatars.setGravity(Gravity.CENTER_VERTICAL);
            for (String username : room.players) {
                LinearLayout player = new LinearLayout(this);
                player.setOrientation(LinearLayout.VERTICAL);
                player.setGravity(Gravity.CENTER);
                player.setPadding(dp(2), dp(2), dp(5), dp(2));
                ImageView avatar = new ImageView(this);
                avatar.setImageResource(R.drawable.classic_avatar);
                avatar.setScaleType(ImageView.ScaleType.CENTER_CROP);
                avatar.setBackground(rounded(Color.rgb(45, 105, 164), Color.rgb(204, 224, 244), 18));
                avatar.setClipToOutline(true);
                player.addView(avatar, new LinearLayout.LayoutParams(dp(35), dp(35)));
                TextView playerName = label(username, 9, Color.WHITE, false);
                playerName.setGravity(Gravity.CENTER);
                playerName.setMaxLines(1);
                playerName.setMaxWidth(dp(58));
                player.addView(playerName);
                avatars.addView(player);
            }
            avatarScroll.addView(avatars);
            card.addView(avatarScroll);
        } else {
            TextView empty = label("Aún no hay jugadores. Puedes ser el primero en entrar.", 11,
                    Color.rgb(164, 186, 207), false);
            card.addView(empty);
        }

        Button join = actionButton("Unirse", Color.rgb(34, 135, 91));
        LinearLayout.LayoutParams joinParams = new LinearLayout.LayoutParams(-1, dp(42));
        joinParams.topMargin = dp(8);
        card.addView(join, joinParams);
        join.setOnClickListener(v -> {
            selectedGameIndex = gameIndex;
            selectedServerInstanceId = room.instanceId;
            selectedLanHost = server.host;
            selectedLanPort = server.port;
            lanModeSelected = true;
            dialog.dismiss();
            launchSelectedGame();
        });
        return card;
    }

    private void openGameServers(int gameIndex) {
        lanModeSelected = false;
        selectedLanHost = null;
        selectedLanPort = DEFAULT_PORT;
        if (offlineMode) {
            selectedServerInstanceId = "offline";
            selectedGameIndex = gameIndex;
            launchSelectedGame();
            return;
        }
        if (!apiReady || apiBase == null || apiToken == null) {
            requireApiSession();
            return;
        }
        if (gameIndex < 0 || gameIndex >= games.size()) return;
        selectedGameIndex = gameIndex;
        selectedServerInstanceId = null;
        String gameId = games.get(gameIndex)[0];

        Dialog dialog = new Dialog(this);
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(14), dp(14), dp(14), dp(12));
        root.setBackground(rounded(Color.rgb(16, 23, 34), Color.rgb(62, 83, 108), 16));

        LinearLayout header = new LinearLayout(this);
        header.setGravity(Gravity.CENTER_VERTICAL);
        TextView title = label("SERVIDORES ACTIVOS", 18, Color.WHITE, true);
        header.addView(title, new LinearLayout.LayoutParams(0, -2, 1f));
        Button refresh = actionButton("Actualizar", Color.rgb(46, 90, 130));
        refresh.setTextSize(11);
        header.addView(refresh);
        root.addView(header);

        TextView status = label("Buscando servidores de " + games.get(gameIndex)[1] + "…",
                12, Color.rgb(177, 195, 215), false);
        status.setPadding(0, dp(5), 0, dp(9));
        root.addView(status);

        ScrollView scroll = new ScrollView(this);
        LinearLayout serverList = new LinearLayout(this);
        serverList.setOrientation(LinearLayout.VERTICAL);
        scroll.addView(serverList);
        root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1f));

        Button create = actionButton("＋  Crear un servidor nuevo", Color.rgb(29, 137, 91));
        LinearLayout.LayoutParams createParams = new LinearLayout.LayoutParams(-1, dp(49));
        createParams.topMargin = dp(9);
        root.addView(create, createParams);

        Button close = actionButton("Cerrar", Color.rgb(65, 73, 88));
        LinearLayout.LayoutParams closeParams = new LinearLayout.LayoutParams(-1, dp(42));
        closeParams.topMargin = dp(6);
        root.addView(close, closeParams);

        dialog.setContentView(root);
        dialog.setCancelable(true);
        dialog.show();
        Window window = dialog.getWindow();
        if (window != null) {
            window.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            window.setLayout(Math.min(getResources().getDisplayMetrics().widthPixels - dp(20), dp(480)),
                    Math.min(getResources().getDisplayMetrics().heightPixels - dp(50), dp(680)));
        }

        refresh.setOnClickListener(v -> refreshGameServers(gameIndex, gameId, dialog, serverList, status));
        close.setOnClickListener(v -> dialog.dismiss());
        create.setOnClickListener(v -> createGameServer(gameIndex, gameId, dialog, create));
        refreshGameServers(gameIndex, gameId, dialog, serverList, status);
    }

    private void refreshGameServers(int gameIndex, String gameId, Dialog dialog,
                                    LinearLayout serverList, TextView status) {
        if (!apiReady || apiBase == null || apiToken == null) {
            status.setText("Inicia sesión para consultar los servidores.");
            return;
        }
        final String base = apiBase;
        final String token = apiToken;
        status.setText("Actualizando la lista de servidores…");
        io.execute(() -> {
            try {
                JSONObject result = RobadApiClient.request(base,
                        "/api/games/" + Uri.encode(gameId) + "/servers", "GET", null, token);
                JSONArray servers = result.optJSONArray("servers");
                runOnUiThread(() -> {
                    if (isFinishing() || !dialog.isShowing()) return;
                    serverList.removeAllViews();
                    int count = servers == null ? 0 : servers.length();
                    status.setText(count == 1 ? "1 servidor activo · máximo 12 jugadores por servidor"
                            : count + " servidores activos · máximo 12 jugadores por servidor");
                    if (count == 0) {
                        TextView empty = label("No hay servidores activos ahora mismo. Crea uno nuevo para empezar a jugar.", 13,
                                Color.rgb(180, 197, 215), false);
                        empty.setGravity(Gravity.CENTER);
                        empty.setPadding(dp(12), dp(28), dp(12), dp(28));
                        serverList.addView(empty, new LinearLayout.LayoutParams(-1, -2));
                        return;
                    }
                    for (int i = 0; i < count; i++) {
                        JSONObject server = servers.optJSONObject(i);
                        if (server == null) continue;
                        addGameServerCard(gameIndex, server, dialog, serverList);
                    }
                });
            } catch (Exception error) {
                runOnUiThread(() -> {
                    if (isFinishing() || !dialog.isShowing()) return;
                    serverList.removeAllViews();
                    status.setText("No se pudo cargar la lista: " +
                            (error.getMessage() == null ? "error de conexión" : error.getMessage()));
                    TextView empty = label("Comprueba tu conexión y vuelve a actualizar.", 12,
                            Color.rgb(180, 197, 215), false);
                    empty.setPadding(0, dp(16), 0, dp(16));
                    serverList.addView(empty);
                });
            }
        });
    }

    private void addGameServerCard(int gameIndex, JSONObject server, Dialog dialog, LinearLayout list) {
        String instanceId = server.optString("instanceId", "");
        if (!instanceId.matches("[A-Za-z0-9._-]{1,100}")) return;
        int players = Math.max(0, server.optInt("playerCount", 0));
        int maxPlayers = Math.max(1, Math.min(12, server.optInt("maxPlayers", 12)));

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(11), dp(10), dp(11), dp(10));
        card.setBackground(rounded(Color.rgb(27, 38, 53), Color.rgb(58, 80, 106), 12));
        LinearLayout.LayoutParams cardParams = new LinearLayout.LayoutParams(-1, -2);
        cardParams.bottomMargin = dp(8);

        TextView name = label(server.optString("name", "Servidor activo"), 15, Color.WHITE, true);
        card.addView(name);
        TextView occupancy = label(players + " de " + maxPlayers + " jugadores", 11,
                Color.rgb(177, 197, 218), false);
        occupancy.setPadding(0, dp(3), 0, dp(7));
        card.addView(occupancy);

        LinearLayout avatars = new LinearLayout(this);
        avatars.setGravity(Gravity.CENTER_VERTICAL);
        JSONArray roster = server.optJSONArray("players");
        int shown = Math.min(roster == null ? 0 : roster.length(), 12);
        for (int i = 0; i < shown; i++) {
            JSONObject player = roster.optJSONObject(i);
            if (player == null) continue;
            String username = player.optString("displayName",
                    player.optString("username", "Jugador"));
            String shirt = player.optString("shirtColor", "#416e9c");
            int color;
            try { color = Color.parseColor(shirt); }
            catch (Exception invalidColor) { color = Color.rgb(65, 110, 156); }
            ImageView avatar = new ImageView(this);
            avatar.setImageResource(R.drawable.classic_avatar);
            avatar.setScaleType(ImageView.ScaleType.CENTER_CROP);
            avatar.setContentDescription("Avatar de " + username);
            GradientDrawable circle = new GradientDrawable();
            circle.setShape(GradientDrawable.OVAL);
            circle.setColor(color);
            circle.setStroke(dp(1), Color.rgb(205, 220, 236));
            avatar.setBackground(circle);
            avatar.setClipToOutline(true);
            LinearLayout.LayoutParams avatarParams = new LinearLayout.LayoutParams(dp(36), dp(36));
            avatarParams.rightMargin = dp(5);
            avatars.addView(avatar, avatarParams);
            loadServerAvatarFace(avatar, player.optString("faceUrl", ""));
        }
        card.addView(avatars);

        Button join = actionButton(players >= maxPlayers ? "Servidor lleno" : "Unirse",
                players >= maxPlayers ? Color.rgb(75, 80, 91) : Color.rgb(34, 135, 91));
        join.setEnabled(players < maxPlayers);
        LinearLayout.LayoutParams joinParams = new LinearLayout.LayoutParams(-1, dp(42));
        joinParams.topMargin = dp(9);
        card.addView(join, joinParams);
        join.setOnClickListener(v -> {
            lanModeSelected = false;
            selectedLanHost = null;
            selectedLanPort = DEFAULT_PORT;
            selectedGameIndex = gameIndex;
            selectedServerInstanceId = instanceId;
            dialog.dismiss();
            launchSelectedGame();
        });
        list.addView(card, cardParams);
    }

    private void loadServerAvatarFace(ImageView target, String faceUrl) {
        if (target == null || faceUrl == null || faceUrl.trim().isEmpty() || apiBase == null) return;
        final String base = apiBase;
        final String token = apiToken;
        final String requestUrl = faceUrl.startsWith("http://") || faceUrl.startsWith("https://")
                ? faceUrl : base.replaceAll("/+$", "") + (faceUrl.startsWith("/") ? faceUrl : "/" + faceUrl);
        target.setTag(requestUrl);
        Bitmap cached = serverAvatarFaceCache.get(requestUrl);
        if (cached != null && !cached.isRecycled()) {
            target.setImageBitmap(cached);
            return;
        }
        io.execute(() -> {
            HttpURLConnection connection = null;
            Bitmap decoded = null;
            try {
                connection = (HttpURLConnection) new URL(requestUrl).openConnection();
                connection.setConnectTimeout(4000);
                connection.setReadTimeout(5000);
                connection.setUseCaches(true);
                connection.setRequestProperty("Accept", "image/*");
                if (token != null && !token.isEmpty()) {
                    connection.setRequestProperty("Authorization", "Bearer " + token);
                }
                if (connection.getResponseCode() >= 200 && connection.getResponseCode() < 300) {
                    try (InputStream input = connection.getInputStream()) {
                        decoded = BitmapFactory.decodeStream(input);
                    }
                }
                if (decoded != null && (decoded.getWidth() > 144 || decoded.getHeight() > 144)) {
                    Bitmap scaled = Bitmap.createScaledBitmap(decoded, 144, 144, true);
                    if (scaled != decoded) decoded.recycle();
                    decoded = scaled;
                }
            } catch (Exception error) {
                Log.w("RobadServers", "No se pudo cargar la cara del avatar", error);
            } finally {
                if (connection != null) connection.disconnect();
            }
            final Bitmap result = decoded;
            if (result == null) return;
            runOnUiThread(() -> {
                if (isFinishing()) {
                    result.recycle();
                    return;
                }
                serverAvatarFaceCache.put(requestUrl, result);
                if (requestUrl.equals(target.getTag())) target.setImageBitmap(result);
            });
        });
    }

    private void createGameServer(int gameIndex, String gameId, Dialog dialog, Button createButton) {
        if (!apiReady || apiBase == null || apiToken == null) {
            requireApiSession();
            return;
        }
        final String base = apiBase;
        final String token = apiToken;
        createButton.setEnabled(false);
        createButton.setText("Creando servidor…");
        io.execute(() -> {
            try {
                JSONObject result = RobadApiClient.request(base,
                        "/api/games/" + Uri.encode(gameId) + "/servers", "POST", new JSONObject(), token);
                String instanceId = result.optString("instanceId", "");
                if (!instanceId.matches("[A-Za-z0-9._-]{1,100}")) {
                    throw new java.io.IOException("Robad no devolvió un identificador de servidor válido.");
                }
                runOnUiThread(() -> {
                    if (isFinishing()) return;
                    selectedGameIndex = gameIndex;
                    selectedServerInstanceId = instanceId;
                    if (dialog.isShowing()) dialog.dismiss();
                    launchSelectedGame();
                });
            } catch (Exception error) {
                runOnUiThread(() -> {
                    if (isFinishing()) return;
                    createButton.setEnabled(true);
                    createButton.setText("＋  Crear un servidor nuevo");
                    Toast.makeText(this, error.getMessage() == null
                            ? "No se pudo crear el servidor." : error.getMessage(), Toast.LENGTH_LONG).show();
                });
            }
        });
    }

    private void openChristmasEvent() {
        int eventIndex = -1;
        for (int i = 0; i < games.size(); i++) {
            if ("christmas-event-2026".equals(games.get(i)[0])) {
                eventIndex = i;
                break;
            }
        }
        if (eventIndex < 0) {
            games.add(new String[]{"christmas-event-2026", "Evento de Navidad 2026",
                    "Plaza nevada en 3D, portal helado y diez regalos escondidos.", "0"});
            eventIndex = games.size() - 1;
        }
        selectedGameIndex = eventIndex;
        // Reuse Robad's normal four-second join animation instead of bypassing it.
        launchSelectedGame();
    }

    private void launchSelectedGame() {
        launchSelectedGame(false);
    }

    private void launchSelectedGame(boolean aiPlayerMode) {
        boolean localChristmasEvent = selectedGameIndex >= 0 && selectedGameIndex < games.size()
                && "christmas-event-2026".equals(games.get(selectedGameIndex)[0]);
        if ((!offlineMode && !localChristmasEvent &&
                (!connected || loggedInUser == null || activePassword == null)) ||
                selectedGameIndex < 0 || selectedGameIndex >= games.size()) {
            setStatus(offlineMode ? "Selecciona un juego oficial de Robad." :
                    "Conecta el servidor, inicia sesión y selecciona un juego.", true);
            return;
        }

        String requestedGameId = games.get(selectedGameIndex)[0];
        if (preJoinPending && requestedGameId.equals(preJoinGameId)) return;

        handler.removeCallbacks(finishPreJoinDelay);
        handler.removeCallbacks(homeGamesLoadingTimeout);
        dismissPreJoinDialog();
        preJoinGameId = requestedGameId;
        preJoinAiPlayerMode = aiPlayerMode;
        preJoinPending = true;
        showPreJoinDialog();
        setStatus("Preparando " + games.get(selectedGameIndex)[1] + "...", false);
        handler.postDelayed(finishPreJoinDelay, PRE_JOIN_DELAY_MS);
    }

    private void showPreJoinDialog() {
        dismissPreJoinDialog();
        Dialog dialog = new Dialog(this);
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);

        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setGravity(Gravity.CENTER);
        content.setBackgroundColor(Color.TRANSPARENT);
        content.setPadding(dp(8), dp(4), dp(8), dp(4));

        ProgressDotsView dots = new ProgressDotsView(this);
        dots.setContentDescription("Animación de carga de Robad");
        content.addView(dots, new LinearLayout.LayoutParams(dp(54), dp(54)));

        TextView caption = label("Preparando juego...", 12, Color.WHITE, true);
        caption.setGravity(Gravity.CENTER);
        caption.setShadowLayer(dp(3), 0f, dp(1), 0xCC000000);
        LinearLayout.LayoutParams captionParams = new LinearLayout.LayoutParams(-1, -2);
        captionParams.topMargin = dp(3);
        content.addView(caption, captionParams);

        dialog.setContentView(content);
        dialog.setCancelable(false);
        dialog.setCanceledOnTouchOutside(false);
        preJoinDialog = dialog;
        dialog.show();

        Window window = dialog.getWindow();
        if (window != null) {
            window.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            window.clearFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);
            window.addFlags(WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
                    | WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE);
            window.setLayout(dp(124), dp(96));
            window.setGravity(Gravity.CENTER);
        }
    }

    private void dismissPreJoinDialog() {
        if (preJoinDialog != null) {
            if (preJoinDialog.isShowing()) preJoinDialog.dismiss();
            preJoinDialog = null;
        }
    }

    /** Twelve translucent dots rotate on a transparent canvas, matching the supplied GIF. */
    private final class ProgressDotsView extends View {
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final long startedAt = SystemClock.uptimeMillis();
        private static final int DOT_COUNT = 12;

        ProgressDotsView(Context context) {
            super(context);
            setLayerType(View.LAYER_TYPE_HARDWARE, null);
        }

        @Override protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            float cx = getWidth() * 0.5f;
            float cy = getHeight() * 0.5f;
            if (cx <= 0f || cy <= 0f) return;

            float orbit = Math.min(cx, cy) * 0.72f;
            float dotRadius = dp(2.7f);
            int activeDot = (int) (((SystemClock.uptimeMillis() - startedAt) / 75L) % DOT_COUNT);
            paint.setColor(Color.rgb(230, 230, 235));
            paint.setStyle(Paint.Style.FILL);
            for (int i = 0; i < DOT_COUNT; i++) {
                int trail = (activeDot - i + DOT_COUNT) % DOT_COUNT;
                paint.setAlpha(Math.max(42, 255 - trail * 18));
                double angle = (Math.PI * 2.0 * i / DOT_COUNT) - (Math.PI / 2.0);
                float x = cx + (float) Math.cos(angle) * orbit;
                float y = cy + (float) Math.sin(angle) * orbit;
                canvas.drawCircle(x, y, dotRadius, paint);
            }
            postInvalidateDelayed(24L);
        }
    }

    private void launchSelectedGameNow(boolean aiPlayerMode) {
        if (selectedGameIndex < 0 || selectedGameIndex >= games.size()) {
            setStatus("Selecciona un juego de Robad.", true);
            return;
        }
        String[] selectedGame = games.get(selectedGameIndex);
        String gameId = selectedGame[0];
        boolean localChristmasEvent = "christmas-event-2026".equals(gameId);
        if (!offlineMode && !localChristmasEvent &&
                (!connected || loggedInUser == null || activePassword == null)) {
            setStatus("Conecta el servidor, inicia sesión y selecciona un juego.", true);
            return;
        }
        if (!offlineMode && !localChristmasEvent) persistActiveSession("launchGame");
        Intent intent = new Intent(this, GameNativeActivity.class);
        intent.putExtra("game_id", gameId);
        intent.putExtra("server_instance_id", offlineMode || localChristmasEvent ? "offline"
                : (selectedServerInstanceId == null ? "default" : selectedServerInstanceId));
        intent.putExtra("game_title", selectedGame.length > 1 ? selectedGame[1] : "Partida FlingEngine");
        intent.putExtra("game_thumbnail_res", gameThumbnail(selectedGame));
        if (!localChristmasEvent && lanModeSelected &&
                (selectedLanHost == null || selectedLanHost.trim().isEmpty()
                || selectedLanPort < 1 || selectedLanPort > 65535)) {
            setStatus("El servidor Wi-Fi seleccionado ya no es válido. Vuelve a buscarlo.", true);
            return;
        }
        intent.putExtra("server_host", !localChristmasEvent && lanModeSelected ? selectedLanHost : "127.0.0.1");
        intent.putExtra("server_port", !localChristmasEvent && lanModeSelected ? selectedLanPort : DEFAULT_PORT);
        intent.putExtra("lan_mode", !localChristmasEvent && lanModeSelected);
        intent.putExtra("offline_mode", offlineMode || localChristmasEvent);
        intent.putExtra("ai_player_mode", aiPlayerMode);
        intent.putExtra("graphics_quality", graphicsQuality);
        intent.putExtra("player_name", offlineMode || localChristmasEvent ? "Invitado" : loggedInUser);
        intent.putExtra("shirt_color", offlineMode || localChristmasEvent ? "#F07824" : avatarShirtColor);
        intent.putExtra("player_password", offlineMode || localChristmasEvent || activePassword == null ? "" : activePassword);
        if (apiReady && apiBase != null && apiToken != null) {
            intent.putExtra("api_base", apiBase);
            intent.putExtra("api_token", apiToken);
        }
        startActivity(intent);
    }


    private void shareSelectedGameInvite() {
        if (!apiReady || apiBase == null || !apiBase.startsWith("https://")
                || selectedGameIndex < 0 || selectedGameIndex >= games.size()) {
            setStatus("Selecciona un juego y conecta el servidor HTTPS de Robad para invitar amigos.", true);
            return;
        }
        String gameId = games.get(selectedGameIndex)[0];
        String instanceId = selectedServerInstanceId == null ? "default" : selectedServerInstanceId;
        Uri appLink = new Uri.Builder().scheme("robad").authority("game").appendPath(gameId)
                .appendQueryParameter("api_base", apiBase)
                .appendQueryParameter("server_id", instanceId).build();
        String webLink = apiBase.replaceAll("/+$", "") + "/game/" + Uri.encode(gameId);
        Intent share = new Intent(Intent.ACTION_SEND);
        share.setType("text/plain");
        share.putExtra(Intent.EXTRA_TEXT,
                "¡Únete a mi partida en Robad!\n\nApp Android/iPhone/iPad: " + appLink + "\nVersión web: " + webLink);
        startActivity(Intent.createChooser(share, "Invitar amigos a Robad"));
    }

    private int gameThumbnail(String[] game) {
        String id = game != null && game.length > 0 && game[0] != null
                ? game[0].toLowerCase(java.util.Locale.ROOT) : "";
        String text = game != null && game.length > 2 && game[2] != null
                ? game[2].toLowerCase(java.util.Locale.ROOT) : "";
        if (id.contains("fling-control-training")) {
            return R.drawable.obstacle_course_platform;
        }
        if (id.contains("obby") || text.contains("obstaculo") || text.contains("obstacle")) {
            return R.drawable.obstacle_course_platform;
        }
        if (id.contains("island") || text.contains("isla")) {
            return R.drawable.floating_island_scene;
        }
        return R.drawable.classic_town_scene;
    }

    private void openAvatarEditor() {
        Intent intent = new Intent(this, GameNativeActivity.class);
        intent.putExtra("offline_mode", true);
        intent.putExtra("game_id", "avatar-house");
        intent.putExtra("game_title", "Casa de tu avatar");
        // Preserve the authenticated account only for downloading the player's
        // equipped 3D accessory; the house itself runs completely in the app.
        if (apiReady && apiBase != null && apiToken != null) {
            intent.putExtra("api_base", apiBase);
            intent.putExtra("api_token", apiToken);
        }
        startActivity(intent);
    }

    private void openShorts() {
        if (offlineMode || !apiReady || apiBase == null || apiToken == null || apiToken.isEmpty()) {
            requireApiSession();
            return;
        }
        Intent intent = new Intent(this, ShortsActivity.class);
        intent.putExtra("api_base", apiBase);
        intent.putExtra("api_token", apiToken);
        intent.putExtra("username", loggedInUser);
        startActivity(intent);
    }

    private void openNativeCatalog() {
        if (!apiReady || apiBase == null || apiToken == null) {
            requireApiSession();
            return;
        }
        Intent intent = new Intent(this, CatalogActivity.class);
        intent.putExtra("api_base", apiBase);
        intent.putExtra("api_token", apiToken);
        intent.putExtra("username", loggedInUser);
        startActivity(intent);
    }

    private void openServiceStatus() {
        if (!apiReady || apiBase == null || apiToken == null) {
            requireApiSession();
            return;
        }
        Intent intent = new Intent(this, ServiceStatusActivity.class);
        intent.putExtra("api_base", apiBase);
        intent.putExtra("api_token", apiToken);
        startActivity(intent);
    }

    private void openYearInReview() {
        if (!apiReady || apiBase == null || apiToken == null) {
            requireApiSession();
            return;
        }
        Intent intent = new Intent(this, YearInReviewActivity.class);
        intent.putExtra("api_base", apiBase);
        intent.putExtra("api_token", apiToken);
        intent.putExtra("api_username", loggedInUser);
        startActivity(intent);
    }

    private void showAvatar() {
        openAvatarEditor();
    }

    private void showProfile() {
        String name = offlineMode ? "Invitado · modo offline"
                : loggedInUser == null ? "No has iniciado sesión" : "Usuario: " + loggedInUser;
        new AlertDialog.Builder(this).setTitle("Tu perfil").setMessage(name
                + (offlineMode ? "\nSolo experiencias oficiales locales." : "\nServidor: Robad · HTTPS/WSS"))
                .setPositiveButton("Cerrar", null).show();
    }

    /** Commit the remembered login before Android backgrounds or destroys this Activity. */
    private void persistActiveSession(String reason) {
        if (loggedInUser == null || activePassword == null || activePassword.isEmpty()) return;
        try {
            SessionStore.save(this, loggedInUser, activePassword, apiToken);
            hasRememberedSession = true;
            Log.i("FlingSession", "Remembered session committed during " + reason);
        } catch (Exception error) {
            Log.e("FlingSession", "Could not persist session during " + reason, error);
        }
    }

    @Override public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (scrollView != null) scrollView.requestLayout();
    }

    @Override public void onBackPressed() {
        persistActiveSession("back-to-background");
        moveTaskToBack(true);
    }

    @Override protected void onPause() {
        persistActiveSession("onPause");
        super.onPause();
    }

    @Override protected void onStop() {
        persistActiveSession("onStop");
        super.onStop();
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

    private void requireApiSession() {
        if (!apiReady || apiToken == null || apiBase == null) {
            Toast.makeText(this, "Primero inicia sesión y espera la sincronización con Robad.", Toast.LENGTH_LONG).show();
        }
    }

    private void createSupportNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(SUPPORT_CHANNEL, "Soporte de Robad", NotificationManager.IMPORTANCE_DEFAULT);
            channel.setDescription("Avisos de nuevas solicitudes recibidas por el soporte de Robad.");
            NotificationChannel friends = new NotificationChannel(FRIEND_CHANNEL,
                    "Actividad de amigos", NotificationManager.IMPORTANCE_HIGH);
            friends.setDescription("Avisos cuando uno de tus amigos entra a una experiencia de Robad.");
            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                manager.createNotificationChannel(channel);
                manager.createNotificationChannel(friends);
            }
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
        if (scrollView != null && gamesContainer != null) {
            scrollView.smoothScrollTo(0, gamesContainer.getTop());
        }
        if (offlineMode) {
            Toast.makeText(this, "Juegos oficiales disponibles sin conexión.", Toast.LENGTH_SHORT).show();
        } else if (apiReady) {
            Toast.makeText(this, "Catálogo de juegos de Robad actualizado.", Toast.LENGTH_SHORT).show();
        } else {
            Toast.makeText(this, "Conecta e inicia sesión para cargar los juegos.", Toast.LENGTH_SHORT).show();
        }
    }

    private String apiBaseForCurrentHost() {
        if (apiBase != null && !apiBase.trim().isEmpty()) return apiBase;
        return "http://127.0.0.1:8081";
    }

    /** Restores a saved API bearer token first, then falls back to the encrypted password. */
    private void syncRobadApiSession(String username, String password) {
        syncRobadApiSession(username, password, false, null);
    }

    private void syncRobadApiSession(String username, String password, boolean createAccount) {
        syncRobadApiSession(username, password, createAccount, null);
    }

    private void syncRobadApiSession(String username, String password, boolean createAccount, String reusableToken) {
        if (username == null || password == null || apiSyncInFlight || apiBase == null) return;
        apiSyncInFlight = true;
        final long syncGeneration = ++apiSyncGeneration;
        final String base = apiBase;
        final String restoreToken = createAccount ? null
                : (reusableToken != null ? reusableToken : rememberedApiToken);
        apiReady = false;
        updateAuthControls();

        io.execute(() -> {
            final String validToken;
            boolean passwordLoginAttempted = false;
            try {
                String token = null;
                if (restoreToken != null && restoreToken.matches("[a-fA-F0-9]{64}")) {
                    try {
                        JSONObject restored = RobadApiClient.request(base, "/api/me", "GET", null, restoreToken);
                        JSONObject restoredUser = restored.optJSONObject("user");
                        String authenticatedName = restoredUser == null ? "" : restoredUser.optString("username", "");
                        if (username.equalsIgnoreCase(authenticatedName)) token = restoreToken;
                    } catch (RobadApiClient.ApiException invalidToken) {
                        if (invalidToken.statusCode != 401) throw invalidToken;
                        // Only an expired/revoked web token falls back to the encrypted account password.
                    }
                }

                if (token == null) {
                    passwordLoginAttempted = true;
                    JSONObject body = new JSONObject();
                    body.put("username", username);
                    body.put("password", password);
                    if (createAccount) body.put("age", pendingRegistrationAge);
                    JSONObject result = RobadApiClient.request(base,
                            createAccount ? "/api/register" : "/api/login", "POST", body, null);
                    token = result.optString("token", "");
                }
                if (token == null || !token.matches("[a-fA-F0-9]{64}")) {
                    throw new java.io.IOException("Robad no devolvió un token de sesión válido.");
                }
                validToken = token;
            } catch (Exception authError) {
                if (syncGeneration != apiSyncGeneration) return;
                final boolean wasRememberedRestore = rememberedLoginInFlight;
                final boolean credentialRejected = !createAccount && passwordLoginAttempted
                        && authError instanceof RobadApiClient.ApiException
                        && ((RobadApiClient.ApiException) authError).statusCode == 401;
                final boolean shouldRetry = !createAccount && !credentialRejected
                        && (!(authError instanceof RobadApiClient.ApiException)
                        || ((RobadApiClient.ApiException) authError).statusCode >= 500);
                final String failureMessage = authError.getMessage() == null
                        ? "error de conexión." : authError.getMessage();
                runOnUiThread(() -> {
                    if (syncGeneration != apiSyncGeneration || isFinishing()) return;
                    apiSyncInFlight = false;
                    rememberedLoginInFlight = false;
                    apiReady = false;
                    apiToken = null;
                    if (shouldRetry) {
                        rememberedUsername = username;
                        rememberedPassword = password;
                        rememberedApiToken = restoreToken;
                        handler.removeCallbacks(apiSyncRetry);
                        handler.postDelayed(apiSyncRetry, 10_000L);
                    }
                    if (walletBalanceText != null) walletBalanceText.setText("Saldo Robad no disponible");
                    if (wasRememberedRestore && credentialRejected) {
                        rememberedApiToken = null;
                        showAuthScreen();
                        setStatus("Robad rechazó la contraseña guardada. Inicia sesión para volver a guardar el acceso. " + failureMessage, true);
                    } else if (wasRememberedRestore) {
                        // Network/server problems must leave the recovery screen and saved credentials intact.
                        setStatus("No se pudo verificar la sesión de Robad. El acceso guardado se conserva; vuelve a intentarlo. " + failureMessage, true);
                    } else {
                        setStatus((createAccount ? "No se pudo crear la cuenta: " : "No se pudo iniciar sesión: ")
                                + failureMessage, true);
                    }
                    updateAuthControls();
                });
                return;
            }

            if (syncGeneration != apiSyncGeneration || isFinishing()) return;

            // Save the verified web session BEFORE touching the separate native TCP bridge.
            // A native-account mismatch or catalog failure must never be interpreted as a web logout.
            boolean sessionStored = true;
            try {
                SessionStore.save(this, username, password, validToken);
            } catch (Exception storageError) {
                sessionStored = false;
                Log.e("FlingSession", "Could not persist verified Robad web session", storageError);
            }
            final boolean savedSession = sessionStored;
            String resolvedAvatarShirtColor = "#F07824";
            try {
                JSONObject me = RobadApiClient.request(base, "/api/me", "GET", null, validToken);
                JSONObject user = me.optJSONObject("user");
                String candidate = user == null ? "" : user.optString("shirtColor", "");
                if (candidate.matches("#[0-9a-fA-F]{6}")) resolvedAvatarShirtColor = candidate;
            } catch (Exception profileError) {
                Log.w("RobadProfile", "No se pudo consultar el color de camiseta para la captura del avatar.", profileError);
            }
            final String verifiedAvatarShirtColor = resolvedAvatarShirtColor;

            runOnUiThread(() -> {
                if (syncGeneration != apiSyncGeneration || isFinishing()) return;
                friendPresenceConsecutiveFailures = 0;
                apiToken = validToken;
                apiBase = base;
                avatarShirtColor = verifiedAvatarShirtColor;
                loggedInUser = username;
                activePassword = password;
                pendingPassword = null;
                rememberedUsername = null;
                rememberedPassword = null;
                rememberedApiToken = null;
                hasRememberedSession = savedSession || SessionStore.hasStoredSession(this);
                connected = true;
                socketAuthenticated = true;
                apiReady = true;
                handler.removeCallbacks(apiSyncRetry);
                if (authScreenVisible || outageScreenVisible) showHomeScreen();
                updateAuthControls();
                getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString("api_base", base).apply();
                setStatus(savedSession
                        ? "Sesión de Robad confirmada y guardada. Cargando los juegos..."
                        : "Sesión de Robad confirmada. Android no pudo guardar el acceso para el próximo inicio.",
                        !savedSession);
            });

            String ancillaryWarning = null;
            boolean nativeBridgeReady = false;
            try {
                JSONObject nativeBody = new JSONObject();
                nativeBody.put("password", password);
                try {
                    RobadApiClient.request(base, "/api/native-bridge/register", "POST", nativeBody, validToken);
                } catch (RobadApiClient.ApiException registerError) {
                    if (registerError.statusCode != 409) throw registerError;
                    RobadApiClient.request(base, "/api/native-bridge/connect", "POST", nativeBody, validToken);
                }
                nativeBridgeReady = true;
            } catch (Exception bridgeError) {
                ancillaryWarning = "El puente del servidor de partidas no pudo iniciar: "
                        + (bridgeError.getMessage() == null ? "error de conexión." : bridgeError.getMessage());
                Log.w("FlingSession", "Web session is valid; native TCP bridge failed independently", bridgeError);
            }

            List<String[]> receivedGames = new ArrayList<>();
            boolean gamesLoaded = false;
            if (nativeBridgeReady) {
                try {
                    JSONObject nativeGames = RobadApiClient.request(base,
                            "/api/native-bridge/games", "GET", null, validToken);
                    JSONArray gameArray = nativeGames.optJSONArray("games");
                    if (gameArray == null) {
                        throw new java.io.IOException("El servidor no devolvió la lista de juegos.");
                    }
                    for (int i = 0; i < gameArray.length(); i++) {
                        JSONObject item = gameArray.optJSONObject(i);
                        if (item == null) continue;
                        String id = item.optString("id", "");
                        String title = item.optString("title", "");
                        if (id.isEmpty() || title.isEmpty()) continue;
                        receivedGames.add(new String[]{id, title,
                                item.optString("description", ""),
                                String.valueOf(item.optInt("playersOnline", 0))});
                    }
                    gamesLoaded = true;
                } catch (Exception gamesError) {
                    String detail = gamesError.getMessage() == null
                            ? "No se pudo cargar el catálogo." : gamesError.getMessage();
                    ancillaryWarning = ancillaryWarning == null ? detail : ancillaryWarning + " · " + detail;
                    Log.w("FlingSession", "Robad session is valid; native catalog could not load", gamesError);
                }
            }

            int balance = -1;
            try {
                JSONObject wallet = RobadApiClient.request(base, "/api/wallet", "GET", null, validToken);
                balance = wallet.optInt("balance", 0);
            } catch (Exception walletError) {
                Log.w("FlingSession", "Robad session is valid; wallet could not load", walletError);
                if (ancillaryWarning == null) ancillaryWarning = "El saldo no está disponible temporalmente.";
            }

            if (syncGeneration != apiSyncGeneration || isFinishing()) return;
            final List<String[]> finalGames = receivedGames;
            final boolean finalGamesLoaded = gamesLoaded;
            final int finalBalance = balance;
            final String finalWarning = ancillaryWarning;
            runOnUiThread(() -> {
                if (syncGeneration != apiSyncGeneration || isFinishing()) return;
                apiSyncInFlight = false;
                rememberedLoginInFlight = false;
                friendPresenceConsecutiveFailures = 0;
                if (finalGamesLoaded) {
                    games.clear();
                    games.addAll(finalGames);
                    renderGames();
                }
                if (finalBalance >= 0 && walletBalanceText != null) {
                    walletBalanceText.setText("Saldo: " + finalBalance + " Robad Coins");
                }
                if (finalWarning == null) {
                    setStatus("Conectado al servidor público de Robad por HTTPS. Ya puedes jugar con amigos.", false);
                } else {
                    setStatus("Tu sesión sigue activa. Hay un problema independiente al cargar algunos servicios: "
                            + finalWarning, true);
                }
                if (lanDiscovery != null) lanDiscovery.advertiseIfLocalServerAvailable(io);
                updateAuthControls();
                requestDailyReward(false);
                if ("aemarcos".equalsIgnoreCase(loggedInUser)) handler.post(supportNotificationPoll);
                friendPresencePrimed = false;
                lastFriendGameByUsername.clear();
                handler.removeCallbacks(friendPresencePoll);
                handler.post(friendPresencePoll);
                tryAutoLaunchPendingGame();
            });
        });
    }


    @Override protected void onResume() {
        super.onResume();
        if (apiReady && "aemarcos".equalsIgnoreCase(loggedInUser)) handler.removeCallbacks(supportNotificationPoll);
        if (apiReady && "aemarcos".equalsIgnoreCase(loggedInUser)) handler.post(supportNotificationPoll);
        if (apiReady) {
            handler.removeCallbacks(friendPresencePoll);
            handler.post(friendPresencePoll);
            requestDailyReward(false);
        } else if (connected && socketAuthenticated && loggedInUser != null && activePassword != null
                && !apiSyncInFlight) {
            handler.removeCallbacks(apiSyncRetry);
            syncRobadApiSession(loggedInUser, activePassword);
        }
        if (lanDiscovery != null && !offlineMode) lanDiscovery.advertiseIfLocalServerAvailable(io);
        // Recheck the local discovery endpoint on foreground entry. A restarted
        // Termux process may have generated a different temporary Cloudflare URL.
        if (!offlineMode && !connected && !connecting) connectToServer(false);
    }

    @Override protected void onDestroy() {
        persistActiveSession("onDestroy");
        handler.removeCallbacks(pollRunnable);
        handler.removeCallbacks(supportNotificationPoll);
        handler.removeCallbacks(friendPresencePoll);
        handler.removeCallbacks(apiSyncRetry);
        handler.removeCallbacks(finishPreJoinDelay);
        preJoinPending = false;
        preJoinGameId = null;
        preJoinAiPlayerMode = false;
        homeGamesLoading = false;
        setHomeGamesLoading(false);
        dismissPreJoinDialog();
        if (lanDiscovery != null) lanDiscovery.stop();
        apiSyncGeneration++;
        apiSyncInFlight = false;
        io.execute(net::nativeDisconnect);
        io.shutdown();
        pendingPassword = null;
        activePassword = null;
        super.onDestroy();
    }
}
