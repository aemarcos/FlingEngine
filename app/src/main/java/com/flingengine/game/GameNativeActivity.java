package com.flingengine.game;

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
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.util.ArrayDeque;

/** Native C++ game activity with a full-screen, classic-style join overlay and chat UI. */
public class GameNativeActivity extends NativeActivity {
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final ArrayDeque<String> chatLines = new ArrayDeque<>();
    private TextView chatPanel;
    private FrameLayout overlayRoot;
    private FrameLayout joiningOverlay;
    private Dialog joiningDialog;
    private long joiningStartedAt;
    private TextView joiningStatusText;
    private TextView waitingServerText;
    private JoinCornerLogoView joiningCornerLogo;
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

    private static native void nativeSendChat(String message);
    private static native void nativeSetFaceBitmap(Bitmap bitmap);

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        hideSystemBars();
        joiningStartedAt = SystemClock.uptimeMillis();
        buildOverlay();
        buildJoiningOverlay();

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
    }

    private void buildJoiningOverlay() {
        joiningOverlay = new FrameLayout(this);
        joiningOverlay.setClickable(true);
        joiningOverlay.setFocusable(true);
        joiningOverlay.setBackgroundColor(Color.WHITE);

        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setGravity(Gravity.CENTER_HORIZONTAL);
        content.setPadding(dp(20), dp(16), dp(20), dp(16));

        LinearLayout brand = new LinearLayout(this);
        brand.setOrientation(LinearLayout.HORIZONTAL);
        brand.setGravity(Gravity.CENTER_VERTICAL);
        ImageView brandLogo = new ImageView(this);
        brandLogo.setImageResource(R.drawable.robad_logo);
        brandLogo.setScaleType(ImageView.ScaleType.FIT_CENTER);
        brand.addView(brandLogo, new LinearLayout.LayoutParams(dp(48), dp(48)));
        TextView brandName = new TextView(this);
        brandName.setText("Robad");
        brandName.setTextColor(0xFF111111);
        brandName.setTextSize(25);
        brandName.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        LinearLayout.LayoutParams brandNameParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        brandNameParams.leftMargin = dp(9);
        brand.addView(brandName, brandNameParams);
        content.addView(brand, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        TextView loadingLabel = new TextView(this);
        loadingLabel.setText("LOADING");
        loadingLabel.setTextColor(0xFF111111);
        loadingLabel.setTextSize(25);
        loadingLabel.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        loadingLabel.setGravity(Gravity.CENTER);
        content.addView(loadingLabel, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        int thumbnailRes = getIntent().getIntExtra("game_thumbnail_res", R.drawable.classic_town_scene);
        ImageView thumbnail = new ImageView(this);
        try {
            thumbnail.setImageResource(thumbnailRes);
        } catch (RuntimeException invalidResource) {
            thumbnail.setImageResource(R.drawable.classic_town_scene);
        }
        thumbnail.setScaleType(ImageView.ScaleType.CENTER_CROP);
        thumbnail.setBackground(rounded(0xFFFFFFFF, 0xFFB8B8B8));
        thumbnail.setClipToOutline(true);
        int availableWidth = Math.max(dp(190), Math.min(dp(360),
                getResources().getDisplayMetrics().widthPixels - dp(72)));
        int imageWidth = Math.min(dp(360), availableWidth);
        int imageHeight = Math.round(imageWidth * 9f / 16f);
        LinearLayout.LayoutParams imageParams = new LinearLayout.LayoutParams(imageWidth, imageHeight);
        imageParams.topMargin = dp(12);
        content.addView(thumbnail, imageParams);

        String gameTitle = getIntent().getStringExtra("game_title");
        if (gameTitle == null || gameTitle.trim().isEmpty()) gameTitle = "Partida FlingEngine";
        TextView title = new TextView(this);
        title.setText(gameTitle);
        title.setTextColor(0xFF171717);
        title.setTextSize(19);
        title.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        title.setGravity(Gravity.CENTER);
        title.setMaxLines(2);
        title.setPadding(dp(8), dp(11), dp(8), 0);
        content.addView(title, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        joiningStatusText = new TextView(this);
        joiningStatusText.setText(joiningStages[0]);
        joiningStatusText.setTextColor(0xFF646464);
        joiningStatusText.setTextSize(13);
        joiningStatusText.setGravity(Gravity.CENTER);
        joiningStatusText.setPadding(0, dp(8), 0, dp(10));
        content.addView(joiningStatusText, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        JoinProgressView progress = new JoinProgressView(this);
        LinearLayout.LayoutParams progressParams = new LinearLayout.LayoutParams(dp(240), dp(5));
        content.addView(progress, progressParams);

        waitingServerText = new TextView(this);
        waitingServerText.setText("Waiting for the server to respond");
        waitingServerText.setTextColor(0xFF777777);
        waitingServerText.setTextSize(13);
        waitingServerText.setGravity(Gravity.CENTER);
        waitingServerText.setPadding(0, dp(11), 0, 0);
        waitingServerText.setAlpha(1f);
        waitingServerText.setVisibility(View.VISIBLE);
        content.addView(waitingServerText, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        // A compact card keeps the game thumbnail and title centered, while the
        // Robad cube sits in the card's lower-right corner like the classic join UI.
        FrameLayout loadingCard = new FrameLayout(this);
        loadingCard.setBackground(rounded(Color.WHITE, 0xFFE0E0E0));
        content.setPadding(dp(20), dp(16), dp(20), dp(64));
        FrameLayout.LayoutParams columnParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        loadingCard.addView(content, columnParams);

        joiningCornerLogo = new JoinCornerLogoView(this);
        joiningCornerLogo.setContentDescription("Logo de Robad girando");
        FrameLayout.LayoutParams cornerLogoParams = new FrameLayout.LayoutParams(
                dp(54), dp(54), Gravity.BOTTOM | Gravity.RIGHT);
        cornerLogoParams.rightMargin = dp(12);
        cornerLogoParams.bottomMargin = dp(7);
        loadingCard.addView(joiningCornerLogo, cornerLogoParams);

        int cardWidth = Math.min(dp(420),
                Math.max(dp(220), getResources().getDisplayMetrics().widthPixels - dp(32)));
        FrameLayout.LayoutParams cardParams = new FrameLayout.LayoutParams(
                cardWidth, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER);
        joiningOverlay.addView(loadingCard, cardParams);

        // NativeActivity's EGL/ANativeWindow surface can cover ordinary content
        // views added with addContentView(). A dedicated Dialog owns a separate
        // Android window, so the join screen is reliably composited above the
        // native game surface while the renderer initializes.
        joiningDialog = new Dialog(this);
        joiningDialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        joiningDialog.setContentView(joiningOverlay);
        joiningDialog.setCancelable(false);
        joiningDialog.setCanceledOnTouchOutside(false);
        joiningDialog.show();
        Window joinWindow = joiningDialog.getWindow();
        if (joinWindow != null) {
            joinWindow.setBackgroundDrawable(new ColorDrawable(Color.WHITE));
            joinWindow.clearFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);
            joinWindow.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                    | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN);
            joinWindow.setLayout(ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT);
            joinWindow.setGravity(Gravity.FILL);
            joinWindow.getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
        }
        joiningStatusIndex = 0;
        ui.removeCallbacks(joiningStatusCycle);
        ui.postDelayed(joiningStatusCycle, 1250L);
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
                    if (joiningCornerLogo != null) joiningCornerLogo.stopAnimation();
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
            if (joiningCornerLogo != null) joiningCornerLogo.stopAnimation();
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

    /**
     * Rotates the complete Robad logo bitmap in the lower-right corner.
     * It spins once, pauses, spins a second time, pauses, and repeats until
     * the selected world is ready.
     */
    private final class JoinCornerLogoView extends View {
        private final Paint logoPaint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        private final RectF logoBounds = new RectF();
        private final long startTime = SystemClock.uptimeMillis();
        private final Bitmap logoBitmap;
        private boolean running = true;

        JoinCornerLogoView(android.content.Context context) {
            super(context);
            setLayerType(View.LAYER_TYPE_HARDWARE, null);
            BitmapFactory.Options options = new BitmapFactory.Options();
            options.inPreferredConfig = Bitmap.Config.ARGB_8888;
            options.inSampleSize = 8;
            logoBitmap = BitmapFactory.decodeResource(getResources(), R.drawable.robad_logo, options);
        }

        private float easeInOut(float progress) {
            // Quintic smootherstep gives zero velocity and acceleration at
            // both ends, so each stop feels gradual rather than abrupt.
            float p = Math.max(0f, Math.min(1f, progress));
            return p * p * p * (p * (p * 6f - 15f) + 10f);
        }

        private float rotationForElapsed(long elapsed) {
            // Slow full turns with a deliberate pause between them.
            long phase = elapsed % 5000L;
            if (phase < 1600L) return 360f * easeInOut(phase / 1600f);
            if (phase < 2450L) return 360f;
            if (phase < 4050L) return 360f + 360f * easeInOut((phase - 2450L) / 1600f);
            return 720f;
        }

        @Override protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            if (logoBitmap == null || logoBitmap.isRecycled()) return;
            float size = Math.min(getWidth(), getHeight()) - dp(4);
            if (size <= 0f) return;

            float cx = getWidth() * 0.5f;
            float cy = getHeight() * 0.5f;
            logoBounds.set(cx - size * 0.5f, cy - size * 0.5f,
                    cx + size * 0.5f, cy + size * 0.5f);

            // Rotate the supplied Robad logo as one complete image. No cube is
            // drawn over it and no part of the mark is left stationary.
            canvas.save();
            canvas.rotate(rotationForElapsed(SystemClock.uptimeMillis() - startTime), cx, cy);
            canvas.drawBitmap(logoBitmap, null, logoBounds, logoPaint);
            canvas.restore();

            if (running) postInvalidateDelayed(24L);
        }

        void stopAnimation() {
            running = false;
            invalidate();
        }

        @Override protected void onDetachedFromWindow() {
            running = false;
            if (logoBitmap != null && !logoBitmap.isRecycled()) logoBitmap.recycle();
            super.onDetachedFromWindow();
        }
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
            paint.setColor(0xFFE5E5E5);
            canvas.drawRoundRect(track, height / 2f, height / 2f, paint);

            float segmentWidth = width * 0.28f;
            float phase = ((SystemClock.uptimeMillis() - startTime) % 1150L) / 1150f;
            float travel = width - segmentWidth;
            float x = (phase < 0.5f ? phase * 2f : (1f - phase) * 2f) * travel;
            active.set(x, 0f, x + segmentWidth, height);
            paint.setColor(0xFF111111);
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
            if (joiningCornerLogo != null) joiningCornerLogo.stopAnimation();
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
        if (joiningCornerLogo != null) joiningCornerLogo.stopAnimation();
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
