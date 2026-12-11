package com.flingengine.game;

import android.app.AlertDialog;
import android.app.NativeActivity;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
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
    private long joiningStartedAt;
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
        GradientDrawable background = new GradientDrawable(
                GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{0xFF152235, 0xFF090F18});
        joiningOverlay.setBackground(background);

        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setGravity(Gravity.CENTER_HORIZONTAL);
        content.setPadding(dp(22), dp(18), dp(22), dp(18));

        JoinSpinnerView spinner = new JoinSpinnerView(this);
        LinearLayout.LayoutParams spinnerParams = new LinearLayout.LayoutParams(dp(66), dp(66));
        spinnerParams.bottomMargin = dp(20);
        content.addView(spinner, spinnerParams);

        int thumbnailRes = getIntent().getIntExtra("game_thumbnail_res", R.drawable.classic_town_scene);
        ImageView thumbnail = new ImageView(this);
        try {
            thumbnail.setImageResource(thumbnailRes);
        } catch (RuntimeException invalidResource) {
            thumbnail.setImageResource(R.drawable.classic_town_scene);
        }
        thumbnail.setScaleType(ImageView.ScaleType.CENTER_CROP);
        thumbnail.setBackground(rounded(0xFF253B54, 0xFF6686A8));
        thumbnail.setClipToOutline(true);
        int availableWidth = getResources().getDisplayMetrics().widthPixels - dp(48);
        int imageWidth = Math.max(dp(220), Math.min(dp(390), availableWidth));
        int imageHeight = Math.round(imageWidth * 9f / 16f);
        LinearLayout.LayoutParams imageParams = new LinearLayout.LayoutParams(imageWidth, imageHeight);
        content.addView(thumbnail, imageParams);

        String gameTitle = getIntent().getStringExtra("game_title");
        if (gameTitle == null || gameTitle.trim().isEmpty()) gameTitle = "Partida FlingEngine";
        TextView title = new TextView(this);
        title.setText(gameTitle);
        title.setTextColor(Color.WHITE);
        title.setTextSize(20);
        title.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        title.setGravity(Gravity.CENTER);
        title.setMaxLines(2);
        title.setPadding(dp(8), dp(13), dp(8), 0);
        content.addView(title, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        TextView status = new TextView(this);
        status.setText("Uniéndote a la partida...");
        status.setTextColor(0xFFB7C8DA);
        status.setTextSize(13);
        status.setGravity(Gravity.CENTER);
        status.setPadding(0, dp(8), 0, 0);
        content.addView(status, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        FrameLayout.LayoutParams contentParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER);
        joiningOverlay.addView(content, contentParams);
        addContentView(joiningOverlay, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        joiningOverlay.bringToFront();
    }

    /** Called by native C++ after EGL, world setup and the initial join period are ready. */
    public void onGameReady() {
        ui.post(() -> {
            if (joiningOverlay == null) return;
            long elapsed = SystemClock.uptimeMillis() - joiningStartedAt;
            long minimumDisplay = 1850L;
            long delay = Math.max(0L, minimumDisplay - elapsed);
            ui.postDelayed(() -> {
                if (joiningOverlay != null) {
                    ViewGroup parent = (ViewGroup) joiningOverlay.getParent();
                    if (parent != null) parent.removeView(joiningOverlay);
                    joiningOverlay = null;
                }
            }, delay);
        });
    }

    private final class JoinSpinnerView extends View {
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final float squareSize = dp(29);
        private final float corner = dp(3);
        private final RectF square = new RectF();
        private final long startTime = SystemClock.uptimeMillis();

        JoinSpinnerView(android.content.Context context) {
            super(context);
            setLayerType(View.LAYER_TYPE_HARDWARE, null);
        }

        @Override protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            long elapsed = (SystemClock.uptimeMillis() - startTime) % 1080L;
            float spinPhase = Math.min(1f, elapsed / 680f);
            // Rotate one full turn, pause briefly, then repeat like the classic join spinner.
            float eased = 1f - (float) Math.pow(1f - spinPhase, 3.0);
            float angle = elapsed < 680L ? eased * 360f : 360f;
            float cx = getWidth() * 0.5f;
            float cy = getHeight() * 0.5f;
            canvas.save();
            canvas.rotate(angle, cx, cy);
            square.set(cx - squareSize, cy - squareSize, cx + squareSize, cy + squareSize);
            paint.setColor(0xFFF4F7FB);
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeWidth(dp(4));
            canvas.drawRoundRect(square, corner, corner, paint);
            paint.setStyle(Paint.Style.FILL);
            canvas.drawCircle(cx, cy, dp(3), paint);
            canvas.restore();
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
