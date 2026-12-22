package com.flingengine.game;

import org.luaj.vm2.Globals;
import org.luaj.vm2.LuaError;
import org.luaj.vm2.LuaTable;
import org.luaj.vm2.LuaValue;
import org.luaj.vm2.Varargs;
import org.luaj.vm2.lib.ThreeArgFunction;
import org.luaj.vm2.lib.TwoArgFunction;
import org.luaj.vm2.lib.VarArgFunction;
import org.luaj.vm2.lib.jse.JsePlatform;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Map;

/** Sandboxed, on-device Lua ScriptService used by local Robad Studio projects. */
final class LocalScriptService implements AutoCloseable {
    interface Listener { void onWorldChanged(); void onOutput(String message); }
    private final StudioProjectStore.Project project;
    private final Listener listener;
    private final ArrayList<LuaValue> heartbeatCallbacks = new ArrayList<>();
    private final Map<String, LuaTable> partTables = new HashMap<>();
    private Globals globals;
    private boolean started, failed, hasPlayerJoinHandler;

    LocalScriptService(StudioProjectStore.Project project, Listener listener) {
        this.project = project; this.listener = listener;
    }

    void start(String source, String playerName) throws Exception {
        closeRuntime();
        if (source == null || source.trim().isEmpty()) throw new IllegalArgumentException("El LocalScript está vacío.");
        if (source.length() > 6000) throw new IllegalArgumentException("El script supera el máximo de 6000 caracteres.");
        if (source.matches("(?is).*\\b(while|repeat)\\b.*")) {
            throw new IllegalArgumentException("Usa ScriptService.Heartbeat:Connect(...) en lugar de bucles while/repeat.");
        }

        globals = JsePlatform.standardGlobals();
        globals.set("io", LuaValue.NIL); globals.set("os", LuaValue.NIL);
        globals.set("luajava", LuaValue.NIL); globals.set("package", LuaValue.NIL);
        globals.set("debug", LuaValue.NIL); globals.set("require", LuaValue.NIL);
        globals.set("dofile", LuaValue.NIL); globals.set("loadfile", LuaValue.NIL);
        globals.set("load", LuaValue.NIL); globals.set("loadstring", LuaValue.NIL); globals.set("coroutine", LuaValue.NIL);

        LuaTable workspace = createWorkspace();
        LuaTable scriptService = createScriptService();
        LuaTable game = new LuaTable();
        game.set("GetService", new TwoArgFunction() {
            @Override public LuaValue call(LuaValue self, LuaValue serviceName) {
                String name = serviceName.optjstring("");
                if ("Workspace".equals(name)) return workspace;
                if ("ScriptService".equals(name) || "RunService".equals(name)) return scriptService;
                return LuaValue.NIL;
            }
        });
        globals.set("game", game); globals.set("workspace", workspace);
        globals.set("Workspace", workspace); globals.set("ScriptService", scriptService);
        globals.set("RunService", scriptService); globals.set("Vector3", createVector3());
        globals.set("CFrame", createCFrame());
        globals.set("print", new VarArgFunction() {
            @Override public Varargs invoke(Varargs args) {
                StringBuilder output = new StringBuilder();
                for (int i = 1; i <= args.narg(); i++) {
                    if (i > 1) output.append(' ');
                    output.append(args.arg(i).tojstring());
                }
                emit(output.toString());
                return LuaValue.NIL;
            }
        });
        try {
            globals.load(source, "RobadLocalScript").call();
            LuaValue joinHandler = globals.get("onPlayerJoin");
            hasPlayerJoinHandler = joinHandler.isfunction();
            if (hasPlayerJoinHandler) {
                joinHandler.call(LuaValue.valueOf(playerName == null || playerName.trim().isEmpty() ? "Jugador local" : playerName));
            }
            started = true; failed = false; emit("ScriptService local iniciado.");
        } catch (LuaError error) {
            failed = true; throw new IllegalArgumentException("Error de Lua: " + error.getMessage(), error);
        } catch (RuntimeException error) {
            failed = true; throw new IllegalArgumentException("No se pudo iniciar el LocalScript: " + error.getMessage(), error);
        }
    }

    private LuaTable createWorkspace() {
        LuaTable workspace = new LuaTable();
        workspace.set("WaitForChild", new TwoArgFunction() {
            @Override public LuaValue call(LuaValue self, LuaValue name) {
                LuaTable found = findPart(name.optjstring(""));
                if (found == null) throw new LuaError("No existe el bloque " + name.tojstring() + " en Workspace.");
                return found;
            }
        });
        workspace.set("FindFirstChild", new TwoArgFunction() {
            @Override public LuaValue call(LuaValue self, LuaValue name) {
                LuaTable found = findPart(name.optjstring(""));
                return found == null ? LuaValue.NIL : found;
            }
        });
        return workspace;
    }

    private LuaTable findPart(String name) {
        LuaTable cached = partTables.get(name);
        if (cached != null) return cached;
        for (StudioProjectStore.Part part : project.blocks) if (part.name.equals(name)) {
            LuaTable table = createPartTable(part); partTables.put(name, table); return table;
        }
        return null;
    }

    private LuaTable createPartTable(StudioProjectStore.Part part) {
        LuaTable table = new LuaTable();
        LuaTable meta = new LuaTable();
        meta.set("__index", new TwoArgFunction() {
            @Override public LuaValue call(LuaValue self, LuaValue keyValue) {
                String key = keyValue.optjstring("");
                if ("Name".equals(key)) return LuaValue.valueOf(part.name);
                if ("Position".equals(key)) return vector3(part.x, part.y, part.z);
                if ("RotationY".equals(key)) return LuaValue.valueOf(part.ry);
                if ("CFrame".equals(key)) return cframeValue(part);
                if ("Anchored".equals(key)) return LuaValue.valueOf(part.anchored);
                return LuaValue.NIL;
            }
        });
        meta.set("__newindex", new ThreeArgFunction() {
            @Override public LuaValue call(LuaValue self, LuaValue keyValue, LuaValue value) {
                String key = keyValue.optjstring("");
                if ("RotationY".equals(key)) {
                    part.ry = (float) value.optdouble(part.ry); changed();
                } else if ("Position".equals(key)) {
                    part.x = (float) value.get("X").optdouble(part.x);
                    part.y = (float) value.get("Y").optdouble(part.y);
                    part.z = (float) value.get("Z").optdouble(part.z); changed();
                } else if ("CFrame".equals(key)) {
                    LuaValue position = value.get("Position");
                    if (!position.isnil()) {
                        part.x = (float) position.get("X").optdouble(part.x);
                        part.y = (float) position.get("Y").optdouble(part.y);
                        part.z = (float) position.get("Z").optdouble(part.z);
                    } else {
                        part.x = (float) value.get("X").optdouble(part.x);
                        part.y = (float) value.get("Y").optdouble(part.y);
                        part.z = (float) value.get("Z").optdouble(part.z);
                    }
                    part.ry = (float) value.get("RY").optdouble(part.ry); changed();
                }
                return LuaValue.NIL;
            }
        });
        table.setmetatable(meta);
        return table;
    }

    private LuaTable createScriptService() {
        LuaTable service = new LuaTable();
        LuaTable heartbeat = new LuaTable();
        heartbeat.set("Connect", new TwoArgFunction() {
            @Override public LuaValue call(LuaValue self, LuaValue callback) {
                if (!callback.isfunction()) throw new LuaError("Heartbeat:Connect necesita una función.");
                if (heartbeatCallbacks.size() >= 32) throw new LuaError("Un LocalScript admite hasta 32 conexiones Heartbeat.");
                heartbeatCallbacks.add(callback); return LuaValue.TRUE;
            }
        });
        service.set("Heartbeat", heartbeat);
        service.set("Name", LuaValue.valueOf("ScriptService"));
        return service;
    }

    private LuaTable createVector3() {
        LuaTable vector = new LuaTable();
        vector.set("new", new VarArgFunction() {
            @Override public Varargs invoke(Varargs args) {
                return vector3(args.arg(1).optdouble(0), args.arg(2).optdouble(0), args.arg(3).optdouble(0));
            }
        });
        vector.set("zero", vector3(0, 0, 0));
        return vector;
    }

    private LuaTable createCFrame() {
        LuaTable cframe = new LuaTable();
        cframe.set("new", new VarArgFunction() {
            @Override public Varargs invoke(Varargs args) {
                double x = args.arg(1).optdouble(0), y = args.arg(2).optdouble(0), z = args.arg(3).optdouble(0);
                LuaTable result = new LuaTable();
                result.set("Position", vector3(x, y, z));
                result.set("X", LuaValue.valueOf(x)); result.set("Y", LuaValue.valueOf(y)); result.set("Z", LuaValue.valueOf(z));
                result.set("RX", LuaValue.valueOf(args.arg(4).optdouble(0)));
                result.set("RY", LuaValue.valueOf(args.arg(5).optdouble(0)));
                result.set("RZ", LuaValue.valueOf(args.arg(6).optdouble(0)));
                return result;
            }
        });
        return cframe;
    }

    private LuaTable cframeValue(StudioProjectStore.Part part) {
        LuaTable result = new LuaTable();
        result.set("Position", vector3(part.x, part.y, part.z));
        result.set("X", LuaValue.valueOf(part.x)); result.set("Y", LuaValue.valueOf(part.y)); result.set("Z", LuaValue.valueOf(part.z));
        result.set("RX", LuaValue.ZERO); result.set("RY", LuaValue.valueOf(part.ry)); result.set("RZ", LuaValue.ZERO);
        return result;
    }

    private LuaTable vector3(double x, double y, double z) {
        LuaTable result = new LuaTable();
        result.set("X", LuaValue.valueOf(x)); result.set("Y", LuaValue.valueOf(y)); result.set("Z", LuaValue.valueOf(z));
        return result;
    }

    void step(float deltaSeconds) {
        if (!started || failed || globals == null) return;
        float dt = Math.max(0f, Math.min(0.05f, deltaSeconds));
        try {
            ArrayList<LuaValue> callbacks = new ArrayList<>(heartbeatCallbacks);
            for (LuaValue callback : callbacks) callback.call(LuaValue.valueOf(dt));
        } catch (LuaError error) {
            failed = true; heartbeatCallbacks.clear(); emit("Script detenido: " + error.getMessage());
        } catch (RuntimeException error) {
            failed = true; heartbeatCallbacks.clear(); emit("Script detenido por un error local.");
        }
    }

    boolean hasPlayerJoinHandler() { return hasPlayerJoinHandler; }
    boolean isRunning() { return started && !failed; }
    private void changed() { if (listener != null) listener.onWorldChanged(); }
    private void emit(String message) { if (listener != null) listener.onOutput(message == null ? "" : message); }

    private void closeRuntime() {
        started = false; failed = false; hasPlayerJoinHandler = false;
        heartbeatCallbacks.clear(); partTables.clear();
        if (globals != null) {
            globals.set("io", LuaValue.NIL); globals.set("os", LuaValue.NIL);
            globals.set("luajava", LuaValue.NIL); globals.set("package", LuaValue.NIL);
            globals.set("debug", LuaValue.NIL);
        }
        globals = null;
    }
    @Override public void close() { closeRuntime(); }
}