package com.robad.keyboard;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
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

    private static final int NAVY = Color.rgb(8, 19, 33);
    private static final int PANEL = Color.rgb(14, 29, 48);
    private static final int KEY = Color.rgb(35, 54, 76);
    private static final int KEY_ALT = Color.rgb(48, 70, 94);
    private static final int CYAN = Color.rgb(32, 214, 208);
    private static final int WHITE = Color.rgb(241, 248, 255);
    private static final int MUTED = Color.rgb(155, 179, 205);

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
        int height = dp(294);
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
                new int[]{Color.rgb(13, 29, 49), Color.rgb(7, 17, 30)},
                null, Shader.TileMode.CLAMP));
        paint.setStyle(Paint.Style.FILL);
        canvas.drawRoundRect(0, 0, width, height, dp(18), dp(18), paint);
        paint.setShader(null);

        paint.setColor(Color.argb(80, 96, 142, 177));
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
        if (status.length() > 14) drawStatusBanner(canvas, width);
        drawKeyboardRows(canvas, width, height);
    }

    private void drawToolbar(Canvas canvas, float width) {
        float top = dp(8);
        float toolbarHeight = dp(40);
        RectF bar = new RectF(dp(9), top, width - dp(9), top + toolbarHeight);
        paint.setColor(Color.rgb(19, 40, 63));
        canvas.drawRoundRect(bar, dp(12), dp(12), paint);

        RectF logo = new RectF(dp(15), top + dp(5), dp(44), top + dp(35));
        paint.setColor(CYAN);
        canvas.drawRoundRect(logo, dp(9), dp(9), paint);
        drawCentered(canvas, "R", logo, dp(19), NAVY, true);

        drawText(canvas, "ROBAD", dp(51), top + dp(25), dp(12), WHITE, true, Paint.Align.LEFT);

        boolean showStatusBanner = status.length() > 14;
        float statusLeft = Math.max(dp(111), width - dp(225));
        if (!showStatusBanner) {
            drawText(canvas, status, statusLeft, top + dp(24), dp(8), MUTED, true, Paint.Align.LEFT);
        }

        targetRect.set(width - dp(137), top + dp(6), width - dp(91), top + dp(34));
        paint.setColor(Color.rgb(43, 69, 91));
        canvas.drawRoundRect(targetRect, dp(9), dp(9), paint);
        drawCentered(canvas, "→ " + targetLanguage.toUpperCase(), targetRect, dp(9), WHITE, true);

        translateRect.set(width - dp(85), top + dp(6), width - dp(15), top + dp(34));
        paint.setColor(CYAN);
        canvas.drawRoundRect(translateRect, dp(9), dp(9), paint);
        drawCentered(canvas, "TRADUCIR", translateRect, dp(9), NAVY, true);

        settingsRect.set(logo);
        hits.add(new KeyHit(settingsRect, "settings"));
        hits.add(new KeyHit(targetRect, "target"));
        hits.add(new KeyHit(translateRect, "translate"));
    }

    private void drawStatusBanner(Canvas canvas, float width) {
        RectF banner = new RectF(dp(11), dp(51), width - dp(11), dp(70));
        boolean warning = status.toLowerCase().contains("nube") ||
                status.toLowerCase().contains("conectar");
        paint.setColor(warning ? Color.rgb(72, 42, 49) : Color.rgb(25, 52, 73));
        canvas.drawRoundRect(banner, dp(7), dp(7), paint);
        drawCentered(canvas, status, banner, dp(8), warning ? Color.rgb(255, 192, 177) : CYAN, true);
    }

    private void drawTranslationToolbar(Canvas canvas, float width) {
        float top = dp(8);
        RectF bar = new RectF(dp(9), top, width - dp(9), top + dp(40));
        paint.setColor(Color.rgb(19, 48, 66));
        canvas.drawRoundRect(bar, dp(12), dp(12), paint);

        drawText(canvas, "TRADUCCIÓN", dp(16), top + dp(15), dp(8), CYAN, true, Paint.Align.LEFT);
        paint.setTextSize(dp(10));
        paint.setTypeface(Typeface.create("sans-serif", Typeface.NORMAL));
        String fitted = fitText(translatedText, width - dp(170));
        drawText(canvas, fitted, dp(16), top + dp(31), dp(10), WHITE, false, Paint.Align.LEFT);

        cancelRect.set(width - dp(42), top + dp(5), width - dp(12), top + dp(35));
        copyRect.set(width - dp(78), top + dp(5), width - dp(47), top + dp(35));
        insertRect.set(width - dp(137), top + dp(5), width - dp(83), top + dp(35));

        drawActionChip(canvas, insertRect, "INSERTAR", CYAN, NAVY);
        drawActionChip(canvas, copyRect, "COPIAR", KEY_ALT, WHITE);
        drawActionChip(canvas, cancelRect, "×", KEY_ALT, WHITE);
        hits.add(new KeyHit(insertRect, "insert"));
        hits.add(new KeyHit(copyRect, "copy"));
        hits.add(new KeyHit(cancelRect, "cancel"));
    }

    private void drawKeyboardRows(Canvas canvas, float width, float height) {
        float side = dp(8);
        float gap = dp(5);
        float firstTop = status.length() > 14 ? dp(76) : dp(57);
        float bottom = height - dp(8);
        float availableHeight = bottom - firstTop;
        float rowGap = dp(7);
        float rowHeight = (availableHeight - rowGap * 3) / 4f;

        String[][] rows;
        if (symbols) {
            rows = new String[][]{
                    {"1","2","3","4","5","6","7","8","9","0"},
                    {"@","#","$","%","&","-","+","(",")","/"},
                    {"=","?","!",";",":","'","\"","⌫"},
                    {"ABC","🌐",",","ESPACIO",".","↵"}
            };
        } else {
            rows = new String[][]{
                    {"Q","W","E","R","T","Y","U","I","O","P"},
                    spanishLayout
                            ? new String[]{"A","S","D","F","G","H","J","K","L","Ñ"}
                            : new String[]{"A","S","D","F","G","H","J","K","L"},
                    {"⇧","Z","X","C","V","B","N","M","⌫"},
                    {"?123","🌐",",","ESPACIO",".","↵"}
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
                foreground = NAVY;
            } else if ("shift".equals(action) || "delete".equals(action) ||
                    "symbols".equals(action) || "language".equals(action)) {
                background = KEY_ALT;
            } else if ("space".equals(action)) {
                background = Color.rgb(49, 74, 98);
            }
            if (action != null && action.equals(pressedAction)) background = Color.rgb(67, 98, 124);
            paint.setColor(background);
            canvas.drawRoundRect(rect, dp(8), dp(8), paint);
            paint.setColor(Color.argb(38, 222, 241, 255));
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeWidth(dp(0.7f));
            canvas.drawRoundRect(rect, dp(8), dp(8), paint);
            paint.setStyle(Paint.Style.FILL);

            String shown = label;
            float textSize = dp(17);
            if ("space".equals(action)) { shown = "Espacio"; textSize = dp(11); }
            else if ("symbols".equals(action)) textSize = dp(12);
            else if ("language".equals(action)) textSize = dp(17);
            else if ("enter".equals(action)) textSize = dp(20);
            else if ("shift".equals(action) || "delete".equals(action)) textSize = dp(18);
            else if (label.length() > 1) textSize = dp(11);
            if (action == null && !symbols && shift) shown = label.toUpperCase();
            if (action == null && !symbols && !shift) shown = label.toLowerCase();
            drawCentered(canvas, shown, rect, textSize, foreground, special);

            hits.add(new KeyHit(rect, action == null ? "char:" + label : action));
            x += keyWidth + gap;
        }
    }

    private float[] weightsFor(int row, String[] labels) {
        float[] weights = new float[labels.length];
        for (int i = 0; i < labels.length; i++) weights[i] = 1f;
        if (row == 2 && labels.length > 2) {
            weights[0] = 1.45f;
            weights[labels.length - 1] = 1.45f;
        }
        if (row == 3) {
            for (int i = 0; i < labels.length; i++) {
                String action = actionFor(labels[i]);
                if ("symbols".equals(action)) weights[i] = 1.45f;
                else if ("language".equals(action)) weights[i] = 0.95f;
                else if ("space".equals(action)) weights[i] = 4.4f;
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
        if ("🌐".equals(label)) return "language";
        return null;
    }

    private void drawActionChip(Canvas canvas, RectF rect, String label, int background, int foreground) {
        paint.setColor(background);
        canvas.drawRoundRect(rect, dp(8), dp(8), paint);
        drawCentered(canvas, label, rect, dp(8), foreground, true);
    }

    private String fitText(String text, float maxWidth) {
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
            if (action != null && action.equals(pressedAction)) perform(action);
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

    private static final class KeyHit {
        final RectF rect;
        final String action;
        KeyHit(RectF rect, String action) {
            this.rect = new RectF(rect);
            this.action = action;
        }
    }
}
