package com.flingengine.game;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.view.View;
import java.util.ArrayList;
import java.util.Comparator;

/** Lightweight native 3D-style viewport for the on-device Studio editor and playtest. */
final class StudioViewportView extends View {
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private StudioProjectStore.Project project;
    private float cameraYaw = -0.45f;
    private float cameraPitch = 0.24f;

    StudioViewportView(Context context) {
        super(context);
        setBackgroundColor(Color.rgb(10, 20, 33));
        setLayerType(View.LAYER_TYPE_HARDWARE, null);
    }

    void setProject(StudioProjectStore.Project project) { this.project = project; invalidate(); }

    @Override protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        int width = getWidth(), height = getHeight();
        if (width <= 0 || height <= 0) return;
        paint.setShader(new android.graphics.LinearGradient(0, 0, 0, height,
                Color.rgb(17, 42, 64), Color.rgb(8, 16, 27), android.graphics.Shader.TileMode.CLAMP));
        canvas.drawRect(0, 0, width, height, paint);
        paint.setShader(null);
        paint.setColor(0xFF31516A); paint.setStrokeWidth(dp(1)); paint.setStyle(Paint.Style.STROKE);
        for (int i = -6; i <= 6; i++) {
            Path a = new Path();
            Point a1 = projectPoint(i * 2, 0, -12, width, height, 7f);
            Point a2 = projectPoint(i * 2, 0, 12, width, height, 7f);
            a.moveTo(a1.x, a1.y); a.lineTo(a2.x, a2.y); canvas.drawPath(a, paint);
            Path b = new Path();
            Point b1 = projectPoint(-12, 0, i * 2, width, height, 7f);
            Point b2 = projectPoint(12, 0, i * 2, width, height, 7f);
            b.moveTo(b1.x, b1.y); b.lineTo(b2.x, b2.y); canvas.drawPath(b, paint);
        }
        paint.setStyle(Paint.Style.FILL);
        if (project == null || project.blocks.isEmpty()) {
            paint.setColor(Color.WHITE); paint.setTextSize(dp(15));
            canvas.drawText("Crea tu primer bloque", dp(18), height * 0.5f, paint);
            return;
        }
        ArrayList<StudioProjectStore.Part> parts = new ArrayList<>(project.blocks);
        parts.sort(Comparator.comparingDouble(p -> p.y - p.h * 0.5f));
        for (StudioProjectStore.Part part : parts) drawPart(canvas, part, width, height);
        paint.setColor(0xDDFFFFFF); paint.setTextSize(dp(10));
        canvas.drawText("VISTA 3D LOCAL", dp(12), dp(20), paint);
        paint.setColor(0xFF7FE5F6);
        canvas.drawText("ScriptService activo", dp(12), dp(36), paint);
    }

    private void drawPart(Canvas canvas, StudioProjectStore.Part part, int width, int height) {
        float hx = part.w * 0.5f, hy = part.h * 0.5f, hz = part.d * 0.5f;
        float angle = (float) Math.toRadians(part.ry) + cameraYaw * 0.08f;
        float cos = (float) Math.cos(angle), sin = (float) Math.sin(angle);
        float[][] local = {
                {-hx,-hy,-hz},{hx,-hy,-hz},{hx,hy,-hz},{-hx,hy,-hz},
                {-hx,-hy,hz},{hx,-hy,hz},{hx,hy,hz},{-hx,hy,hz}
        };
        Point[] points = new Point[8];
        for (int i = 0; i < local.length; i++) {
            float rx = local[i][0] * cos - local[i][2] * sin;
            float rz = local[i][0] * sin + local[i][2] * cos;
            points[i] = projectPoint(part.x + rx, part.y + local[i][1], part.z + rz, width, height, 7f);
        }
        int base;
        try { base = Color.parseColor(part.color); }
        catch (IllegalArgumentException error) { base = Color.rgb(61,165,255); }
        int[][] faces = {{3,2,6,7},{0,1,2,3},{4,7,6,5},{0,4,5,1},{1,5,6,2},{0,3,7,4}};
        float[] shades = {1.08f,0.86f,0.62f,0.76f,0.92f,0.55f};
        for (int face = 0; face < faces.length; face++) {
            Path path = new Path(); int[] indices = faces[face];
            path.moveTo(points[indices[0]].x, points[indices[0]].y);
            for (int j = 1; j < indices.length; j++) path.lineTo(points[indices[j]].x, points[indices[j]].y);
            path.close();
            paint.setColor(shadeColor(base, shades[face])); paint.setStyle(Paint.Style.FILL); canvas.drawPath(path, paint);
            paint.setColor(0xAA0A1724); paint.setStrokeWidth(dp(1.2f)); paint.setStyle(Paint.Style.STROKE); canvas.drawPath(path, paint);
        }
        paint.setStyle(Paint.Style.FILL); paint.setColor(0xFFF5FAFF); paint.setTextSize(dp(9));
        Point label = projectPoint(part.x, part.y + hy + 0.55f, part.z, width, height, 7f);
        canvas.drawText(part.name, label.x - paint.measureText(part.name) * 0.5f, label.y, paint);
    }

    private Point projectPoint(float x, float y, float z, int width, int height, float scale) {
        float c = (float) Math.cos(cameraYaw), s = (float) Math.sin(cameraYaw);
        float rx = x * c - z * s, rz = x * s + z * c;
        float sx = width * 0.5f + (rx - rz) * scale * 0.72f;
        float sy = height * 0.59f - y * scale * 0.78f + (rx + rz) * scale * cameraPitch;
        return new Point(sx, sy);
    }

    private int shadeColor(int color, float factor) {
        return Color.rgb(Math.min(255, Math.max(0, Math.round(Color.red(color) * factor))),
                Math.min(255, Math.max(0, Math.round(Color.green(color) * factor))),
                Math.min(255, Math.max(0, Math.round(Color.blue(color) * factor))));
    }
    private float dp(float value) { return value * getResources().getDisplayMetrics().density; }
    private static final class Point { final float x,y; Point(float x,float y){this.x=x;this.y=y;} }
}