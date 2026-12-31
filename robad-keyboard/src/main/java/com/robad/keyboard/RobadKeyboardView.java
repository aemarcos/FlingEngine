package com.robad.keyboard;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.view.HapticFeedbackConstants;
import android.view.MotionEvent;
import android.view.View;

import java.util.ArrayList;
import java.util.List;

/** Original Robad key surface. It draws and handles its own keys; no keyboard SDK is used. */
final class RobadKeyboardView extends View {
    interface Listener {
        void onCharacter(String value);
        void onDelete();
        void onEnter();
        void onSpace();
        void onShift();
        void onSymbols();
        void onLanguageSwitch();
        void onTargetSwitch();
        void onTranslate();
        void onOpenSettings();
        void onInsertTranslation();
        void onCopyTranslation();
        void onCancelTranslation();
    }

    // Bright, high-contrast colors make the keys easier to read.
    private static final int NAVY = Color.rgb(7, 48, 68);
    private static final int PANEL = Color.rgb(218, 242, 247);
    private static final int KEY = Color.rgb(255, 255, 255);
    private static final int KEY_ALT = Color.rgb(181, 224, 235);
    private static final int CYAN = Color.rgb(0, 145, 168);
    private static final int WHITE = Color.rgb(7, 48, 68);
    private static final int MUTED = Color.rgb(48, 91, 108);
    private static final int KEY_SHADOW = Color.rgb(102, 163, 181);

    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final List<KeyHit> hits = new ArrayList<>();
    private final Listener listener;
    private final RectF settingsRect = new RectF();
    private final RectF targetRect = new RectF();
    private final RectF translateRect = new RectF();
    private final RectF insertRect = new RectF();
    private final RectF copyRect = new RectF();
    private final RectF cancelRect = new RectF();

    private boolean spanishLayout = true;
    private boolean symbols = false;
    private boolean shift = false;
    private boolean translationVisible = false;
    private String targetLanguage = "en";
    private String status = "LISTO";
    private String translatedText = "";
    private String pressedAction = null;

    RobadKeyboardView(Context context, Listener listener) {
        super(context);
        this.listener = listener;
        setFocusable(true);
        setFocusableInTouchMode(true);
        setContentDescription("Teclado Robad. Teclas grandes en español e inglés.");
        setLayerType(View.LAYER_TYPE_HARDWARE, null);
    }

    void setStatus(String value) {
        status = value == null ? "" : value;
        invalidate();
    }

    void setLayoutLanguage(boolean spanish) {
        spanishLayout = spanish;
        invalidate();
    }

    void setTargetLanguage(String language) {
        targetLanguage = language == null ? "en" : language;
        invalidate();
    }

    void setTranslationPreview(String value) {
        translatedText = value == null ? "" : value;
        translationVisible = !translatedText.isEmpty();
        status = translationVisible ? "TRADUCCIÓN LISTA" : "LISTO";
        invalidate();
    }

    void clearTranslationPreview() {
        translationVisible = false;
        translatedText = "";
        invalidate();
    }

    @Override protected void onMeasure(int widthMeasureSpec, int heightMeasureSpec) {
        int width = MeasureSpec.getSize(widthMeasureSpec);
        int height = dp(340);
        if (MeasureSpec.getMode(heightMeasureSpec) == MeasureSpec.EXACTLY) {
            height = MeasureSpec.getSize(heightMeasureSpec);
        }
        setMeasuredDimension(width, height);
    }

    @Override protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        float width = getWidth();
        float height = getHeight();
        if (width <= 0 || height <= 0) return;

        paint.setShader(new LinearGradient(0, 0, 0, height,
                new int[]{Color.rgb(226, 248, 250), Color.rgb(151, 214, 229)},
                null, Shader.TileMode.CLAMP));
        paint.setStyle(Paint.Style.FILL);
        canvas.drawRoundRect(0, 0, width, height, dp(18), dp(18), paint);
        paint.setShader(null);

        paint.setColor(Color.argb(125, 55, 128, 151));
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(dp(1));
        canvas.drawRoundRect(dp(1), dp(1), width - dp(1), height - dp(1), dp(18), dp(18), paint);
        paint.setStyle(Paint.Style.FILL);

        hits.clear();
        if (translationVisible) {
            drawTranslationToolbar(canvas, width);
        } else {
            drawToolbar(canvas, width);
        }
        if (!translationVisible && status.length() > 14) drawStatusBanner(canvas, width);
        drawKeyboardRows(canvas, width, height);
    }

    private void drawToolbar(Canvas canvas, float width) {
        float top = dp(8);
        float toolbarHeight = dp(48);
        RectF bar = new RectF(dp(9), top, width - dp(9), top + toolbarHeight);
        paint.setColor(Color.rgb(245, 253, 255));
        canvas.drawRoundRect(bar, dp(14), dp(14), paint);

        RectF logo = new RectF(dp(15), top + dp(7), dp(49), top + dp(41));
        paint.setColor(CYAN);
        canvas.drawRoundRect(logo, dp(11), dp(11), paint);
        drawCentered(canvas, "R", logo, sp(21), Color.WHITE, true);
        drawText(canvas, "Robad", dp(56), top + dp(29), sp(14), NAVY, true, Paint.Align.LEFT);

        // Keep the two most useful actions large and in the same place.
        targetRect.set(width - dp(158), top + dp(6), width - dp(88), top + dp(42));
        paint.setColor(KEY_ALT);
        canvas.drawRoundRect(targetRect, dp(11), dp(11), paint);
        drawCentered(canvas, "A " + targetLanguage.toUpperCase(), targetRect, sp(11), NAVY, true);

        translateRect.set(width - dp(81), top + dp(6), width - dp(13), top + dp(42));
        paint.setColor(CYAN);
        canvas.drawRoundRect(translateRect, dp(11), dp(11), paint);
        drawCentered(canvas, "Traducir", translateRect, sp(10), Color.WHITE, true);

        // The Robad mark remains the settings shortcut.
        settingsRect.set(logo);
        hits.add(new KeyHit(settingsRect, "settings"));
        hits.add(new KeyHit(targetRect, "target"));
        hits.add(new KeyHit(translateRect, "translate"));
    }

    private void drawStatusBanner(Canvas canvas, float width) {
        RectF banner = new RectF(dp(11), dp(61), width - dp(11), dp(87));
        boolean warning = status.toLowerCase().contains("nube") ||
                status.toLowerCase().contains("conectar");
        paint.setColor(warning ? Color.rgb(255, 232, 222) : Color.rgb(235, 251, 253));
        canvas.drawRoundRect(banner, dp(9), dp(9), paint);
        int textColor = warning ? Color.rgb(154, 55, 35) : Color.rgb(0, 105, 126);
        String visibleStatus = fitText(status, width - dp(28), sp(10));
        drawCentered(canvas, visibleStatus, banner, sp(10), textColor, true);
    }

    private void drawTranslationToolbar(Canvas canvas, float width) {
        float top = dp(8);
        RectF bar = new RectF(dp(9), top, width - dp(9), top + dp(56));
        paint.setColor(Color.rgb(245, 253, 255));
        canvas.drawRoundRect(bar, dp(14), dp(14), paint);

        drawText(canvas, "Texto traducido", dp(16), top + dp(21), sp(9), CYAN, true, Paint.Align.LEFT);
        String fitted = fitText(translatedText, width - dp(202), sp(12));
        drawText(canvas, fitted, dp(16), top + dp(43), sp(12), NAVY, false, Paint.Align.LEFT);

        cancelRect.set(width - dp(45), top + dp(8), width - dp(12), top + dp(48));
        copyRect.set(width - dp(109), top + dp(8), width - dp(51), top + dp(48));
        insertRect.set(width - dp(181), top + dp(8), width - dp(115), top + dp(48));

        drawActionChip(canvas, insertRect, "Insertar", CYAN, Color.WHITE);
        drawActionChip(canvas, copyRect, "Copiar", KEY_ALT, NAVY);
        drawActionChip(canvas, cancelRect, "×", KEY_ALT, NAVY);
        hits.add(new KeyHit(insertRect, "insert"));
        hits.add(new KeyHit(copyRect, "copy"));
        hits.add(new KeyHit(cancelRect, "cancel"));
    }

    private void drawKeyboardRows(Canvas canvas, float width, float height) {
        float side = dp(7);
        float gap = dp(6);
        float firstTop = translationVisible ? dp(72) : (status.length() > 14 ? dp(93) : dp(62));
        float bottom = height - dp(8);
        float availableHeight = bottom - firstTop;
        float rowGap = dp(6);
        float rowHeight = (availableHeight - rowGap * 3) / 4f;

        String[][] rows;
        if (symbols) {
            rows = new String[][]{
                    {"1","2","3","4","5","6","7","8","9","0"},
                    {"@","#","$","%","&","-","+","(",")","/"},
                    {"=","?","!",";",":","'","\"","⌫"},
                    {"ABC","Idioma",",","ESPACIO",".","↵"}
            };
        } else {
            rows = new String[][]{
                    {"Q","W","E","R","T","Y","U","I","O","P"},
                    spanishLayout
                            ? new String[]{"A","S","D","F","G","H","J","K","L","Ñ"}
                            : new String[]{"A","S","D","F","G","H","J","K","L"},
                    {"⇧","Z","X","C","V","B","N","M","⌫"},
                    {"?123","Idioma",",","ESPACIO",".","↵"}
            };
        }

        for (int row = 0; row < rows.length; row++) {
            float y = firstTop + row * (rowHeight + rowGap);
            drawRow(canvas, rows[row], row, side, y, width - side, rowHeight, gap);
        }
    }

    private void drawRow(Canvas canvas, String[] labels, int row, float left, float top,
                         float right, float height, float gap) {
        float available = right - left - gap * (labels.length - 1);
        float[] weights = weightsFor(row, labels);
        float totalWeight = 0;
        for (float weight : weights) totalWeight += weight;
        float x = left;
        for (int index = 0; index < labels.length; index++) {
            float keyWidth = available * weights[index] / totalWeight;
            RectF rect = new RectF(x, top, x + keyWidth, top + height);
            String label = labels[index];
            String action = actionFor(label);
            boolean special = action != null;
            int background = KEY;
            int foreground = WHITE;

            if ("enter".equals(action)) {
                background = CYAN;
                foreground = Color.WHITE;
            } else if ("shift".equals(action) || "delete".equals(action) ||
                    "symbols".equals(action) || "language".equals(action)) {
                background = KEY_ALT;
            } else if ("space".equals(action)) {
                background = Color.rgb(221, 243, 247);
            }
            if ("shift".equals(action) && shift) background = CYAN;
            if (action != null && action.equals(pressedAction)) {
                background = Color.rgb(135, 202, 216);
            }

            RectF shadow = new RectF(rect.left, rect.top + dp(2), rect.right, rect.bottom + dp(2));
            paint.setColor(KEY_SHADOW);
            canvas.drawRoundRect(shadow, dp(10), dp(10), paint);
            paint.setColor(background);
            canvas.drawRoundRect(rect, dp(10), dp(10), paint);
            paint.setColor(Color.argb(65, 33, 104, 126));
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeWidth(dp(0.8f));
            canvas.drawRoundRect(rect, dp(10), dp(10), paint);
            paint.setStyle(Paint.Style.FILL);

            String shown = label;
            float textSize = sp(21);
            if ("space".equals(action)) {
                shown = "Espacio";
                textSize = sp(14);
            } else if ("symbols".equals(action)) {
                textSize = sp(14);
            } else if ("language".equals(action)) {
                textSize = sp(12);
            } else if ("enter".equals(action)) {
                textSize = sp(21);
            } else if ("shift".equals(action) || "delete".equals(action)) {
                textSize = sp(20);
            } else if (label.length() > 1) {
                textSize = sp(14);
            }
            if (action == null && !symbols && !shift) shown = label.toLowerCase();
            drawCentered(canvas, shown, rect, textSize, foreground, true);

            hits.add(new KeyHit(rect, action == null ? "char:" + label : action));
            x += keyWidth + gap;
        }
    }

    private float[] weightsFor(int row, String[] labels) {
        float[] weights = new float[labels.length];
        for (int i = 0; i < labels.length; i++) weights[i] = 1f;
        if (row == 2 && labels.length > 2) {
            weights[0] = 1.3f;
            weights[labels.length - 1] = 1.3f;
        }
        if (row == 3) {
            for (int i = 0; i < labels.length; i++) {
                String action = actionFor(labels[i]);
                if ("symbols".equals(action)) weights[i] = 1.45f;
                else if ("language".equals(action)) weights[i] = 1.35f;
                else if ("space".equals(action)) weights[i] = 4.5f;
                else if ("enter".equals(action)) weights[i] = 1.25f;
                else weights[i] = 0.8f;
            }
        }
        return weights;
    }

    private String actionFor(String label) {
        if ("⇧".equals(label)) return "shift";
        if ("⌫".equals(label)) return "delete";
        if ("↵".equals(label)) return "enter";
        if ("ESPACIO".equals(label)) return "space";
        if ("?123".equals(label) || "ABC".equals(label)) return "symbols";
        if ("Idioma".equals(label)) return "language";
        return null;
    }

    private void drawActionChip(Canvas canvas, RectF rect, String label, int background, int foreground) {
        paint.setColor(background);
        canvas.drawRoundRect(rect, dp(8), dp(8), paint);
        drawCentered(canvas, label, rect, sp(10), foreground, true);
    }

    private String fitText(String text, float maxWidth, float textSize) {
        paint.setTextSize(textSize);
        paint.setTypeface(Typeface.create("sans-serif", Typeface.NORMAL));
        if (paint.measureText(text) <= maxWidth) return text;
        String shortened = text;
        while (shortened.length() > 1 && paint.measureText(shortened + "…") > maxWidth) {
            shortened = shortened.substring(0, shortened.length() - 1);
        }
        return shortened + "…";
    }

    private void drawCentered(Canvas canvas, String text, RectF rect, float size, int color, boolean bold) {
        paint.setShader(null);
        paint.setColor(color);
        paint.setTextSize(size);
        paint.setTypeface(Typeface.create("sans-serif", bold ? Typeface.BOLD : Typeface.NORMAL));
        paint.setTextAlign(Paint.Align.CENTER);
        Paint.FontMetrics metrics = paint.getFontMetrics();
        float baseline = rect.centerY() - (metrics.ascent + metrics.descent) / 2f;
        canvas.drawText(text, rect.centerX(), baseline, paint);
    }

    private void drawText(Canvas canvas, String text, float x, float baseline, float size,
                          int color, boolean bold, Paint.Align align) {
        paint.setShader(null);
        paint.setColor(color);
        paint.setTextSize(size);
        paint.setTypeface(Typeface.create("sans-serif", bold ? Typeface.BOLD : Typeface.NORMAL));
        paint.setTextAlign(align);
        canvas.drawText(text, x, baseline, paint);
    }

    @Override public boolean onTouchEvent(MotionEvent event) {
        float x = event.getX();
        float y = event.getY();
        if (event.getAction() == MotionEvent.ACTION_DOWN) {
            pressedAction = findAction(x, y);
            invalidate();
            return true;
        }
        if (event.getAction() == MotionEvent.ACTION_UP) {
            String action = findAction(x, y);
            if (action != null && action.equals(pressedAction)) {
                performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP);
                perform(action);
            }
            pressedAction = null;
            invalidate();
            return true;
        }
        if (event.getAction() == MotionEvent.ACTION_CANCEL) {
            pressedAction = null;
            invalidate();
            return true;
        }
        return true;
    }

    private String findAction(float x, float y) {
        for (int i = hits.size() - 1; i >= 0; i--) {
            KeyHit hit = hits.get(i);
            if (hit.rect.contains(x, y)) return hit.action;
        }
        return null;
    }

    private void perform(String action) {
        if (action.startsWith("char:")) {
            String value = action.substring(5);
            if (!symbols && !shift) value = value.toLowerCase();
            listener.onCharacter(value);
            if (shift && !symbols) shift = false;
            return;
        }
        switch (action) {
            case "shift":
                shift = !shift;
                break;
            case "delete":
                listener.onDelete();
                break;
            case "enter":
                listener.onEnter();
                break;
            case "space":
                listener.onSpace();
                break;
            case "symbols":
                symbols = !symbols;
                break;
            case "language":
                spanishLayout = !spanishLayout;
                symbols = false;
                listener.onLanguageSwitch();
                break;
            case "target":
                listener.onTargetSwitch();
                break;
            case "translate":
                listener.onTranslate();
                break;
            case "settings":
                listener.onOpenSettings();
                break;
            case "insert":
                listener.onInsertTranslation();
                break;
            case "copy":
                listener.onCopyTranslation();
                break;
            case "cancel":
                listener.onCancelTranslation();
                break;
        }
        invalidate();
    }

    private int dp(float value) {
        return (int) (value * getResources().getDisplayMetrics().density + 0.5f);
    }

    private float sp(float value) {
        return value * getResources().getDisplayMetrics().scaledDensity;
    }

    private static final class KeyHit {
        final RectF rect;
        final String action;
        KeyHit(RectF rect, String action) {
            this.rect = new RectF(rect);
            this.action = action;
        }
    }
}
