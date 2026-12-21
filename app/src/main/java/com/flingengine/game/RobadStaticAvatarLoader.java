package com.flingengine.game;

import android.content.Context;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.zip.InflaterInputStream;

/**
 * Loads Robad's baked, non-animated default avatar.
 *
 * The source GLB is converted offline into a compact mesh with its Casual_Walk
 * animation removed and a fixed arm pose baked into the vertex data.
 */
final class RobadStaticAvatarLoader {
    private static final int MAX_UNCOMPRESSED_BYTES = 1_000_000;
    private static final int MAX_VERTICES = 20_000;
    private static final int MAX_INDICES = 90_000;
    private static final int FLOATS_PER_VERTEX = 10;

    static final class MeshData {
        final float[] vertices;
        final int[] indices;

        MeshData(float[] vertices, int[] indices) {
            this.vertices = vertices;
            this.indices = indices;
        }
    }

    private RobadStaticAvatarLoader() { }

    static MeshData load(Context context) throws IOException {
        final byte[] packed;
        try (InputStream input = context.getAssets().open("robad-default-avatar.rba");
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            int read;
            while ((read = input.read(buffer)) != -1) {
                output.write(buffer, 0, read);
                if (output.size() > MAX_UNCOMPRESSED_BYTES) {
                    throw new IOException("El avatar estático de Robad supera el límite permitido.");
                }
            }
            packed = output.toByteArray();
        }

        if (packed.length < 12 || packed[0] != 'R' || packed[1] != 'B' ||
                packed[2] != 'A' || packed[3] != 'Z') {
            throw new IOException("El archivo del avatar Robad no tiene una cabecera válida.");
        }

        ByteBuffer packedHeader = ByteBuffer.wrap(packed).order(ByteOrder.LITTLE_ENDIAN);
        packedHeader.position(4);
        int expectedSize = packedHeader.getInt();
        if (expectedSize < 16 || expectedSize > MAX_UNCOMPRESSED_BYTES) {
            throw new IOException("El tamaño declarado del avatar Robad no es válido.");
        }

        final byte[] payload;
        try (InflaterInputStream inflater = new InflaterInputStream(
                new ByteArrayInputStream(packed, 8, packed.length - 8));
             ByteArrayOutputStream output = new ByteArrayOutputStream(expectedSize)) {
            byte[] buffer = new byte[8192];
            int read;
            while ((read = inflater.read(buffer)) != -1) {
                output.write(buffer, 0, read);
                if (output.size() > expectedSize) {
                    throw new IOException("El avatar Robad está dañado: tamaño descomprimido excesivo.");
                }
            }
            payload = output.toByteArray();
        }
        if (payload.length != expectedSize) {
            throw new IOException("El avatar Robad está incompleto.");
        }

        ByteBuffer data = ByteBuffer.wrap(payload).order(ByteOrder.LITTLE_ENDIAN);
        if (data.get() != 'R' || data.get() != 'B' || data.get() != 'A' || data.get() != 'V') {
            throw new IOException("La malla estática de Robad tiene una cabecera desconocida.");
        }
        int vertexCount = data.getInt();
        int indexCount = data.getInt();
        if (vertexCount < 3 || vertexCount > MAX_VERTICES ||
                indexCount < 3 || indexCount > MAX_INDICES || indexCount % 3 != 0) {
            throw new IOException("La cantidad de vértices o triángulos del avatar no es válida.");
        }

        long expectedPayload = 12L + (long) vertexCount * 16L + (long) indexCount * 2L;
        if (expectedPayload != payload.length) {
            throw new IOException("Los datos de la malla Robad no coinciden con su cabecera.");
        }

        float[] vertices = new float[vertexCount * FLOATS_PER_VERTEX];
        for (int i = 0; i < vertexCount; i++) {
            int base = i * FLOATS_PER_VERTEX;
            for (int c = 0; c < 6; c++) {
                vertices[base + c] = halfToFloat(data.getShort());
            }
            for (int c = 0; c < 4; c++) {
                vertices[base + 6 + c] = (data.get() & 0xFF) / 255f;
            }
            for (int c = 0; c < FLOATS_PER_VERTEX; c++) {
                float value = vertices[base + c];
                if (Float.isNaN(value) || Float.isInfinite(value)) {
                    throw new IOException("El avatar Robad contiene un vértice no válido.");
                }
            }
        }

        int[] indices = new int[indexCount];
        for (int i = 0; i < indexCount; i++) {
            int index = data.getShort() & 0xFFFF;
            if (index >= vertexCount) {
                throw new IOException("El avatar Robad apunta a un vértice inexistente.");
            }
            indices[i] = index;
        }
        return new MeshData(vertices, indices);
    }

    private static float halfToFloat(short half) {
        int bits = half & 0xFFFF;
        int sign = (bits & 0x8000) << 16;
        int exponent = (bits >>> 10) & 0x1F;
        int mantissa = bits & 0x03FF;
        int result;

        if (exponent == 0) {
            if (mantissa == 0) {
                result = sign;
            } else {
                int shift = 0;
                while ((mantissa & 0x0400) == 0) {
                    mantissa <<= 1;
                    shift++;
                }
                mantissa &= 0x03FF;
                int exp32 = 127 - 15 - shift + 1;
                result = sign | (exp32 << 23) | (mantissa << 13);
            }
        } else if (exponent == 0x1F) {
            result = sign | 0x7F800000 | (mantissa << 13);
        } else {
            result = sign | ((exponent + 112) << 23) | (mantissa << 13);
        }
        return Float.intBitsToFloat(result);
    }
}
