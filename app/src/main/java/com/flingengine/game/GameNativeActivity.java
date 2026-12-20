package com.flingengine.game;

import android.animation.ObjectAnimator;
import android.animation.ValueAnimator;
import android.app.AlertDialog;
import android.app.Dialog;
import android.app.NativeActivity;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.view.animation.AccelerateDecelerateInterpolator;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.util.ArrayDeque;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import org.json.JSONObject;

/** Native C++ game activity with a full-screen, classic-style join overlay and chat UI. */
public class GameNativeActivity extends NativeActivity {
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final ArrayDeque<String> chatLines = new ArrayDeque<>();
    private TextView chatPanel;
    private LinearLayout murderHud;
    private TextView murderPhaseText;
    private TextView murderRoleText;
    private TextView murderEventText;
    private TextView murderMapText;
    private Button murderVoteHotel;
    private Button murderVoteMansion;
    private Button murderVoteNeon;
    private Button murderActionButton;
    private FrameLayout overlayRoot;
    private FrameLayout joiningOverlay;
    private Dialog joiningDialog;
    private long joiningStartedAt;
    private TextView joiningStatusText;
    private TextView waitingServerText;
    private ImageView joiningThumbnail;
    private ObjectAnimator joiningThumbnailSpin;
    private String presenceApiBase;
    private String presenceApiToken;
    private String presenceGameId;
    private String presenceGameTitle;
    private final ExecutorService presenceIo = Executors.newSingleThreadExecutor();
    private int joiningStatusIndex;
    private final String[] joiningStages = new String[]{
            "Conectando con el servidor",
            "Preparando el mundo 3D",
            "Cargando objetos y físicas",
            "Sincronizando jugadores"
    };
    private final Runnable joiningStatusCycle = new Runnable() {
        @Override public void run() {
            if (joiningOverlay == null || joiningStatusText == null) return;
            joiningStatusIndex = (joiningStatusIndex + 1) % joiningStages.length;
            joiningStatusText.setText(joiningStages[joiningStatusIndex]);
            ui.postDelayed(this, 1250L);
        }
    };
    private boolean rendererErrorShown;

    private final Runnable presenceHeartbeat = new Runnable() {
        @Override public void run() {
            if (isFinishing()) return;
            reportGamePresence(true);
            ui.postDelayed(this, 20_000L);
        }
    };

    private static native void nativeSendChat(String message);
    private static native void nativeSetFaceBitmap(Bitmap bitmap);
    private static native void nativeMurderVote(String mapId);
    private static native void nativeMurderAction();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        hideSystemBars();
        joiningStartedAt = SystemClock.uptimeMillis();
        presenceApiBase = getIntent().getStringExtra("api_base");
        presenceApiToken = getIntent().getStringExtra("api_token");
        presenceGameId = getIntent().getStringExtra("game_id");
        presenceGameTitle = getIntent().getStringExtra("game_title");
        buildOverlay();
        buildJoiningOverlay();
        if (presenceApiBase != null && presenceApiToken != null
                && presenceGameId != null && !presenceGameId.trim().isEmpty()) {
            reportGamePresence(true);
            ui.postDelayed(presenceHeartbeat, 20_000L);
        }

        BitmapFactory.Options faceOptions = new BitmapFactory.Options();
        faceOptions.inPreferredConfig = Bitmap.Config.ARGB_8888;
        Bitmap face = BitmapFactory.decodeResource(getResources(), R.drawable.noob_face_2d, faceOptions);
        if (face != null) {
            try {
                nativeSetFaceBitmap(face);
            } catch (UnsatisfiedLinkError | RuntimeException nativeError) {
                // The renderer also has a procedural classic face fallback.
                // Do not terminate the entire game because an optional decal failed.
                Log.e("FlingGame", "Optional face texture bridge unavailable", nativeError);
            } finally {
                if (!face.isRecycled()) face.recycle();
            }
        }
    }

    private void hideSystemBars() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars();
    }

    private int dp(float value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private GradientDrawable rounded(int color, int strokeColor) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(color);
        drawable.setCornerRadius(dp(14));
        drawable.setStroke(dp(1), strokeColor);
        return drawable;
    }

    private void buildOverlay() {
        overlayRoot = new FrameLayout(this);
        overlayRoot.setBackgroundColor(Color.TRANSPARENT);
        overlayRoot.setClickable(false);
        addContentView(overlayRoot, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        chatPanel = new TextView(this);
        chatPanel.setTextColor(Color.WHITE);
        chatPanel.setTextSize(12);
        chatPanel.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        chatPanel.setPadding(dp(10), dp(8), dp(10), dp(8));
        chatPanel.setGravity(Gravity.BOTTOM | Gravity.START);
        chatPanel.setMaxLines(6);
        chatPanel.setBackground(rounded(0xB8172638, 0x774DA5E8));
        chatPanel.setVisibility(View.GONE);
        chatPanel.setClickable(false);
        FrameLayout.LayoutParams chatParams = new FrameLayout.LayoutParams(dp(270), dp(126),
                Gravity.TOP | Gravity.START);
        chatParams.leftMargin = dp(12);
        chatParams.topMargin = dp(112);
        overlayRoot.addView(chatPanel, chatParams);

        if (presenceGameId != null &&
                (presenceGameId.equals("murder-mystery") || presenceGameId.equals("murder-mystery-bots"))) {
            buildMurderMysteryHud();
        }
    }

    private Button createMurderButton(String title, String mapId, int color) {
        Button button = new Button(this);
        button.setText(title);
        button.setAllCaps(false);
        button.setTextColor(Color.WHITE);
        button.setTextSize(10);
        button.setMinHeight(dp(32));
        button.setMinimumHeight(dp(32));
        button.setPadding(dp(4), 0, dp(4), 0);
        button.setBackground(rounded(color, 0x665B7696));
        if (mapId != null) {
            button.setOnClickListener(v -> {
                try {
                    nativeMurderVote(mapId);
                    button.setAlpha(0.72f);
                    ui.postDelayed(() -> button.setAlpha(1f), 280L);
                } catch (UnsatisfiedLinkError | RuntimeException error) {
                    Log.e("MurderMystery", "No se pudo enviar el voto", error);
                }
            });
        }
        return button;
    }

    private void buildMurderMysteryHud() {
        murderHud = new LinearLayout(this);
        murderHud.setOrientation(LinearLayout.VERTICAL);
        murderHud.setPadding(dp(11), dp(9), dp(11), dp(9));
        murderHud.setBackground(rounded(0xE8172435, 0xAA6EA6D8));
        murderHud.setElevation(dp(8));
        murderHud.setClickable(true);
        murderHud.setFocusable(false);

        TextView heading = new TextView(this);
        heading.setText("ROBAD  /  MURDER MYSTERY");
        heading.setTextColor(0xFFBBDFFF);
        heading.setTextSize(10);
        heading.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        murderHud.addView(heading);

        murderPhaseText = new TextView(this);
        murderPhaseText.setText("CONECTANDO CON EL SERVIDOR");
        murderPhaseText.setTextColor(Color.WHITE);
        murderPhaseText.setTextSize(13);
        murderPhaseText.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        murderPhaseText.setPadding(0, dp(3), 0, 0);
        murderHud.addView(murderPhaseText);

        murderMapText = new TextView(this);
        murderMapText.setText("Preparando lobby");
        murderMapText.setTextColor(0xFF9DB6CF);
        murderMapText.setTextSize(10);
        murderMapText.setPadding(0, dp(2), 0, 0);
        murderHud.addView(murderMapText);

        murderRoleText = new TextView(this);
        murderRoleText.setText("ROL: PENDIENTE");
        murderRoleText.setTextColor(0xFFFFD58B);
        murderRoleText.setTextSize(11);
        murderRoleText.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        murderRoleText.setPadding(0, dp(4), 0, 0);
        murderHud.addView(murderRoleText);

        murderEventText = new TextView(this);
        murderEventText.setText("El servidor controla las rondas y los bots.");
        murderEventText.setTextColor(0xFFD3DFEA);
        murderEventText.setTextSize(10);
        murderEventText.setMaxLines(2);
        murderEventText.setPadding(0, dp(3), 0, dp(5));
        murderHud.addView(murderEventText);

        LinearLayout voteRow = new LinearLayout(this);
        voteRow.setOrientation(LinearLayout.HORIZONTAL);
        voteRow.setGravity(Gravity.CENTER);
        murderVoteHotel = createMurderButton("Hotel 0", "grand-hotel", 0xFF315B7C);
        murderVoteMansion = createMurderButton("Mansión 0", "moonlit-mansion", 0xFF53634F);
        murderVoteNeon = createMurderButton("Neón 0", "neon-plaza", 0xFF663D78);
        voteRow.addView(murderVoteHotel, new LinearLayout.LayoutParams(0, dp(34), 1f));
        LinearLayout.LayoutParams mansionParams = new LinearLayout.LayoutParams(0, dp(34), 1f);
        mansionParams.leftMargin = dp(4);
        voteRow.addView(murderVoteMansion, mansionParams);
        LinearLayout.LayoutParams neonParams = new LinearLayout.LayoutParams(0, dp(34), 1f);
        neonParams.leftMargin = dp(4);
        voteRow.addView(murderVoteNeon, neonParams);
        murderHud.addView(voteRow);
        voteRow.setVisibility(View.GONE);

        murderActionButton = createMurderButton("USAR HABILIDAD", null, 0xFF9A4D35);
        LinearLayout.LayoutParams actionParams = new LinearLayout.LayoutParams(-1, dp(36));
        actionParams.topMargin = dp(5);
        murderHud.addView(murderActionButton, actionParams);
        murderActionButton.setVisibility(View.GONE);
        murderActionButton.setOnClickListener(v -> {
            murderActionButton.setEnabled(false);
            try {
                nativeMurderAction();
            } catch (UnsatisfiedLinkError | RuntimeException error) {
                Log.e("MurderMystery", "No se pudo enviar la acción", error);
            }
            ui.postDelayed(() -> {
                if (murderActionButton != null) murderActionButton.setEnabled(true);
            }, 900L);
        });

        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(dp(238), -2,
                Gravity.TOP | Gravity.RIGHT);
        params.topMargin = dp(10);
        params.rightMargin = dp(10);
        overlayRoot.addView(murderHud, params);
        murderHud.setTag(voteRow);
    }

    /** Server-owned phase, timer, role, elimination count and map vote UI. */
    public void onMurderMysteryState(String encoded) {
        ui.post(() -> {
            if (murderHud == null || encoded == null) return;
            String[] fields = encoded.split("\\|", -1);
            if (fields.length < 9) return;

            String phase = fields[0];
            int seconds;
            int alive;
            int total;
            try {
                seconds = Integer.parseInt(fields[1]);
                alive = Integer.parseInt(fields[4]);
                total = Integer.parseInt(fields[5]);
            } catch (NumberFormatException invalidState) {
                return;
            }
            String mapId = fields[2];
            String role = fields[3];
            String event = fields[6];
            String[] voteCounts = fields[7].split(",", -1);
            boolean selfAlive = "1".equals(fields[8]);
            int hotelVotes = voteCounts.length > 0 ? safeInt(voteCounts[0]) : 0;
            int mansionVotes = voteCounts.length > 1 ? safeInt(voteCounts[1]) : 0;
            int neonVotes = voteCounts.length > 2 ? safeInt(voteCounts[2]) : 0;

            String phaseLabel;
            if ("LOBBY".equals(phase)) phaseLabel = "LOBBY  ·  " + (seconds > 0 ? seconds + " s" : "ESPERANDO");
            else if ("VOTE".equals(phase)) phaseLabel = "VOTACIÓN  ·  " + seconds + " s";
            else if ("PLAYING".equals(phase)) phaseLabel = "RONDA EN CURSO  ·  " + seconds + " s";
            else phaseLabel = "RESULTADOS  ·  " + seconds + " s";
            murderPhaseText.setText(phaseLabel);
            murderMapText.setText(mapTitle(mapId) + "    ·    " + alive + "/" + total + " activos");

            String roleLabel = role;
            if ("Asesino".equals(role)) roleLabel = "ASESINO";
            else if ("Sheriff".equals(role)) roleLabel = "SHERIFF";
            else if ("Inocente".equals(role)) roleLabel = "INOCENTE";
            else if ("Espectador".equals(role)) roleLabel = "ESPECTADOR";
            if (!selfAlive && "PLAYING".equals(phase)) roleLabel += "  ·  ELIMINADO";
            murderRoleText.setText("ROL: " + roleLabel);
            murderRoleText.setTextColor("Asesino".equals(role) ? 0xFFFF8585 :
                    ("Sheriff".equals(role) ? 0xFFFFD58B : 0xFFB8D7F4));
            murderEventText.setText(event);

            View voteRow = (View) ((LinearLayout) murderHud).getChildAt(5);
            if ("VOTE".equals(phase)) {
                voteRow.setVisibility(View.VISIBLE);
                murderVoteHotel.setText("Hotel " + hotelVotes);
                murderVoteMansion.setText("Mansión " + mansionVotes);
                murderVoteNeon.setText("Neón " + neonVotes);
            } else {
                voteRow.setVisibility(View.GONE);
            }

            boolean canAct = "PLAYING".equals(phase) && selfAlive &&
                    ("Sheriff".equals(role) || "Asesino".equals(role));
            murderActionButton.setVisibility(canAct ? View.VISIBLE : View.GONE);
            if (canAct) {
                murderActionButton.setText("Asesino".equals(role)
                        ? "ETIQUETAR OBJETIVO" : "SHERIFF  ·  MARCAR AL ASESINO");
                murderActionButton.setBackground(rounded(
                        "Asesino".equals(role) ? 0xFF8C3445 : 0xFF8A6630, 0x887FA5C7));
            }
        });
    }

    private int safeInt(String value) {
        try { return Integer.parseInt(value); }
        catch (NumberFormatException ignored) { return 0; }
    }

    private String mapTitle(String id) {
        if ("grand-hotel".equals(id)) return "Grand Hotel";
        if ("moonlit-mansion".equals(id)) return "Moonlit Mansion";
        if ("neon-plaza".equals(id)) return "Neon Plaza";
        return "Lobby Robad";
    }

    private void buildJoiningOverlay() {
        joiningOverlay = new FrameLayout(this);
        joiningOverlay.setClickable(true);
        joiningOverlay.setFocusable(true);
        joiningOverlay.setBackgroundColor(0xFF0C111A);

        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setGravity(Gravity.CENTER_HORIZONTAL);
        content.setPadding(dp(28), dp(24), dp(28), dp(24));

        int thumbnailRes = getIntent().getIntExtra("game_thumbnail_res", R.drawable.classic_town_scene);
        // The reference loader uses a small stack of tilted thumbnail cards,
        // not a full 360-degree flip. Two thin outline cards sit behind the game image.
        FrameLayout thumbnailCard = new FrameLayout(this);
        thumbnailCard.setBackgroundColor(Color.TRANSPARENT);

        View backCard = new View(this);
        backCard.setBackground(rounded(Color.TRANSPARENT, 0xFF627087));
        backCard.setAlpha(0.68f);
        backCard.setRotation(11f);
        FrameLayout.LayoutParams backCardParams = new FrameLayout.LayoutParams(dp(112), dp(82), Gravity.CENTER);
        thumbnailCard.addView(backCard, backCardParams);

        View middleCard = new View(this);
        middleCard.setBackground(rounded(Color.TRANSPARENT, 0xFF778397));
        middleCard.setAlpha(0.56f);
        middleCard.setRotation(-9f);
        FrameLayout.LayoutParams middleCardParams = new FrameLayout.LayoutParams(dp(112), dp(82), Gravity.CENTER);
        thumbnailCard.addView(middleCard, middleCardParams);

        joiningThumbnail = new ImageView(this);
        try {
            joiningThumbnail.setImageResource(thumbnailRes);
        } catch (RuntimeException invalidResource) {
            joiningThumbnail.setImageResource(R.drawable.classic_town_scene);
        }
        joiningThumbnail.setScaleType(ImageView.ScaleType.CENTER_CROP);
        joiningThumbnail.setBackground(rounded(0xFF101722, 0xFF101722));
        joiningThumbnail.setClipToOutline(true);
        joiningThumbnail.setRotation(-9f);
        joiningThumbnail.setCameraDistance(dp(1800));
        FrameLayout.LayoutParams thumbnailParams = new FrameLayout.LayoutParams(dp(108), dp(80), Gravity.CENTER);
        thumbnailCard.addView(joiningThumbnail, thumbnailParams);

        thumbnailCard.setCameraDistance(dp(1800));
        LinearLayout.LayoutParams thumbnailCardParams = new LinearLayout.LayoutParams(dp(136), dp(102));
        thumbnailCardParams.topMargin = dp(24);
        content.addView(thumbnailCard, thumbnailCardParams);

        // A slow side-to-side yaw gives the image a gentle 3D rocking motion.
        joiningThumbnailSpin = ObjectAnimator.ofFloat(joiningThumbnail, View.ROTATION_Y, -9f, 9f);
        joiningThumbnailSpin.setDuration(1900L);
        joiningThumbnailSpin.setInterpolator(new AccelerateDecelerateInterpolator());
        joiningThumbnailSpin.setRepeatCount(ValueAnimator.INFINITE);
        joiningThumbnailSpin.setRepeatMode(ValueAnimator.REVERSE);
        joiningThumbnailSpin.start();

        String gameTitle = getIntent().getStringExtra("game_title");
        if (gameTitle == null || gameTitle.trim().isEmpty()) gameTitle = "Robad";
        TextView title = new TextView(this);
        title.setText(gameTitle);
        title.setTextColor(Color.WHITE);
        title.setTextSize(18);
        title.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        title.setGravity(Gravity.CENTER);
        title.setMaxLines(2);
        title.setPadding(dp(8), dp(20), dp(8), 0);
        content.addView(title, new LinearLayout.LayoutParams(-1, -2));

        joiningStatusText = new TextView(this);
        joiningStatusText.setText(joiningStages[0]);
        joiningStatusText.setTextColor(0xFF77879C);
        joiningStatusText.setTextSize(12);
        joiningStatusText.setGravity(Gravity.CENTER);
        joiningStatusText.setPadding(dp(4), dp(2), dp(4), dp(12));
        content.addView(joiningStatusText, new LinearLayout.LayoutParams(-1, -2));

        FrameLayout.LayoutParams contentParams = new FrameLayout.LayoutParams(-1, -2, Gravity.CENTER);
        joiningOverlay.addView(content, contentParams);

        // The source video keeps the join caption and a hairline progress bar
        // near the bottom edge, away from the floating thumbnail and title.
        waitingServerText = new TextView(this);
        waitingServerText.setText("Joining server");
        waitingServerText.setTextColor(0xFF78808D);
        waitingServerText.setTextSize(10);
        waitingServerText.setGravity(Gravity.CENTER);
        FrameLayout.LayoutParams waitingParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(24), Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
        waitingParams.bottomMargin = dp(7);
        joiningOverlay.addView(waitingServerText, waitingParams);

        JoinProgressView progress = new JoinProgressView(this);
        FrameLayout.LayoutParams progressParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(2), Gravity.BOTTOM);
        joiningOverlay.addView(progress, progressParams);

        // A separate window keeps the loader above NativeActivity's EGL surface.
        joiningDialog = new Dialog(this);
        joiningDialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        joiningDialog.setContentView(joiningOverlay);
        joiningDialog.setCancelable(false);
        joiningDialog.setCanceledOnTouchOutside(false);
        joiningDialog.show();
        Window joinWindow = joiningDialog.getWindow();
        if (joinWindow != null) {
            joinWindow.setBackgroundDrawable(new ColorDrawable(0xFF0C111A));
            joinWindow.clearFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);
            joinWindow.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN);
            joinWindow.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
            joinWindow.setGravity(Gravity.FILL);
            joinWindow.getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
        }
        joiningStatusIndex = 0;
        ui.removeCallbacks(joiningStatusCycle);
        ui.postDelayed(joiningStatusCycle, 1250L);
    }

    private void stopJoinThumbnailAnimation() {
        if (joiningThumbnailSpin != null) {
            joiningThumbnailSpin.cancel();
            joiningThumbnailSpin = null;
        }
        if (joiningThumbnail != null) {
            joiningThumbnail.setRotationY(0f);
            joiningThumbnail.setRotation(-9f);
            joiningThumbnail = null;
        }
    }

    /** Publish native game presence; stale entries expire when this client stops heartbeating. */
    private void reportGamePresence(boolean playing) {
        if (presenceApiBase == null || presenceApiToken == null) return;
        final String base = presenceApiBase;
        final String token = presenceApiToken;
        final String gameId = playing && presenceGameId != null ? presenceGameId : "";
        final String gameTitle = presenceGameTitle == null ? "Partida" : presenceGameTitle;
        try {
            presenceIo.execute(() -> {
                try {
                    JSONObject body = new JSONObject();
                    body.put("gameId", gameId);
                    if (playing) body.put("gameTitle", gameTitle);
                    RobadApiClient.request(base, "/api/me/presence", "POST", body, token);
                } catch (Exception error) {
                    Log.w("RobadPresence", "No se pudo actualizar la presencia del jugador", error);
                }
            });
        } catch (java.util.concurrent.RejectedExecutionException ignored) { }
    }

    /** Updates the join card with a real connection or world-loading stage. */
    public void onGameLoadingStatus(String status) {
        ui.post(() -> {
            if (joiningOverlay == null || joiningStatusText == null) return;
            ui.removeCallbacks(joiningStatusCycle);
            if (status != null && !status.trim().isEmpty()) joiningStatusText.setText(status);
        });
    }

    /** Fade the server-wait message away as soon as Termux acknowledges the world request. */
    public void onGameServerResponded() {
        ui.post(() -> {
            TextView waiting = waitingServerText;
            if (waiting == null || waiting.getVisibility() != View.VISIBLE) return;
            waiting.animate().cancel();
            waiting.animate()
                    .alpha(0f)
                    .setDuration(480L)
                    .withEndAction(() -> waiting.setVisibility(View.GONE))
                    .start();
        });
    }

    /** Called by native C++ after EGL, world setup and the initial join period are ready. */
    public void onGameReady() {
        ui.post(() -> {
            if (joiningOverlay == null) return;
            long elapsed = SystemClock.uptimeMillis() - joiningStartedAt;
            long minimumDisplay = 2100L;
            long delay = Math.max(0L, minimumDisplay - elapsed);
            ui.postDelayed(() -> {
                if (joiningOverlay != null) {
                    ui.removeCallbacks(joiningStatusCycle);
                    stopJoinThumbnailAnimation();
                    if (joiningDialog != null && joiningDialog.isShowing()) {
                        joiningDialog.dismiss();
                    }
                    joiningDialog = null;
                    joiningOverlay = null;
                    joiningStatusText = null;
                    waitingServerText = null;
                }
            }, delay);
        });
    }

    /** Reports a missing or invalid world without leaving the loading screen stuck. */
    public void onGameWorldError(String detail) {
        ui.post(() -> {
            if (isFinishing()) return;
            ui.removeCallbacks(joiningStatusCycle);
            stopJoinThumbnailAnimation();
            if (joiningDialog != null && joiningDialog.isShowing()) joiningDialog.dismiss();
            joiningDialog = null;
            joiningOverlay = null;
            joiningStatusText = null;
            waitingServerText = null;
            String message = (detail == null || detail.trim().isEmpty())
                    ? "No se pudo cargar el mundo seleccionado."
                    : detail;
            new AlertDialog.Builder(this)
                    .setTitle("No se pudo cargar el juego")
                    .setMessage(message + "\n\nVuelve al menú y revisa que Robad Studio haya sincronizado este mundo.")
                    .setCancelable(false)
                    .setPositiveButton("Volver al menú", (dialog, which) -> finish())
                    .show();
        });
    }

    /** Slim animated loading bar matching the Robad join screen. */
    private final class JoinProgressView extends View {
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final long startTime = SystemClock.uptimeMillis();
        private final RectF track = new RectF();
        private final RectF active = new RectF();

        JoinProgressView(android.content.Context context) {
            super(context);
            setLayerType(View.LAYER_TYPE_HARDWARE, null);
        }

        @Override protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            float width = getWidth();
            float height = getHeight();
            if (width <= 0f || height <= 0f) return;
            track.set(0f, 0f, width, height);
            paint.setStyle(Paint.Style.FILL);
            paint.setColor(0xFF344154);
            canvas.drawRoundRect(track, height / 2f, height / 2f, paint);

            float segmentWidth = width * 0.28f;
            float phase = ((SystemClock.uptimeMillis() - startTime) % 1150L) / 1150f;
            float travel = width - segmentWidth;
            float x = (phase < 0.5f ? phase * 2f : (1f - phase) * 2f) * travel;
            active.set(x, 0f, x + segmentWidth, height);
            paint.setColor(0xFF77B8FF);
            canvas.drawRoundRect(active, height / 2f, height / 2f, paint);
            postInvalidateDelayed(16L);
        }
    }


    /** Shows a recoverable message when the device cannot initialize GLES/EGL. */
    public void onGameRendererError(String detail) {
        ui.post(() -> {
            if (rendererErrorShown || isFinishing()) return;
            rendererErrorShown = true;
            ui.removeCallbacks(joiningStatusCycle);
            stopJoinThumbnailAnimation();
            if (joiningDialog != null && joiningDialog.isShowing()) joiningDialog.dismiss();
            joiningDialog = null;
            joiningOverlay = null;
            joiningStatusText = null;
            waitingServerText = null;
            String message = (detail == null || detail.trim().isEmpty())
                    ? "El motor gráfico no pudo iniciar en este dispositivo."
                    : detail;
            new AlertDialog.Builder(this)
                    .setTitle("No se pudo iniciar el juego")
                    .setMessage(message + "\n\nPuedes volver al menú e intentarlo otra vez.")
                    .setCancelable(false)
                    .setPositiveButton("Volver al menú", (dialog, which) -> finish())
                    .show();
        });
    }

    public void requestChatInput() {
        ui.post(() -> {
            EditText input = new EditText(this);
            input.setSingleLine(true);
            input.setTextColor(Color.WHITE);
            input.setHintTextColor(0xFF9AAFC3);
            input.setHint("Escribe un mensaje...");
            input.setMaxLines(1);
            input.setBackground(rounded(0xFF1D2C40, 0xFF4A719A));
            input.setPadding(dp(12), dp(8), dp(12), dp(8));
            new AlertDialog.Builder(this)
                    .setTitle("Chat del juego")
                    .setView(input)
                    .setNegativeButton("Cancelar", null)
                    .setPositiveButton("Enviar", (dialog, which) -> {
                        String message = input.getText().toString().trim();
                        if (!message.isEmpty()) {
                            try {
                                nativeSendChat(message);
                            } catch (UnsatisfiedLinkError | RuntimeException nativeError) {
                                Log.e("FlingGame", "Chat bridge unavailable", nativeError);
                            }
                        }
                    })
                    .show();
        });
    }

    @Override
    protected void onDestroy() {
        ui.removeCallbacks(joiningStatusCycle);
        stopJoinThumbnailAnimation();
        ui.removeCallbacks(presenceHeartbeat);
        reportGamePresence(false);
        presenceIo.shutdown();
        if (joiningDialog != null && joiningDialog.isShowing()) joiningDialog.dismiss();
        joiningDialog = null;
        joiningOverlay = null;
        joiningStatusText = null;
        waitingServerText = null;
        super.onDestroy();
    }

    public void showChatMessage(String message) {
        if (message == null || message.trim().isEmpty()) return;
        ui.post(() -> {
            chatLines.addLast(message);
            while (chatLines.size() > 6) chatLines.removeFirst();
            StringBuilder text = new StringBuilder();
            for (String line : chatLines) {
                if (text.length() > 0) text.append('\n');
                text.append(line);
            }
            chatPanel.setText(text.toString());
            chatPanel.setVisibility(View.VISIBLE);
        });
    }
}
