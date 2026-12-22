package com.flingengine.game;
import android.content.Context;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;

/** Offline-first storage for games created inside the Robad Android app. */
final class StudioProjectStore {
    static final int MAX_LOCAL_PARTS = 300;
    static final String DEFAULT_SCRIPT =
            "local ScriptService = game:GetService(\"ScriptService\")\n" +
            "local Workspace = game:GetService(\"Workspace\")\n" +
            "local block = Workspace:WaitForChild(\"BloqueGiratorio\")\n" +
            "local angle = 0\n\n" +
            "-- Gira seis vueltas por segundo, incluso sin conexión.\n" +
            "ScriptService.Heartbeat:Connect(function(deltaTime)\n" +
            "    angle = (angle + 2160 * deltaTime) % 360\n" +
            "    block.CFrame = CFrame.new(\n" +
            "        block.Position.X, block.Position.Y, block.Position.Z,\n" +
            "        0, angle, 0\n" +
            "    )\n" +
            "end)\n\n" +
            "function onPlayerJoin(playerName)\n" +
            "    print(\"Bienvenido a \" .. tostring(playerName))\n" +
            "end\n";

    static final class Part {
        String id;
        String name;
        String color;
        String type = "block";
        float x, y, z;
        float w = 2f, h = 2f, d = 2f;
        float ry;
        boolean anchored = true;
        boolean dynamic;

        Part(String name, float x, float y, float z) {
            this.id = UUID.randomUUID().toString().replace("-", "");
            this.name = cleanText(name, 24, "Part");
            this.color = "#3DA5FF";
            this.x = x; this.y = y; this.z = z;
        }

        JSONObject toJson() throws JSONException {
            JSONObject json = new JSONObject();
            json.put("id", id); json.put("name", name); json.put("type", type);
            json.put("x", x); json.put("y", y); json.put("z", z);
            json.put("w", w); json.put("h", h); json.put("d", d);
            json.put("ry", ry); json.put("color", color);
            json.put("anchored", anchored); json.put("dynamic", dynamic);
            return json;
        }

        static Part fromJson(JSONObject json) {
            Part part = new Part(json.optString("name", "Part"),
                    finite(json.optDouble("x", 0), 0),
                    finite(json.optDouble("y", 1), 1),
                    finite(json.optDouble("z", 0), 0));
            part.id = safeId(json.optString("id", part.id));
            part.type = json.optString("type", "block");
            part.w = clamp(finite(json.optDouble("w", 2), 2), 0.25f, 64f);
            part.h = clamp(finite(json.optDouble("h", 2), 2), 0.25f, 64f);
            part.d = clamp(finite(json.optDouble("d", 2), 2), 0.25f, 64f);
            part.ry = finite(json.optDouble("ry", 0), 0);
            String color = json.optString("color", "#3DA5FF");
            part.color = color.matches("#[0-9a-fA-F]{6}") ? color : "#3DA5FF";
            part.anchored = json.optBoolean("anchored", true);
            part.dynamic = json.optBoolean("dynamic", false);
            return part;
        }

        private static String safeId(String value) {
            return value != null && value.matches("[A-Za-z0-9_-]{1,64}")
                    ? value : UUID.randomUUID().toString().replace("-", "");
        }
    }

    static final class Project {
        String id = UUID.randomUUID().toString().replace("-", "");
        String title = "Mi primer juego";
        String description = "Mi experiencia creada en Robad.";
        String script = DEFAULT_SCRIPT;
        long savedAt;
        String publishedGameId = "";
        final ArrayList<Part> blocks = new ArrayList<>();

        JSONObject toJson() throws JSONException {
            JSONObject json = new JSONObject();
            json.put("formatVersion", 1); json.put("id", id);
            json.put("title", title); json.put("description", description);
            json.put("script", script); json.put("savedAt", savedAt);
            json.put("publishedGameId", publishedGameId);
            JSONArray array = new JSONArray();
            for (Part part : blocks) array.put(part.toJson());
            json.put("blocks", array);
            return json;
        }

        static Project fromJson(JSONObject json) {
            Project project = new Project();
            project.id = Part.safeId(json.optString("id", project.id));
            project.title = cleanText(json.optString("title", "Mi primer juego"), 32, "Mi primer juego");
            project.description = cleanText(json.optString("description", ""), 160, "");
            project.script = json.optString("script", DEFAULT_SCRIPT);
            if (project.script.length() > 6000) project.script = DEFAULT_SCRIPT;
            project.savedAt = json.optLong("savedAt", 0L);
            project.publishedGameId = json.optString("publishedGameId", "");
            JSONArray parts = json.optJSONArray("blocks");
            if (parts != null) for (int i = 0; i < parts.length() && project.blocks.size() < MAX_LOCAL_PARTS; i++) {
                JSONObject item = parts.optJSONObject(i);
                if (item != null) project.blocks.add(Part.fromJson(item));
            }
            if (project.blocks.isEmpty()) addDefaultWorld(project);
            return project;
        }
    }

    private final File directory;
    StudioProjectStore(Context context) {
        directory = new File(context.getFilesDir(), "robad-studio/projects");
        if (!directory.exists() && !directory.mkdirs()) {
            throw new IllegalStateException("No se pudo preparar el almacenamiento local de Robad Studio.");
        }
    }

    Project createDefaultProject() {
        Project project = new Project();
        addDefaultWorld(project);
        return project;
    }

    private static void addDefaultWorld(Project project) {
        project.blocks.clear();
        Part base = new Part("Baseplate", 0f, -0.55f, 0f);
        base.w = 32f; base.h = 1f; base.d = 32f; base.color = "#4B9B65";
        project.blocks.add(base);
        Part spinner = new Part("BloqueGiratorio", 0f, 3f, 0f);
        spinner.w = 3f; spinner.h = 3f; spinner.d = 3f; spinner.color = "#19D5F5";
        project.blocks.add(spinner);
    }

    void save(Project project) throws IOException {
        if (project == null) throw new IllegalArgumentException("No hay un proyecto para guardar.");
        if (project.blocks.size() > MAX_LOCAL_PARTS) throw new IOException("El proyecto supera el límite de " + MAX_LOCAL_PARTS + " bloques.");
        project.id = Part.safeId(project.id);
        project.title = cleanText(project.title, 32, "Mi primer juego");
        project.description = cleanText(project.description, 160, "");
        if (project.script == null || project.script.length() > 6000) throw new IOException("El script supera el máximo de 6000 caracteres.");
        project.savedAt = System.currentTimeMillis();
        File target = new File(directory, project.id + ".json");
        File temporary = new File(directory, project.id + ".json.tmp");
        byte[] bytes;
        try { bytes = project.toJson().toString().getBytes(StandardCharsets.UTF_8); }
        catch (JSONException error) { throw new IOException("No se pudo preparar el proyecto.", error); }
        try (FileOutputStream output = new FileOutputStream(temporary, false)) {
            output.write(bytes); output.flush(); output.getFD().sync();
        }
        if (!temporary.renameTo(target)) {
            try (FileInputStream input = new FileInputStream(temporary);
                 FileOutputStream output = new FileOutputStream(target, false)) {
                byte[] buffer = new byte[8192]; int count;
                while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
                output.flush(); output.getFD().sync();
            }
            if (!temporary.delete()) temporary.deleteOnExit();
        }
    }

    Project load(String id) throws IOException {
        File file = new File(directory, Part.safeId(id) + ".json");
        if (!file.isFile()) throw new IOException("No se encontró el juego guardado.");
        byte[] bytes;
        try (FileInputStream input = new FileInputStream(file)) {
            bytes = new byte[(int) Math.min(file.length(), 2_000_000L)];
            int offset = 0, count;
            while (offset < bytes.length && (count = input.read(bytes, offset, bytes.length - offset)) != -1) offset += count;
            if (offset != bytes.length) {
                byte[] exact = new byte[offset]; System.arraycopy(bytes, 0, exact, 0, offset); bytes = exact;
            }
        }
        try { return Project.fromJson(new JSONObject(new String(bytes, StandardCharsets.UTF_8))); }
        catch (JSONException error) { throw new IOException("El archivo del juego está dañado.", error); }
    }

    List<Project> list() {
        ArrayList<Project> result = new ArrayList<>();
        File[] files = directory.listFiles((dir, name) -> name.endsWith(".json"));
        if (files == null) return result;
        for (File file : files) {
            try { result.add(load(file.getName().substring(0, file.getName().length() - 5))); }
            catch (Exception ignored) { }
        }
        Collections.sort(result, (a, b) -> Long.compare(b.savedAt, a.savedAt));
        return result;
    }

    JSONObject toPublishPayload(Project project) throws JSONException {
        JSONObject body = new JSONObject();
        body.put("title", cleanText(project.title, 32, "Mi juego"));
        body.put("description", cleanText(project.description, 160, ""));
        body.put("script", project.script);
        body.put("scriptEnabled", true);
        JSONArray blocks = new JSONArray();
        for (Part part : project.blocks) blocks.put(part.toJson());
        body.put("blocks", blocks);
        body.put("vehiclesEnabled", true);
        return body;
    }

    static Project fromJsonText(String text) throws JSONException { return Project.fromJson(new JSONObject(text)); }
    static String cleanText(String value, int max, String fallback) {
        String clean = value == null ? "" : value.replace('\n', ' ').replace('\r', ' ').trim();
        if (clean.isEmpty()) clean = fallback;
        return clean.length() > max ? clean.substring(0, max) : clean;
    }
    static float clamp(float value, float min, float max) { return Math.max(min, Math.min(max, value)); }
    private static float finite(double value, double fallback) {
        return Double.isNaN(value) || Double.isInfinite(value) ? (float) fallback : (float) value;
    }
}