package com.flingengine.game;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Log;

import java.net.InetSocketAddress;
import java.net.Socket;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Starts the user's existing Robad Termux servers without opening the Termux
 * terminal UI. Termux must be installed, allow-external-apps must be enabled,
 * and Robad must have com.termux.permission.RUN_COMMAND granted by the user.
 */
public final class TermuxServerBootstrap {
    private static final String TAG = "RobadTermux";
    public static final String RUN_COMMAND_PERMISSION = "com.termux.permission.RUN_COMMAND";
    private static final String TERMUX_PACKAGE = "com.termux";
    private static final String RUN_COMMAND_ACTION = "com.termux.RUN_COMMAND";
    private static final String RUN_COMMAND_SERVICE = "com.termux.app.RunCommandService";
    private static final String TERMUX_PREFIX = "/data/data/com.termux/files/usr";
    private static final String TERMUX_HOME = "/data/data/com.termux/files/home";
    private static final long TCP_PROBE_TIMEOUT_MS = 700L;
    private static final AtomicBoolean launchRequested = new AtomicBoolean(false);

    public enum LaunchStatus {
        NOT_LOCAL,
        ALREADY_RUNNING,
        STARTED,
        ALREADY_REQUESTED,
        TERMUX_NOT_INSTALLED,
        PERMISSION_REQUIRED,
        START_FAILED
    }

    private TermuxServerBootstrap() { }

    public static boolean isManagedLocalServer(String host, int port) {
        if (port != 7777 || host == null) return false;
        String normalized = host.trim();
        return "127.0.0.1".equals(normalized)
                || "localhost".equalsIgnoreCase(normalized)
                || "::1".equals(normalized);
    }

    public static LaunchStatus startIfNeeded(Context context, String host, int port) {
        if (!isManagedLocalServer(host, port)) return LaunchStatus.NOT_LOCAL;

        // A server that the user already started in Termux must remain usable
        // without granting the separate permission needed only for auto-start.
        if (isTcpAvailable(host, port)) return LaunchStatus.ALREADY_RUNNING;

        if (!isTermuxInstalled(context)) return LaunchStatus.TERMUX_NOT_INSTALLED;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                && context.checkSelfPermission(RUN_COMMAND_PERMISSION) != PackageManager.PERMISSION_GRANTED) {
            return LaunchStatus.PERMISSION_REQUIRED;
        }
        if (!launchRequested.compareAndSet(false, true)) return LaunchStatus.ALREADY_REQUESTED;

        String shellScript = buildShellScript();
        Intent intent = new Intent(RUN_COMMAND_ACTION);
        intent.setClassName(TERMUX_PACKAGE, RUN_COMMAND_SERVICE);
        intent.putExtra("com.termux.RUN_COMMAND_PATH", TERMUX_PREFIX + "/bin/bash");
        intent.putExtra("com.termux.RUN_COMMAND_ARGUMENTS", new String[]{"-lc", shellScript});
        intent.putExtra("com.termux.RUN_COMMAND_WORKDIR", TERMUX_HOME);
        intent.putExtra("com.termux.RUN_COMMAND_BACKGROUND", true);
        intent.putExtra("com.termux.RUN_COMMAND_SESSION_ACTION", "0");
        intent.addFlags(Intent.FLAG_INCLUDE_STOPPED_PACKAGES);

        try {
            context.startService(intent);
            Log.i(TAG, "Requested automatic Robad server startup through Termux RUN_COMMAND.");
            return LaunchStatus.STARTED;
        } catch (RuntimeException error) {
            launchRequested.set(false);
            Log.e(TAG, "Termux rejected the automatic server start request.", error);
            return LaunchStatus.START_FAILED;
        }
    }

    private static boolean isTcpAvailable(String host, int port) {
        try (Socket socket = new Socket()) {
            socket.connect(new InetSocketAddress(host, port), 350);
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    public static boolean waitForTcp(String host, int port, long timeoutMs) {
        long deadline = System.currentTimeMillis() + Math.max(0L, timeoutMs);
        do {
            try (Socket socket = new Socket()) {
                socket.connect(new InetSocketAddress(host, port), (int) TCP_PROBE_TIMEOUT_MS);
                return true;
            } catch (Exception ignored) {
                try {
                    Thread.sleep(500L);
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    return false;
                }
            }
        } while (System.currentTimeMillis() < deadline);
        return false;
    }

    public static void resetLaunchGuard() {
        launchRequested.set(false);
    }

    private static boolean isTermuxInstalled(Context context) {
        try {
            context.getPackageManager().getApplicationInfo(TERMUX_PACKAGE, 0);
            return true;
        } catch (PackageManager.NameNotFoundException missing) {
            return false;
        }
    }

    private static String buildShellScript() {
        return "set -eu; "
                + "ROOT=''; "
                + "for d in "
                + "\"$HOME/FlingEngine_v0.5.26\" "
                + "\"$HOME/FlingEngine_v0.5.25\" "
                + "\"$HOME/FlingEngine_v0.5.24\" "
                + "\"$HOME/FlingEngine_v0.5.18\" "
                + "\"$HOME/FlingEngine_v0.5.15\" "
                + "\"$HOME/FlingEngine\"; do "
                + "if [ -f \"$d/start-all-termux.sh\" ]; then ROOT=\"$d\"; break; fi; "
                + "done; "
                + "if [ -z \"$ROOT\" ]; then "
                + "SCRIPT=\"$(find \"$HOME\" -maxdepth 4 -type f -name start-all-termux.sh -print -quit 2>/dev/null || true)\"; "
                + "if [ -n \"$SCRIPT\" ]; then ROOT=\"${SCRIPT%/start-all-termux.sh}\"; fi; "
                + "fi; "
                + "if [ -z \"$ROOT\" ] || [ ! -f \"$ROOT/start-all-termux.sh\" ]; then "
                + "echo 'No se encontró start-all-termux.sh dentro de HOME de Termux.'; exit 23; "
                + "fi; "
                + "WEB_OK=0; TCP_OK=0; "
                + "if command -v curl >/dev/null 2>&1 "
                + "&& curl -fsS --max-time 2 http://127.0.0.1:8081/api/status 2>/dev/null "
                + "| grep -q '\"version\":\"1.9.113\"'; then WEB_OK=1; fi; "
                + "if command -v node >/dev/null 2>&1 && node -e "
                + "'const net=require(\"node:net\");const s=net.createConnection({host:\"127.0.0.1\",port:7777});"
                + "s.setTimeout(800);s.on(\"connect\",()=>{s.destroy();process.exit(0)});"
                + "s.on(\"error\",()=>process.exit(1));s.on(\"timeout\",()=>{s.destroy();process.exit(1)})' "
                + ">/dev/null 2>&1; then TCP_OK=1; fi; "
                + "if [ \"$WEB_OK\" = 1 ] && [ \"$TCP_OK\" = 1 ]; then exit 0; fi; "
                + "LOCK_DIR=\"$ROOT/.robad-auto-start.lock\"; "
                + "if [ -d \"$LOCK_DIR\" ]; then "
                + "LOCK_PID=\"$(cat \"$LOCK_DIR/pid\" 2>/dev/null || true)\"; "
                + "if [ -n \"$LOCK_PID\" ] && kill -0 \"$LOCK_PID\" 2>/dev/null; then exit 0; fi; "
                + "rm -f \"$LOCK_DIR/pid\"; rmdir \"$LOCK_DIR\" 2>/dev/null || true; fi; "
                + "if ! mkdir \"$LOCK_DIR\" 2>/dev/null; then exit 0; fi; "
                + "nohup bash \"$ROOT/start-all-termux.sh\" 7777 "
                + ">> \"$ROOT/robad-auto-start.log\" 2>&1 </dev/null & "
                + "echo $! > \"$LOCK_DIR/pid\"; "
                + "echo ROBAD_START_REQUESTED";
    }
}
