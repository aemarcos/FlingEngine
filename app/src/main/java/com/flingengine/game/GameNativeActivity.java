package com.flingengine.game;

import android.app.AlertDialog;
import android.app.NativeActivity;
import android.graphics.Color;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import java.util.ArrayDeque;

/** Android overlay for the native game: join transition and in-game chat UI. */
public class GameNativeActivity extends NativeActivity {
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final ArrayDeque<String> chatLines = new ArrayDeque<>();
    private TextView chatPanel;
    private FrameLayout overlayRoot;

    private static native void nativeSendChat(String message);
    private static native void nativeSetFaceBitmap(Bitmap bitmap);

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        buildOverlay();
        BitmapFactory.Options faceOptions = new BitmapFactory.Options();
        faceOptions.inPreferredConfig = Bitmap.Config.ARGB_8888;
        Bitmap face = BitmapFactory.decodeResource(getResources(), R.drawable.noob_face_2d, faceOptions);
        if (face != null) {
            nativeSetFaceBitmap(face);
            face.recycle();
        }
        playJoinTransition();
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

    private void playJoinTransition() {
        FrameLayout card = new FrameLayout(this);
        card.setBackground(rounded(0xE6152639, 0xAA75B9F5));
        card.setPadding(dp(24), dp(18), dp(24), dp(18));
        card.setAlpha(0f);
        card.setScaleX(0.88f);
        card.setScaleY(0.88f);

        TextView title = new TextView(this);
        title.setText("ENTRANDO AL JUEGO");
        title.setTextColor(Color.WHITE);
        title.setTextSize(17);
        title.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        title.setGravity(Gravity.CENTER);
        FrameLayout.LayoutParams titleParams = new FrameLayout.LayoutParams(-1, -2,
                Gravity.TOP | Gravity.CENTER_HORIZONTAL);
        card.addView(title, titleParams);

        ProgressBar progress = new ProgressBar(this);
        FrameLayout.LayoutParams progressParams = new FrameLayout.LayoutParams(dp(34), dp(34),
                Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
        progressParams.topMargin = dp(14);
        card.addView(progress, progressParams);

        FrameLayout.LayoutParams cardParams = new FrameLayout.LayoutParams(dp(290), dp(116),
                Gravity.CENTER);
        overlayRoot.addView(card, cardParams);
        card.animate().alpha(1f).scaleX(1f).scaleY(1f).setDuration(260).start();
        ui.postDelayed(() -> title.setText("¡ENTRASTE AL JUEGO!"), 850);
        ui.postDelayed(() -> card.animate().alpha(0f).scaleX(1.06f).scaleY(1.06f)
                .setDuration(360).withEndAction(() -> overlayRoot.removeView(card)).start(), 1450);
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
                        if (!message.isEmpty()) nativeSendChat(message);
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
            chatPanel.animate().alpha(1f).setDuration(120).start();
        });
    }
}
