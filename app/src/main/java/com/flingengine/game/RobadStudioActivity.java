package com.flingengine.game;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.view.Gravity;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Fully native, offline-first Robad Studio. It never loads the Robad website or Termux. */
public final class RobadStudioActivity extends Activity {
    private static final int BG = Color.rgb(10, 18, 29);
    private static final int CARD = Color.rgb(20, 34, 50);

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final ExecutorService network = Executors.newSingleThreadExecutor();
    private StudioProjectStore store;
    private StudioProjectStore.Project project;
    private StudioProjectStore.Part selected;
    private StudioViewportView viewport;
    private LocalScriptService scriptService;
    private EditText titleField, descriptionField, scriptField, nameField, xField, yField, zField, colorField;
    private LinearLayout hierarchy;
    private TextView modeText, saveStatus, scriptStatus, output;
    private Button saveButton, testButton, publishButton;
    private boolean suppressWatchers;
    private boolean dirty;
    private boolean offlineMode;
    private boolean canPublish;
    private String apiBase;
    private String apiToken;
    private String username;
    private long lastFrame;

    private final Runnable frameLoop = new Runnable() {
        @Override public void run() {
            if (isFinishing()) return;
            long now = SystemClock.elapsedRealtime();
            if (lastFrame == 0L) lastFrame = now;
            float dt = Math.min(0.05f, Math.max(0f, (now - lastFrame) / 1000f));
            lastFrame = now;
            if (scriptService != null) {
                scriptService.step(dt);
                if (!scriptService.isRunning()) scriptStatus.setText("SCRIPT DETENIDO");
            }
            if (viewport != null) viewport.invalidate();
            handler.postDelayed(this, 16L);
        }
    };

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(Color.rgb(8, 16, 26));
        getWindow().setNavigationBarColor(Color.rgb(8, 16, 26));
        offlineMode = getIntent().getBooleanExtra("offline_mode", false);
        apiBase = getIntent().getStringExtra("api_base");
        apiToken = getIntent().getStringExtra("api_token");
        username = getIntent().getStringExtra("username");
        canPublish = !offlineMode && getIntent().getBooleanExtra("can_publish", false)
                && apiBase != null && !apiBase.trim().isEmpty()
                && apiToken != null && !apiToken.trim().isEmpty();
        try {
            store = new StudioProjectStore(this);
            List<StudioProjectStore.Project> saved = store.list();
            project = saved.isEmpty() ? store.createDefaultProject() : saved.get(0);
            store.save(project);
            buildUi();
            refreshUi();
            startLocalScript();
        } catch (Exception error) {
            new AlertDialog.Builder(this).setTitle("Robad Studio")
                    .setMessage(error.getMessage() == null ? "No se pudo preparar el editor local." : error.getMessage())
                    .setPositiveButton("Volver", (dialog, which) -> finish()).show();
        }
    }

    private void buildUi() {
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setBackgroundColor(BG);
        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setPadding(dp(14), dp(12), dp(14), dp(22));
        scroll.addView(page);

        LinearLayout top = new LinearLayout(this);
        top.setGravity(Gravity.CENTER_VERTICAL);
        TextView brand = text("ROBAD STUDIO", 21, Color.WHITE, true);
        top.addView(brand, new LinearLayout.LayoutParams(0, -2, 1f));
        Button projects = small("Mis juegos");
        projects.setOnClickListener(v -> chooseProject());
        top.addView(projects);
        Button fresh = small("Nuevo");
        fresh.setOnClickListener(v -> newProject());
        LinearLayout.LayoutParams freshP = new LinearLayout.LayoutParams(-2, dp(42));
        freshP.leftMargin = dp(5);
        top.addView(fresh, freshP);
        page.addView(top);

        modeText = text("", 12, 0xFF98D8E9, true);
        modeText.setPadding(0, dp(6), 0, dp(12));
        page.addView(modeText);

        titleField = edit("Nombre del juego", false, 16);
        page.addView(titleField, full(dp(50)));
        descriptionField = edit("Descripción", false, 13);
        LinearLayout.LayoutParams descP = full(dp(46));
        descP.topMargin = dp(6);
        page.addView(descriptionField, descP);

        addHeading(page, "VISTA DEL MUNDO");
        viewport = new StudioViewportView(this);
        viewport.setBackground(round(CARD, 0xFF35526B, 13));
        page.addView(viewport, full(dp(230)));

        LinearLayout creation = new LinearLayout(this);
        creation.setOrientation(LinearLayout.HORIZONTAL);
        Button add = small("+ Bloque");
        add.setOnClickListener(v -> addBlock(false));
        creation.addView(add, new LinearLayout.LayoutParams(0, dp(46), 1f));
        Button spinner = small("Bloque giratorio");
        spinner.setOnClickListener(v -> addBlock(true));
        LinearLayout.LayoutParams spinnerP = new LinearLayout.LayoutParams(0, dp(46), 1f);
        spinnerP.leftMargin = dp(6);
        creation.addView(spinner, spinnerP);
        LinearLayout.LayoutParams creationP = full(-2);
        creationP.topMargin = dp(7);
        page.addView(creation, creationP);

        addHeading(page, "EXPLORADOR");
        hierarchy = new LinearLayout(this);
        hierarchy.setOrientation(LinearLayout.VERTICAL);
        hierarchy.setPadding(dp(7), dp(5), dp(7), dp(5));
        hierarchy.setBackground(round(CARD, 0xFF35526B, 10));
        page.addView(hierarchy, full(-2));

        addHeading(page, "PROPIEDADES");
        nameField = edit("Nombre", false, 13);
        page.addView(nameField, full(dp(44)));
        LinearLayout xyz = new LinearLayout(this);
        xyz.setOrientation(LinearLayout.HORIZONTAL);
        xField = edit("X", false, 13);
        yField = edit("Y", false, 13);
        zField = edit("Z", false, 13);
        xyz.addView(xField, new LinearLayout.LayoutParams(0, dp(44), 1f));
        LinearLayout.LayoutParams xyP = new LinearLayout.LayoutParams(0, dp(44), 1f);
        xyP.leftMargin = dp(5);
        xyz.addView(yField, xyP);
        LinearLayout.LayoutParams zP = new LinearLayout.LayoutParams(0, dp(44), 1f);
        zP.leftMargin = dp(5);
        xyz.addView(zField, zP);
        LinearLayout.LayoutParams xyzP = full(-2);
        xyzP.topMargin = dp(5);
        page.addView(xyz, xyzP);
        colorField = edit("Color #RRGGBB", false, 13);
        LinearLayout.LayoutParams colorP = full(dp(44));
        colorP.topMargin = dp(5);
        page.addView(colorField, colorP);

        LinearLayout propertyRow = new LinearLayout(this);
        propertyRow.setOrientation(LinearLayout.HORIZONTAL);
        Button apply = small("Aplicar");
        apply.setOnClickListener(v -> applyProperties());
        propertyRow.addView(apply, new LinearLayout.LayoutParams(0, dp(43), 1f));
        Button remove = small("Eliminar bloque");
        remove.setOnClickListener(v -> deleteSelected());
        LinearLayout.LayoutParams removeP = new LinearLayout.LayoutParams(0, dp(43), 1f);
        removeP.leftMargin = dp(5);
        propertyRow.addView(remove, removeP);
        LinearLayout.LayoutParams propP = full(-2);
        propP.topMargin = dp(5);
        page.addView(propertyRow, propP);

        addHeading(page, "SCRIPTS LUA · SCRIPTSERVICE LOCAL");
        TextView explain = text("Se ejecuta dentro del APK. Usa Heartbeat para animar bloques sin necesitar Termux.", 12, 0xFFB5C7D8, false);
        page.addView(explain);
        scriptField = edit("LocalScript...", true, 12);
        scriptField.setTypeface(Typeface.MONOSPACE);
        scriptField.setGravity(Gravity.TOP | Gravity.START);
        scriptField.setMinLines(10);
        scriptField.setMaxLines(18);
        scriptField.setPadding(dp(10), dp(10), dp(10), dp(10));
        LinearLayout.LayoutParams scriptP = full(-2);
        scriptP.topMargin = dp(6);
        page.addView(scriptField, scriptP);

        LinearLayout scriptRow = new LinearLayout(this);
        scriptRow.setGravity(Gravity.CENTER_VERTICAL);
        Button applyScript = small("Aplicar LocalScript");
        applyScript.setOnClickListener(v -> applyScript());
        scriptRow.addView(applyScript, new LinearLayout.LayoutParams(0, dp(44), 1f));
        scriptStatus = text("SCRIPT SIN INICIAR", 11, 0xFF8FE0D1, true);
        scriptStatus.setGravity(Gravity.CENTER);
        scriptRow.addView(scriptStatus, new LinearLayout.LayoutParams(0, dp(44), 1f));
        LinearLayout.LayoutParams srp = full(-2);
        srp.topMargin = dp(5);
        page.addView(scriptRow, srp);

        output = text("Los mensajes de print() aparecen aquí.", 11, 0xFFB5C7D8, false);
        output.setPadding(dp(2), dp(5), dp(2), dp(5));
        page.addView(output);
        saveStatus = text("", 11, 0xFFFFD27A, true);
        saveStatus.setPadding(0, dp(9), 0, dp(6));
        page.addView(saveStatus);

        LinearLayout actions = new LinearLayout(this);
        actions.setOrientation(LinearLayout.HORIZONTAL);
        saveButton = action("Guardar", 0xFF1B8C73);
        saveButton.setOnClickListener(v -> saveProject());
        actions.addView(saveButton, new LinearLayout.LayoutParams(0, dp(50), 1f));
        testButton = action("Probar", 0xFF216AA3);
        testButton.setOnClickListener(v -> testSavedProject());
        LinearLayout.LayoutParams testP = new LinearLayout.LayoutParams(0, dp(50), 1f);
        testP.leftMargin = dp(5);
        actions.addView(testButton, testP);
        publishButton = action(canPublish ? "Publicar online" : "Requiere online", 0xFF9B4D45);
        publishButton.setEnabled(canPublish);
        publishButton.setOnClickListener(v -> publishProject());
        LinearLayout.LayoutParams pubP = new LinearLayout.LayoutParams(0, dp(50), 1f);
        pubP.leftMargin = dp(5);
        actions.addView(publishButton, pubP);
        LinearLayout.LayoutParams actionsP = full(-2);
        actionsP.topMargin = dp(5);
        page.addView(actions, actionsP);

        TextView footer = text("Offline: puedes guardar y probar juegos guardados. Publicar solo funciona conectado a Robad con tu sesión.", 11, 0xFF899DB2, false);
        footer.setPadding(dp(2), dp(8), dp(2), 0);
        page.addView(footer);

        watch(titleField);
        watch(descriptionField);
        watch(scriptField);
        setContentView(scroll);
    }

    private void refreshUi() {
        suppressWatchers = true;
        titleField.setText(project.title);
        descriptionField.setText(project.description);
        scriptField.setText(project.script);
        modeText.setText(offlineMode ? "MODO OFFLINE · PROYECTOS LOCALES"
                : (canPublish ? "MODO ONLINE · PUBLICACIÓN DISPONIBLE" : "MODO LOCAL · SIN SESIÓN DE PUBLICACIÓN"));
        refreshHierarchy();
        if (!project.blocks.isEmpty()) selectPart(project.blocks.get(0));
        suppressWatchers = false;
        dirty = false;
        updateSaveState();
        viewport.setProject(project);
    }

    private void refreshHierarchy() {
        hierarchy.removeAllViews();
        for (StudioProjectStore.Part part : project.blocks) {
            TextView item = text((part == selected ? "▶  " : "   ") + part.name, 13,
                    part == selected ? 0xFF83E0F4 : Color.WHITE, part == selected);
            item.setPadding(dp(8), dp(9), dp(8), dp(9));
            item.setOnClickListener(v -> selectPart(part));
            hierarchy.addView(item, new LinearLayout.LayoutParams(-1, -2));
        }
    }

    private void selectPart(StudioProjectStore.Part part) {
        selected = part;
        suppressWatchers = true;
        nameField.setText(part.name);
        xField.setText(Float.toString(part.x));
        yField.setText(Float.toString(part.y));
        zField.setText(Float.toString(part.z));
        colorField.setText(part.color);
        suppressWatchers = false;
        refreshHierarchy();
    }

    private void addBlock(boolean spinner) {
        if (project.blocks.size() >= StudioProjectStore.MAX_LOCAL_PARTS) {
            toast("El proyecto alcanzó el límite de bloques.");
            return;
        }
        StudioProjectStore.Part part;
        if (spinner) {
            String partName = "BloqueGiratorio";
            int index = 1;
            while (findPart(partName) != null) partName = "BloqueGiratorio" + (++index);
            part = new StudioProjectStore.Part(partName, 0, 3, 0);
            part.w = 3; part.h = 3; part.d = 3; part.color = "#19D5F5";
            if ("BloqueGiratorio".equals(partName)) {
                project.script = StudioProjectStore.DEFAULT_SCRIPT;
                suppressWatchers = true;
                scriptField.setText(project.script);
                suppressWatchers = false;
            }
        } else {
            part = new StudioProjectStore.Part("Part" + (project.blocks.size() + 1), 2, 2, 0);
        }
        project.blocks.add(part);
        selectPart(part);
        viewport.invalidate();
        markDirty();
        startLocalScript();
    }

    private StudioProjectStore.Part findPart(String name) {
        for (StudioProjectStore.Part part : project.blocks) if (part.name.equals(name)) return part;
        return null;
    }

    private void applyProperties() {
        if (selected == null) return;
        String name = StudioProjectStore.cleanText(nameField.getText().toString(), 24, "Part");
        String color = colorField.getText().toString().trim();
        if (!color.matches("#[0-9a-fA-F]{6}")) {
            toast("El color debe tener formato #RRGGBB.");
            return;
        }
        StudioProjectStore.Part duplicate = findPart(name);
        if (duplicate != null && duplicate != selected) {
            toast("Ya existe un bloque con ese nombre.");
            return;
        }
        selected.name = name;
        selected.x = parse(xField, selected.x);
        selected.y = parse(yField, selected.y);
        selected.z = parse(zField, selected.z);
        selected.color = color;
        markDirty();
        refreshHierarchy();
        viewport.invalidate();
        startLocalScript();
    }

    private void deleteSelected() {
        if (selected == null) return;
        if ("Baseplate".equalsIgnoreCase(selected.name)) {
            toast("La Baseplate principal no se puede eliminar.");
            return;
        }
        project.blocks.remove(selected);
        selected = null;
        if (!project.blocks.isEmpty()) selectPart(project.blocks.get(0));
        markDirty();
        viewport.invalidate();
        startLocalScript();
    }

    private void applyScript() {
        project.script = scriptField.getText().toString();
        markDirty();
        startLocalScript();
    }

    private void startLocalScript() {
        if (scriptService != null) scriptService.close();
        scriptService = new LocalScriptService(project, new LocalScriptService.Listener() {
            @Override public void onWorldChanged() { if (viewport != null) viewport.invalidate(); }
            @Override public void onOutput(String message) { if (output != null) output.setText(message); }
        });
        try {
            scriptService.start(project.script, username == null || username.isEmpty() ? "Jugador local" : username);
            if (scriptStatus != null) scriptStatus.setText("SCRIPT ACTIVO");
        } catch (Exception error) {
            if (scriptStatus != null) scriptStatus.setText("ERROR DE SCRIPT");
            if (output != null) output.setText(error.getMessage());
        }
    }

    private void saveProject() {
        syncFields();
        try {
            store.save(project);
            dirty = false;
            updateSaveState();
            startLocalScript();
            toast("Juego guardado en este dispositivo.");
        } catch (IOException error) {
            toast(error.getMessage() == null ? "No se pudo guardar." : error.getMessage());
        }
    }

    private void syncFields() {
        project.title = StudioProjectStore.cleanText(titleField.getText().toString(), 32, "Mi juego");
        project.description = StudioProjectStore.cleanText(descriptionField.getText().toString(), 160, "");
        project.script = scriptField.getText().toString();
    }

    private void testSavedProject() {
        if (dirty) {
            toast("Guarda los cambios antes de probar. Solo se prueban juegos guardados.");
            return;
        }
        try {
            Intent intent = new android.content.Intent(this, StudioPlaytestActivity.class);
            intent.putExtra("project_json", project.toJson().toString());
            startActivity(intent);
        } catch (JSONException error) {
            toast("No se pudo preparar el juego guardado.");
        }
    }

    private void publishProject() {
        if (!canPublish || offlineMode || apiBase == null || apiToken == null) {
            toast("Para publicar necesitas conexión y sesión iniciada.");
            return;
        }
        syncFields();
        try {
            store.save(project);
            dirty = false;
            updateSaveState();
            LocalScriptService validation = new LocalScriptService(project, null);
            validation.start(project.script, username == null ? "Creator" : username);
            boolean validJoin = validation.hasPlayerJoinHandler();
            validation.close();
            if (!validJoin) {
                toast("Incluye function onPlayerJoin(playerName) antes de publicar.");
                return;
            }
            JSONObject payload = store.toPublishPayload(project);
            publishButton.setEnabled(false);
            publishButton.setText("Publicando...");
            network.execute(() -> {
                try {
                    JSONObject response = RobadApiClient.request(apiBase, "/api/games", "POST", payload, apiToken);
                    JSONObject game = response.optJSONObject("game");
                    String gameId = game == null ? "" : game.optString("id", "");
                    runOnUiThread(() -> {
                        if (isFinishing()) return;
                        project.publishedGameId = gameId;
                        try { store.save(project); } catch (IOException ignored) { }
                        publishButton.setText("Publicar online");
                        publishButton.setEnabled(canPublish);
                        new AlertDialog.Builder(this).setTitle("Juego publicado")
                                .setMessage("Robad recibió tu experiencia correctamente."
                                        + (gameId.isEmpty() ? "" : "\nID: " + gameId))
                                .setPositiveButton("Continuar", null).show();
                    });
                } catch (Exception error) {
                    runOnUiThread(() -> {
                        if (isFinishing()) return;
                        publishButton.setText("Publicar online");
                        publishButton.setEnabled(canPublish);
                        toast(error.getMessage() == null ? "No se pudo publicar." : error.getMessage());
                    });
                }
            });
        } catch (Exception error) {
            toast(error.getMessage() == null ? "No se pudo validar el script." : error.getMessage());
        }
    }

    private void chooseProject() {
        List<StudioProjectStore.Project> projects = store.list();
        if (projects.isEmpty()) {
            toast("No hay juegos guardados.");
            return;
        }
        String[] names = new String[projects.size()];
        for (int i = 0; i < projects.size(); i++) names[i] = projects.get(i).title;
        new AlertDialog.Builder(this).setTitle("Mis juegos guardados").setItems(names, (dialog, which) -> {
            try {
                project = store.load(projects.get(which).id);
                selected = null;
                refreshUi();
                startLocalScript();
            } catch (IOException error) { toast(error.getMessage()); }
        }).setNegativeButton("Cerrar", null).show();
    }

    private void newProject() {
        if (dirty) {
            new AlertDialog.Builder(this).setTitle("Cambios sin guardar")
                    .setMessage("Guarda el proyecto actual antes de crear otro.")
                    .setPositiveButton("Guardar", (dialog, which) -> saveProject())
                    .setNegativeButton("Cancelar", null).show();
            return;
        }
        project = store.createDefaultProject();
        selected = null;
        try { store.save(project); }
        catch (IOException error) { toast(error.getMessage()); return; }
        refreshUi();
        startLocalScript();
    }

    private void markDirty() {
        if (suppressWatchers) return;
        dirty = true;
        updateSaveState();
    }

    private void updateSaveState() {
        if (saveStatus != null) saveStatus.setText(dirty
                ? "CAMBIOS SIN GUARDAR · Guarda antes de probar"
                : "GUARDADO · Este juego ya se puede probar");
        if (testButton != null) testButton.setEnabled(!dirty);
        if (saveButton != null) saveButton.setEnabled(dirty);
        if (publishButton != null && !"Publicando...".contentEquals(publishButton.getText())) publishButton.setEnabled(canPublish);
    }

    private void watch(EditText field) {
        field.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) { }
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) { }
            @Override public void afterTextChanged(Editable s) { if (!suppressWatchers) markDirty(); }
        });
    }

    private float parse(EditText field, float fallback) {
        try {
            float value = Float.parseFloat(field.getText().toString().trim());
            if (Float.isNaN(value) || Float.isInfinite(value)) return fallback;
            return StudioProjectStore.clamp(value, -10000f, 10000f);
        } catch (Exception ignored) { return fallback; }
    }

    private EditText edit(String hint, boolean multi, int size) {
        EditText field = new EditText(this);
        field.setHint(hint);
        field.setTextColor(Color.WHITE);
        field.setHintTextColor(0xFF91A5BA);
        field.setTextSize(size);
        field.setSingleLine(!multi);
        field.setInputType(multi ? InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE
                | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS : InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        field.setBackground(round(CARD, 0xFF35526B, 10));
        field.setPadding(dp(10), dp(6), dp(10), dp(6));
        return field;
    }

    private void addHeading(LinearLayout page, String title) {
        TextView heading = text(title, 13, Color.WHITE, true);
        heading.setPadding(0, dp(15), 0, dp(7));
        page.addView(heading);
    }

    private TextView text(String value, int size, int color, boolean bold) {
        TextView label = new TextView(this);
        label.setText(value);
        label.setTextSize(size);
        label.setTextColor(color);
        if (bold) label.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return label;
    }

    private Button small(String title) {
        Button button = new Button(this);
        button.setText(title);
        button.setTextSize(11);
        button.setAllCaps(false);
        button.setTextColor(Color.WHITE);
        button.setMinHeight(dp(40));
        button.setMinimumHeight(dp(40));
        button.setPadding(dp(6), 0, dp(6), 0);
        button.setBackground(round(0xFF24445D, 0xFF42647C, 10));
        return button;
    }

    private Button action(String title, int color) {
        Button button = small(title);
        button.setTextSize(12);
        button.setBackground(round(color, 0x668EB6D6, 12));
        return button;
    }

    private android.graphics.drawable.GradientDrawable round(int color, int stroke, int radius) {
        android.graphics.drawable.GradientDrawable shape = new android.graphics.drawable.GradientDrawable();
        shape.setColor(color);
        shape.setCornerRadius(dp(radius));
        shape.setStroke(dp(1), stroke);
        return shape;
    }

    private LinearLayout.LayoutParams full(int height) { return new LinearLayout.LayoutParams(-1, height); }
    private int dp(float value) { return Math.round(value * getResources().getDisplayMetrics().density); }
    private void toast(String message) {
        Toast.makeText(this, message == null ? "Error" : message, Toast.LENGTH_LONG).show();
    }

    @Override protected void onResume() {
        super.onResume();
        lastFrame = SystemClock.elapsedRealtime();
        handler.removeCallbacks(frameLoop);
        if (viewport != null) handler.post(frameLoop);
    }

    @Override protected void onPause() {
        handler.removeCallbacks(frameLoop);
        super.onPause();
    }

    @Override protected void onDestroy() {
        handler.removeCallbacks(frameLoop);
        if (scriptService != null) scriptService.close();
        network.shutdownNow();
        super.onDestroy();
    }
}