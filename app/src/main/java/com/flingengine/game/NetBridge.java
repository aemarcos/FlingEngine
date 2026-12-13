package com.flingengine.game;

import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.ConcurrentLinkedQueue;
import javax.net.ssl.SSLParameters;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;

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
        try {
            final Socket candidate = openSocket(host.trim(), port);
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
            socket = null;
            output = null;
            connected = false;
            return false;
        }
    }

    /**
     * Public DNS names and public IPs must use TLS. Loopback and RFC1918 LAN
     * addresses remain plain TCP for the local Termux development workflow.
     */
    public static boolean requiresTls(String rawHost) {
        if (rawHost == null) return false;
        String host = rawHost.trim().toLowerCase(Locale.ROOT);
        if (host.startsWith("[") && host.endsWith("]")) host = host.substring(1, host.length() - 1);
        if (host.isEmpty() || "localhost".equals(host) || host.endsWith(".localhost") || host.endsWith(".local")) return false;
        if ("::1".equals(host) || host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80:")) return false;
        String[] octets = host.split("\\.");
        if (octets.length == 4) {
            try {
                int a = Integer.parseInt(octets[0]);
                int b = Integer.parseInt(octets[1]);
                if (a == 127 || a == 10 || (a == 192 && b == 168) ||
                        (a == 172 && b >= 16 && b <= 31) || (a == 169 && b == 254)) return false;
            } catch (NumberFormatException ignored) { }
        }
        return true;
    }

    private static Socket openSocket(String host, int port) throws IOException {
        if (!requiresTls(host)) {
            Socket plain = new Socket();
            try {
                plain.connect(new InetSocketAddress(host, port), CONNECT_TIMEOUT_MS);
                return plain;
            } catch (IOException error) {
                closeQuietly(plain);
                throw error;
            }
        }
        Socket raw = new Socket();
        try {
            raw.connect(new InetSocketAddress(host, port), CONNECT_TIMEOUT_MS);
            SSLSocket secure = (SSLSocket) ((SSLSocketFactory) SSLSocketFactory.getDefault())
                    .createSocket(raw, host, port, true);
            SSLParameters parameters = secure.getSSLParameters();
            parameters.setEndpointIdentificationAlgorithm("HTTPS");
            secure.setSSLParameters(parameters);
            secure.setSoTimeout(CONNECT_TIMEOUT_MS);
            secure.startHandshake();
            secure.setSoTimeout(0);
            return secure;
        } catch (IOException error) {
            closeQuietly(raw);
            throw error;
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
