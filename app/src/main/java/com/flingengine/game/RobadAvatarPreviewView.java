package com.flingengine.game;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Shader;
import android.view.View;

/** Small shaded Robad avatar portrait drawn from the same blue/orange body palette as the native model. */
final class RobadAvatarPreviewView extends View {
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF rect = new RectF();

    RobadAvatarPreviewView(Context context) {
        super(context);
        setLayerType(View.LAYER_TYPE_SOFTWARE, null);
        setContentDescription("Vista del personaje 3D de Robad");
    }

    @Override protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        final float w = getWidth();
        final float h = getHeight();
        if (w <= 0f || h <= 0f) return;
        float scale = Math.min(w, h) / 48f;
        canvas.save();
        canvas.scale(scale, scale);
        paint.setShader(new LinearGradient(2, 2, 46, 46,
                new int[]{0xFF193B5D, 0xFF0C1728}, null, Shader.TileMode.CLAMP));
        rect.set(0, 0, 48, 48);
        canvas.drawRoundRect(rect, 11, 11, paint);
        paint.setShader(null);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(1f);
        paint.setColor(0xFF64CFFF);
        canvas.drawRoundRect(rect, 11, 11, paint);
        paint.setStyle(Paint.Style.FILL);

        // Feet and legs.
        drawPart(canvas, 14, 31, 10, 12, 0xFF2E6EB4, 0xFF75BDF0);
        drawPart(canvas, 25, 31, 10, 12, 0xFF245A9A, 0xFF6CAEE5);
        // Arms behind the torso.
        drawPart(canvas, 8, 19, 8, 16, 0xFF4F91D0, 0xFFB7E0FF);
        drawPart(canvas, 32, 19, 8, 16, 0xFF2D70B8, 0xFF9BD2FF);
        // Orange torso.
        drawPart(canvas, 15, 19, 18, 15, 0xFFB85B05, 0xFFFFC04A);
        // Blue head.
        drawPart(canvas, 14, 5, 20, 14, 0xFF4C8FCB, 0xFFD7EEFF);
        paint.setColor(0xFF16314C);
        canvas.drawCircle(20, 11, 1.0f, paint);
        canvas.drawCircle(28, 11, 1.0f, paint);
        canvas.restore();
    }

    private void drawPart(Canvas canvas, float left, float top, float width, float height,
                          int shadow, int highlight) {
        rect.set(left + 1.2f, top + 1.5f, left + width + 1.2f, top + height + 1.5f);
        paint.setColor(0x99000000);
        canvas.drawRoundRect(rect, 2.2f, 2.2f, paint);
        rect.set(left, top, left + width, top + height);
        paint.setShader(new LinearGradient(left, top, left + width, top + height,
                highlight, shadow, Shader.TileMode.CLAMP));
        canvas.drawRoundRect(rect, 2.0f, 2.0f, paint);
        paint.setShader(null);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(0.55f);
        paint.setColor(0xAAEAF7FF);
        canvas.drawRoundRect(rect, 2.0f, 2.0f, paint);
        paint.setStyle(Paint.Style.FILL);
    }
}
