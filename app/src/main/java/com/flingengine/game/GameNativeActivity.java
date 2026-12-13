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
import android.content.Intent;
import android.util.Log;
import java.io.IOException;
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
    private TlsTcpBridge publicTlsBridge;
    private String publicTlsBridgeError;

    private static native void nativeSendChat(String message);
    private static native void nativeSetFaceBitmap(Bitmap bitmap);

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        preparePublicGameTransport();
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (publicTlsBridgeError != null) {
            ui.post(() -> new AlertDialog.Builder(this)
                    .setTitle("No se pudo preparar la conexión segura")
                    .setMessage(publicTlsBridgeError)
                    .setPositiveButton("Volver", (dialog, which) -> finish())
                    .setCancelable(false)
                    .show());
        }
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

    /**
     * C++ continues using the current framed TCP protocol; this loopback relay
     * wraps public game traffic in certificate-verified TLS.
     */
    private void preparePublicGameTransport() {
        Intent launch = getIntent();
        if (launch == null) return;
        String host = launch.getStringExtra("server_host");
        int port = launch.getIntExtra("server_port", 7777);
        if (!NetBridge.requiresTls(host)) return;
        try {
            publicTlsBridge = new TlsTcpBridge(host, port);
            int localPort = publicTlsBridge.start();
            launch.putExtra("server_host", "127.0.0.1");
            launch.putExtra("server_port", localPort);
            setIntent(launch);
        } catch (IOException | IllegalArgumentException error) {
            publicTlsBridgeError = "No se pudo iniciar el puente TLS local: " + error.getMessage()
                    + "\n\nComprueba el dominio, el certificado TLS del servidor y vuelve a intentarlo.";
            launch.putExtra("server_host", "127.0.0.1");
            launch.putExtra("server_port", 1);
            setIntent(launch);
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

        JoinSpinnerView spinner = new JoinSpinnerView(this);
        LinearLayout.LayoutParams spinnerParams = new LinearLayout.LayoutParams(dp(58), dp(58));
        spinnerParams.topMargin = dp(13);
        spinnerParams.bottomMargin = dp(8);
        content.addView(spinner, spinnerParams);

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
        int availableWidth = Math.max(dp(190), getResources().getDisplayMetrics().widthPixels - dp(48));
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

        FrameLayout.LayoutParams contentParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER);
        joiningOverlay.addView(content, contentParams);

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
                    if (joiningDialog != null && joiningDialog.isShowing()) {
                        joiningDialog.dismiss();
                    }
                    joiningDialog = null;
                    joiningOverlay = null;
                    joiningStatusText = null;
                }
            }, delay);
        });
    }

    /** Reports a missing or invalid world without leaving the loading screen stuck. */
    public void onGameWorldError(String detail) {
        ui.post(() -> {
            if (isFinishing()) return;
            ui.removeCallbacks(joiningStatusCycle);
            if (joiningDialog != null && joiningDialog.isShowing()) joiningDialog.dismiss();
            joiningDialog = null;
            joiningOverlay = null;
            joiningStatusText = null;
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

    private final class JoinSpinnerView extends View {
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final float squareSize = dp(20);
        private final float corner = dp(3);
        private final RectF square = new RectF();
        private final long startTime = SystemClock.uptimeMillis();

        JoinSpinnerView(android.content.Context context) {
            super(context);
            setLayerType(View.LAYER_TYPE_HARDWARE, null);
        }

        @Override protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            long elapsed = (SystemClock.uptimeMillis() - startTime) % 900L;
            // Keep the classic outlined square rotating continuously while the world loads.
            float angle = (elapsed / 900f) * 360f;
            float cx = getWidth() * 0.5f;
            float cy = getHeight() * 0.5f;
            canvas.save();
            canvas.rotate(angle, cx, cy);
            square.set(cx - squareSize, cy - squareSize, cx + squareSize, cy + squareSize);
            paint.setColor(0xFF111111);
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeWidth(dp(4));
            canvas.drawRoundRect(square, corner, corner, paint);
            paint.setStyle(Paint.Style.FILL);
            canvas.drawCircle(cx, cy, dp(3), paint);
            canvas.restore();
            postInvalidateDelayed(16L);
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
        if (publicTlsBridge != null) {
            publicTlsBridge.close();
            publicTlsBridge = null;
        }
        ui.removeCallbacks(joiningStatusCycle);
        if (joiningDialog != null && joiningDialog.isShowing()) joiningDialog.dismiss();
        joiningDialog = null;
        joiningOverlay = null;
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
