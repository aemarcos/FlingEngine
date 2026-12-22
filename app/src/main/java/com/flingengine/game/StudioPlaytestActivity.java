package com.flingengine.game;

import android.app.Activity;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.graphics.Color;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import org.json.JSONException;

/** Offline test window for a project that has already been saved on this device. */
public final class StudioPlaytestActivity extends Activity {
    private final Handler handler = new Handler(Looper.getMainLooper());
    private StudioProjectStore.Project project;
    private StudioViewportView viewport;
    private LocalScriptService scriptService;
    private TextView output;
    private long previousFrame;
    private boolean scriptErrorShown;

    private final Runnable frameLoop = new Runnable() {
        @Override public void run() {
            if (isFinishing()) return;
            long now = SystemClock.elapsedRealtime();
            if (previousFrame == 0L) previousFrame = now;
            float dt = Math.min(0.05f, Math.max(0f, (now - previousFrame) / 1000f));
            previousFrame = now;
            if (scriptService != null) {
                scriptService.step(dt);
                if (!scriptService.isRunning() && !scriptErrorShown) {
                    scriptErrorShown = true;
                    output.setText("El LocalScript se detuvo. Vuelve al editor para corregirlo.");
                }
            }
            viewport.invalidate();
            handler.postDelayed(this, 16L);
        }
    };

    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(Color.rgb(8,18,29));
        getWindow().setNavigationBarColor(Color.rgb(8,18,29));
        String raw = getIntent().getStringExtra("project_json");
        if (raw == null || raw.isEmpty()) {
            Toast.makeText(this, "No se recibió un juego guardado.", Toast.LENGTH_LONG).show(); finish(); return;
        }
        try { project = StudioProjectStore.fromJsonText(raw); }
        catch (JSONException error) {
            Toast.makeText(this, "No se pudo abrir el juego guardado.", Toast.LENGTH_LONG).show(); finish(); return;
        }
        buildScreen();
        startScript();
    }

    private void buildScreen() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(8,18,29));
        LinearLayout top = new LinearLayout(this);
        top.setOrientation(LinearLayout.HORIZONTAL); top.setGravity(Gravity.CENTER_VERTICAL);
        top.setPadding(dp(14),dp(10),dp(14),dp(10));
        TextView title = new TextView(this);
        title.setText("PRUEBA LOCAL  •  " + project.title); title.setTextColor(Color.WHITE);
        title.setTextSize(14); title.setTypeface(android.graphics.Typeface.DEFAULT,android.graphics.Typeface.BOLD);
        title.setMaxLines(1); top.addView(title,new LinearLayout.LayoutParams(0,-2,1f));
        Button exit = new Button(this); exit.setText("Salir"); exit.setAllCaps(false);
        exit.setOnClickListener(v -> finish()); top.addView(exit,new LinearLayout.LayoutParams(dp(82),dp(44)));
        root.addView(top);
        viewport = new StudioViewportView(this); viewport.setProject(project);
        root.addView(viewport,new LinearLayout.LayoutParams(-1,0,1f));
        output = new TextView(this); output.setText("Iniciando ScriptService local...");
        output.setTextColor(0xFFB8EAF3); output.setTextSize(12);
        output.setPadding(dp(14),dp(10),dp(14),dp(10)); root.addView(output,new LinearLayout.LayoutParams(-1,-2));
        setContentView(root);
    }

    private void startScript() {
        scriptService = new LocalScriptService(project,new LocalScriptService.Listener() {
            @Override public void onWorldChanged() { if (viewport != null) viewport.invalidate(); }
            @Override public void onOutput(String message) { if (output != null) output.setText(message); }
        });
        try { scriptService.start(project.script,"Jugador local"); }
        catch (Exception error) { output.setText("Error del LocalScript: " + error.getMessage()); scriptErrorShown = true; }
    }

    @Override protected void onResume() {
        super.onResume(); previousFrame = SystemClock.elapsedRealtime();
        handler.removeCallbacks(frameLoop); handler.post(frameLoop);
    }
    @Override protected void onPause() {
        handler.removeCallbacks(frameLoop); super.onPause();
    }
    @Override protected void onDestroy() {
        handler.removeCallbacks(frameLoop); if (scriptService != null) scriptService.close(); super.onDestroy();
    }
    private int dp(float value) { return Math.round(value * getResources().getDisplayMetrics().density); }
}