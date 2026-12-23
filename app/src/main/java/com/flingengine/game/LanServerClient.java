package com.flingengine.game;

import android.os.SystemClock;

import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.EOFException;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** Authenticated LAN request for published game rooms and their player roster. */
public final class LanServerClient {
    private static final int MAX_MESSAGE_BYTES = 256 * 1024;

    public static final class Room {
        public final String instanceId;
        public final List<String> players;
        Room(String instanceId, List<String> players) {
            this.instanceId = instanceId;
            this.players = Collections.unmodifiableList(players);
        }
    }

    private static final class Message {
        final int type;
        final String payload;
        Message(int type, String payload) { this.type = type; this.payload = payload; }
    }

    private LanServerClient() { }

    public static List<Room> fetchRooms(LanDiscoveryManager.LanServer server, String gameId,
                                         String username, String password, int timeoutMs) throws IOException {
        if (server == null || server.host == null || gameId == null
                || !gameId.matches("[A-Za-z0-9._-]{1,100}")
                || username == null || !username.matches("[A-Za-z0-9_]{3,16}")
                || password == null || password.isEmpty()) {
            throw new IOException("La sesión o el servidor Wi-Fi no son válidos.");
        }
        final long deadline = SystemClock.elapsedRealtime() + Math.max(1, timeoutMs);
        try (Socket socket = new Socket()) {
            socket.connect(new InetSocketAddress(server.host, server.port), remaining(deadline));
            socket.setTcpNoDelay(true);
            DataInputStream input = new DataInputStream(socket.getInputStream());
            DataOutputStream output = new DataOutputStream(socket.getOutputStream());
            writeFrame(output, 2, username + "|" + password);
            Message auth = readMessage(input, socket, deadline);
            if (auth.type != 3) throw new IOException("No se pudo autenticar en el servidor Wi-Fi: " + auth.payload);
            writeFrame(output, 22, gameId);
            Message response = readMessage(input, socket, deadline);
            if (response.type == 99) throw new IOException("Server error: " + response.payload);
            if (response.type != 23) throw new IOException("El servidor no devolvió la lista de salas.");
            return parseRooms(response.payload);
        } catch (java.net.SocketTimeoutException timeout) {
            throw new IOException("Connection error: el servidor no respondió en 7 segundos.", timeout);
        }
    }

    private static int remaining(long deadline) throws IOException {
        long left = deadline - SystemClock.elapsedRealtime();
        if (left <= 0) throw new java.net.SocketTimeoutException("Connection error: timeout de 7 segundos.");
        return (int) Math.min(Integer.MAX_VALUE, Math.max(1L, left));
    }

    private static void writeFrame(DataOutputStream output, int type, String payload) throws IOException {
        byte[] bytes = (type + "|" + payload).getBytes(StandardCharsets.UTF_8);
        if (bytes.length == 0 || bytes.length > MAX_MESSAGE_BYTES) throw new IOException("Solicitud LAN demasiado grande.");
        output.writeInt(bytes.length);
        output.write(bytes);
        output.flush();
    }

    private static Message readMessage(DataInputStream input, Socket socket, long deadline) throws IOException {
        socket.setSoTimeout(remaining(deadline));
        int length;
        try { length = input.readInt(); }
        catch (EOFException closed) { throw new IOException("Server error: el servidor Wi-Fi cerró la conexión.", closed); }
        if (length <= 0 || length > MAX_MESSAGE_BYTES) throw new IOException("El servidor envió un mensaje inválido.");
        byte[] body = new byte[length];
        socket.setSoTimeout(remaining(deadline));
        input.readFully(body);
        String decoded = new String(body, StandardCharsets.UTF_8);
        int separator = decoded.indexOf('|');
        if (separator <= 0) throw new IOException("Respuesta LAN inválida.");
        int type;
        try { type = Integer.parseInt(decoded.substring(0, separator)); }
        catch (NumberFormatException invalid) { throw new IOException("Tipo de mensaje LAN inválido.", invalid); }
        return new Message(type, decoded.substring(separator + 1));
    }

    private static List<Room> parseRooms(String payload) throws IOException {
        List<Room> rooms = new ArrayList<>();
        if (payload == null || payload.isEmpty()) return rooms;
        for (String item : payload.split(";", -1)) {
            int divider = item.indexOf('|');
            if (divider <= 0) continue;
            String id = item.substring(0, divider);
            if (!id.matches("[A-Za-z0-9._-]{1,100}")) continue;
            List<String> players = new ArrayList<>();
            String roster = item.substring(divider + 1);
            if (!roster.isEmpty()) {
                for (String name : roster.split(",")) {
                    if (name.matches("[A-Za-z0-9_]{3,16}") && !players.contains(name)) players.add(name);
                    if (players.size() >= 12) break;
                }
            }
            rooms.add(new Room(id, players));
        }
        if (rooms.isEmpty()) throw new IOException("El servidor no anunció ninguna sala disponible.");
        return rooms;
    }
}
