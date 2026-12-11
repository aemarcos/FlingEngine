package com.flingengine.game;

import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ConcurrentLinkedQueue;

/**
 * Java TCP bridge for the FlingEngine home screen.
 * Keeping this separate from libflingengine means the 3D renderer/NDK library
 * is not loaded until GameNativeActivity is opened for an actual game.
 * Wire format: 4-byte big-endian body length, then UTF-8 "type|payload".
 */
public final class NetBridge {
    private static final int MAX_MESSAGE_BYTES = 16 * 1024 * 1024;
    private static final int CONNECT_TIMEOUT_MS = 7000;

    private final Object writeLock = new Object();
    private final ConcurrentLinkedQueue<String> inbox = new ConcurrentLinkedQueue<>();
    private volatile Socket socket;
    private volatile DataOutputStream output;
    private volatile boolean connected;
    private volatile Thread readerThread;

    public boolean nativeConnect(String host, int port) {
        nativeDisconnect();
        if (host == null || host.trim().isEmpty() || port < 1 || port > 65535) return false;
        inbox.clear();
        Socket candidate = new Socket();
        try {
            candidate.connect(new InetSocketAddress(host.trim(), port), CONNECT_TIMEOUT_MS);
            candidate.setTcpNoDelay(true);
            candidate.setKeepAlive(true);
            DataInputStream input = new DataInputStream(candidate.getInputStream());
            DataOutputStream stream = new DataOutputStream(candidate.getOutputStream());
            socket = candidate;
            output = stream;
            connected = true;
            Thread reader = new Thread(() -> readLoop(candidate, input), "FlingEngine-NetReader");
            reader.setDaemon(true);
            readerThread = reader;
            reader.start();
            return true;
        } catch (IOException ex) {
            closeQuietly(candidate);
            socket = null;
            output = null;
            connected = false;
            return false;
        }
    }

    public boolean nativeIsConnected() {
        Socket current = socket;
        return connected && current != null && current.isConnected() && !current.isClosed();
    }

    public void nativeRegister(String user, String pass) {
        sendMessage(1, safe(user) + "|" + safe(pass));
    }

    public void nativeLogin(String user, String pass) {
        sendMessage(2, safe(user) + "|" + safe(pass));
    }

    public void nativeRequestGameList() {
        sendMessage(5, "");
    }

    /** Returns the oldest queued event as "type|payload", or null. */
    public String nativePollEvent() {
        return inbox.poll();
    }

    public void nativeDisconnect() {
        connected = false;
        Socket old = socket;
        socket = null;
        output = null;
        closeQuietly(old);
        Thread oldReader = readerThread;
        readerThread = null;
        if (oldReader != null && oldReader != Thread.currentThread()) {
            oldReader.interrupt();
        }
        inbox.clear();
    }

    private void sendMessage(int type, String payload) {
        DataOutputStream stream = output;
        if (!connected || stream == null) return;
        byte[] body = (type + "|" + payload).getBytes(StandardCharsets.UTF_8);
        if (body.length == 0 || body.length > MAX_MESSAGE_BYTES) return;
        synchronized (writeLock) {
            if (!connected || stream != output) return;
            try {
                stream.writeInt(body.length);
                stream.write(body);
                stream.flush();
            } catch (IOException ex) {
                connected = false;
                closeQuietly(socket);
            }
        }
    }

    private void readLoop(Socket owner, DataInputStream input) {
        try {
            while (connected && socket == owner && !Thread.currentThread().isInterrupted()) {
                int length = input.readInt();
                if (length <= 0 || length > MAX_MESSAGE_BYTES) break;
                byte[] body = new byte[length];
                input.readFully(body);
                String message = new String(body, StandardCharsets.UTF_8);
                if (message.indexOf('|') > 0) inbox.offer(message);
            }
        } catch (IOException ignored) {
            // A normal disconnect closes the stream and reaches this path.
        } finally {
            if (socket == owner) {
                connected = false;
                socket = null;
                output = null;
                closeQuietly(owner);
            }
        }
    }

    private static String safe(String value) {
        if (value == null) return "";
        return value.replace("|", "").replace("\r", "").replace("\n", "");
    }

    private static void closeQuietly(Socket value) {
        if (value == null) return;
        try { value.close(); } catch (IOException ignored) { }
    }
}
