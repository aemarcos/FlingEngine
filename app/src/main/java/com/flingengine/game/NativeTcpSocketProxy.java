package com.flingengine.game;

import android.util.Log;

import java.io.Closeable;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.SocketAddress;
import java.net.SocketException;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Local TCP endpoint for the native C++ game client, tunneled through the
 * authenticated Socket.IO connection to Robad's HTTPS/WSS public origin.
 * The native TCP game port is never exposed to the Internet.
 */
public final class NativeTcpSocketProxy implements Closeable {
    private static final String TAG = "RobadNativeProxy";
    private static final int MAX_CHUNK_BYTES = 48 * 1024;
    private static final long READY_TIMEOUT_SECONDS = 25L;

    private final ServerSocket listener;
    private final io.socket.client.Socket remote;
    private final CountDownLatch remoteReady = new CountDownLatch(1);
    private final AtomicBoolean closed = new AtomicBoolean(false);
    private final Object localWriteLock = new Object();

    private volatile java.net.Socket localClient;
    private volatile OutputStream localOutput;
    private volatile String startupError;

    public NativeTcpSocketProxy(String apiBase, String sessionToken, String gameId) throws IOException {
        this(apiBase, sessionToken, gameId, "default");
    }

    public NativeTcpSocketProxy(String apiBase, String sessionToken, String gameId, String instanceId) throws IOException {
        if (apiBase == null || !apiBase.startsWith("https://")) {
            throw new IOException("El servidor público de Robad debe usar HTTPS.");
        }
        if (sessionToken == null || !sessionToken.matches("[a-fA-F0-9]{64}")) {
            throw new IOException("No hay una sesión válida de Robad para el túnel del juego.");
        }
        if (gameId == null || !gameId.matches("[A-Za-z0-9._-]{1,100}")) {
            throw new IOException("El identificador del juego no es válido.");
        }
        if (instanceId == null || !instanceId.matches("[A-Za-z0-9._-]{1,100}")) {
            throw new IOException("El identificador del servidor no es válido.");
        }

        listener = new ServerSocket();
        listener.setReuseAddress(false);
        SocketAddress loopback = new InetSocketAddress(InetAddress.getByName("127.0.0.1"), 0);
        listener.bind(loopback, 1);

        io.socket.client.IO.Options options = new io.socket.client.IO.Options();
        options.forceNew = true;
        options.reconnection = false;
        options.timeout = 15000;
        options.auth = new HashMap<>();
        options.auth.put("token", sessionToken);
        options.auth.put("gameId", gameId);
        options.auth.put("instanceId", instanceId);
        options.auth.put("nativeTcp", "true");

        try {
            remote = io.socket.client.IO.socket(apiBase, options);
        } catch (Exception error) {
            try { listener.close(); } catch (IOException ignored) { }
            throw new IOException("No se pudo crear el enlace WSS de Robad.", error);
        }

        remote.on("native-tcp:ready", args -> remoteReady.countDown());
        remote.on("native-tcp:data", this::writeToNativeClient);
        remote.on("native-tcp:error", args -> fail(errorText(args, "El servidor nativo no está disponible.")));
        remote.on(io.socket.client.Socket.EVENT_CONNECT_ERROR,
                args -> fail(errorText(args, "No se pudo conectar al servidor público de Robad.")));
        remote.on(io.socket.client.Socket.EVENT_DISCONNECT,
                args -> {
                    if (!closed.get()) fail("Se perdió la conexión segura con el servidor de Robad.");
                });
    }

    public int start() {
        Thread acceptThread = new Thread(this::acceptAndForward, "RobadNativeProxy");
        acceptThread.setDaemon(true);
        acceptThread.start();
        remote.connect();
        return listener.getLocalPort();
    }

    public String getStartupError() {
        return startupError;
    }

    private void acceptAndForward() {
        java.net.Socket client = null;
        try {
            client = listener.accept();
            if (closed.get()) {
                client.close();
                return;
            }
            client.setTcpNoDelay(true);
            client.setKeepAlive(true);
            localClient = client;
            localOutput = client.getOutputStream();

            if (!remoteReady.await(READY_TIMEOUT_SECONDS, TimeUnit.SECONDS)) {
                throw new IOException("El túnel WSS no respondió dentro del tiempo esperado.");
            }

            InputStream input = client.getInputStream();
            byte[] buffer = new byte[MAX_CHUNK_BYTES];
            int count;
            while (!closed.get() && (count = input.read(buffer)) != -1) {
                if (count == 0) continue;
                if (!remote.connected()) {
                    throw new IOException("La conexión WSS se cerró durante la partida.");
                }
                byte[] chunk = Arrays.copyOf(buffer, count);
                remote.emit("native-tcp:data", chunk);
            }
        } catch (Exception error) {
            if (!closed.get()) fail(error.getMessage() == null ? "Se cerró la conexión del juego." : error.getMessage());
        } finally {
            closeLocalClient();
        }
    }

    private void writeToNativeClient(Object... args) {
        if (closed.get() || args == null || args.length == 0) return;
        Object payload = args[0];
        byte[] bytes = null;
        if (payload instanceof byte[]) {
            bytes = (byte[]) payload;
        } else if (payload instanceof java.nio.ByteBuffer) {
            java.nio.ByteBuffer source = ((java.nio.ByteBuffer) payload).slice();
            bytes = new byte[source.remaining()];
            source.get(bytes);
        }
        if (bytes == null || bytes.length == 0 || bytes.length > MAX_CHUNK_BYTES) {
            fail("El servidor envió un bloque de red inválido.");
            return;
        }
        OutputStream output = localOutput;
        if (output == null) return;
        try {
            synchronized (localWriteLock) {
                if (closed.get()) return;
                output.write(bytes);
                output.flush();
            }
        } catch (IOException error) {
            fail("No se pudieron recibir los datos de la partida.");
        }
    }

    private void fail(String message) {
        if (!closed.compareAndSet(false, true)) return;
        startupError = message;
        Log.e(TAG, message);
        remote.disconnect();
        remote.close();
        closeLocalClient();
        try { listener.close(); } catch (IOException ignored) { }
    }

    private void closeLocalClient() {
        java.net.Socket client = localClient;
        localClient = null;
        localOutput = null;
        if (client != null) {
            try { client.close(); } catch (IOException ignored) { }
        }
    }

    private static String errorText(Object[] args, String fallback) {
        if (args == null || args.length == 0 || args[0] == null) return fallback;
        Object first = args[0];
        if (first instanceof org.json.JSONObject) {
            String message = ((org.json.JSONObject) first).optString("message", "");
            if (!message.isEmpty()) return message;
        }
        String value = String.valueOf(first);
        return value.isEmpty() ? fallback : value;
    }

    @Override
    public void close() {
        if (!closed.compareAndSet(false, true)) return;
        remote.disconnect();
        remote.close();
        closeLocalClient();
        try { listener.close(); } catch (IOException ignored) { }
    }
}
