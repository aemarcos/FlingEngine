package com.flingengine.game;

import org.json.JSONArray;
import org.json.JSONObject;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;

/**
 * Small, bounded GLB 2.0 static-mesh reader for the native R6 accessory slot.
 * It reads the first triangle primitive's POSITION and optional index accessors.
 * Rigged full-body avatars stay on the separate avatar pipeline.
 */
final class RobadGlbMeshLoader {
    private static final int GLB_MAGIC = 0x46546C67;
    private static final int JSON_CHUNK = 0x4E4F534A;
    private static final int BIN_CHUNK = 0x004E4942;
    private static final int MAX_VERTICES = 80000;
    private static final int MAX_INDICES = 240000;

    static final class MeshData {
        final float[] vertices;
        final int[] indices;
        final float[] placement;

        MeshData(float[] vertices, int[] indices, float[] placement) {
            this.vertices = vertices;
            this.indices = indices;
            this.placement = placement;
        }
    }

    private RobadGlbMeshLoader() { }

    static MeshData parse(byte[] glb, JSONObject placement) throws Exception {
        if (glb == null || glb.length < 32 || glb.length > 8 * 1024 * 1024) {
            throw new IllegalArgumentException("El modelo GLB está vacío o supera 8 MB.");
        }

        ByteBuffer file = ByteBuffer.wrap(glb).order(ByteOrder.LITTLE_ENDIAN);
        if (file.getInt(0) != GLB_MAGIC || file.getInt(4) != 2 || file.getInt(8) != glb.length) {
            throw new IllegalArgumentException("El archivo no es un GLB 2.0 completo.");
        }

        int offset = 12;
        JSONObject document = null;
        byte[] binary = null;
        while (offset + 8 <= glb.length) {
            int chunkLength = file.getInt(offset);
            int chunkType = file.getInt(offset + 4);
            offset += 8;
            if (chunkLength < 0 || chunkLength > glb.length - offset) {
                throw new IllegalArgumentException("El archivo GLB contiene un bloque dañado.");
            }
            if (chunkType == JSON_CHUNK) {
                String json = new String(glb, offset, chunkLength, java.nio.charset.StandardCharsets.UTF_8)
                        .replace(String.valueOf((char) 0), "").trim();
                document = new JSONObject(json);
            } else if (chunkType == BIN_CHUNK) {
                binary = new byte[chunkLength];
                System.arraycopy(glb, offset, binary, 0, chunkLength);
            }
            offset += chunkLength;
        }
        if (document == null || binary == null || !"2.0".equals(document.optJSONObject("asset") == null
                ? "" : document.optJSONObject("asset").optString("version"))) {
            throw new IllegalArgumentException("El GLB no contiene los bloques JSON y BIN requeridos.");
        }

        JSONArray meshes = document.optJSONArray("meshes");
        if (meshes == null || meshes.length() == 0) throw new IllegalArgumentException("El GLB no contiene una malla.");
        JSONObject mesh = meshes.optJSONObject(0);
        JSONArray primitives = mesh == null ? null : mesh.optJSONArray("primitives");
        if (primitives == null || primitives.length() == 0) throw new IllegalArgumentException("La malla no contiene triángulos.");
        JSONObject primitive = primitives.optJSONObject(0);
        if (primitive == null || primitive.optInt("mode", 4) != 4) {
            throw new IllegalArgumentException("El accesorio debe usar triángulos GLB.");
        }
        JSONObject attributes = primitive.optJSONObject("attributes");
        if (attributes == null) throw new IllegalArgumentException("La malla no incluye posiciones.");
        int positionAccessorIndex = attributes.optInt("POSITION", -1);
        JSONArray accessors = document.optJSONArray("accessors");
        JSONArray bufferViews = document.optJSONArray("bufferViews");
        if (accessors == null || bufferViews == null || positionAccessorIndex < 0 ||
                positionAccessorIndex >= accessors.length()) {
            throw new IllegalArgumentException("El GLB no contiene un accessor POSITION válido.");
        }

        JSONObject positionAccessor = accessors.getJSONObject(positionAccessorIndex);
        int componentType = positionAccessor.optInt("componentType", 0);
        int vertexCount = positionAccessor.optInt("count", 0);
        if (componentType != 5126 || !"VEC3".equals(positionAccessor.optString("type")) ||
                vertexCount < 3 || vertexCount > MAX_VERTICES) {
            throw new IllegalArgumentException("Las posiciones del modelo deben ser VEC3 float y tener menos de 80.000 vértices.");
        }
        int positionViewIndex = positionAccessor.optInt("bufferView", -1);
        if (positionViewIndex < 0 || positionViewIndex >= bufferViews.length()) {
            throw new IllegalArgumentException("El GLB apunta a una vista de vértices no válida.");
        }
        JSONObject positionView = bufferViews.getJSONObject(positionViewIndex);
        int positionBase = positionView.optInt("byteOffset", 0) + positionAccessor.optInt("byteOffset", 0);
        int stride = positionView.optInt("byteStride", 12);
        if (stride < 12 || positionBase < 0 ||
                (long) positionBase + (long) (vertexCount - 1) * stride + 12 > binary.length) {
            throw new IllegalArgumentException("El bloque de posiciones del GLB está incompleto.");
        }

        ByteBuffer bin = ByteBuffer.wrap(binary).order(ByteOrder.LITTLE_ENDIAN);
        float[] positions = new float[vertexCount * 3];
        float minX = Float.POSITIVE_INFINITY, minY = Float.POSITIVE_INFINITY, minZ = Float.POSITIVE_INFINITY;
        float maxX = Float.NEGATIVE_INFINITY, maxY = Float.NEGATIVE_INFINITY, maxZ = Float.NEGATIVE_INFINITY;
        for (int i = 0; i < vertexCount; i++) {
            int p = positionBase + i * stride;
            float x = bin.getFloat(p);
            float y = bin.getFloat(p + 4);
            float z = bin.getFloat(p + 8);
            if (!finite(x) || !finite(y) || !finite(z)) throw new IllegalArgumentException("El GLB contiene una posición no válida.");
            positions[i * 3] = x;
            positions[i * 3 + 1] = y;
            positions[i * 3 + 2] = z;
            minX = Math.min(minX, x); minY = Math.min(minY, y); minZ = Math.min(minZ, z);
            maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); maxZ = Math.max(maxZ, z);
        }

        int[] indices = readIndices(primitive, accessors, bufferViews, bin, vertexCount);
        if (indices.length < 3 || indices.length > MAX_INDICES || indices.length % 3 != 0) {
            throw new IllegalArgumentException("El GLB debe tener una cantidad segura de índices triangulares.");
        }

        double width = maxX - minX, height = maxY - minY, depth = maxZ - minZ;
        double maxDimension = Math.max(width, Math.max(height, depth));
        if (!(maxDimension > 0.00001) || !Double.isFinite(maxDimension)) {
            throw new IllegalArgumentException("El accesorio GLB no tiene tamaño visible.");
        }
        double centerX = (minX + maxX) * 0.5;
        double centerY = (minY + maxY) * 0.5;
        double centerZ = (minZ + maxZ) * 0.5;

        JSONObject safePlacement = placement == null ? new JSONObject() : placement;
        double size = clamp(safePlacement.optDouble("scale", 0.75), 0.15, 2.5);
        double factor = (0.62 * size) / maxDimension;
        float[] interleaved = new float[vertexCount * 6];
        for (int i = 0; i < vertexCount; i++) {
            interleaved[i * 6] = (float) ((positions[i * 3] - centerX) * factor);
            interleaved[i * 6 + 1] = (float) ((positions[i * 3 + 1] - centerY) * factor);
            interleaved[i * 6 + 2] = (float) ((positions[i * 3 + 2] - centerZ) * factor);
        }
        buildNormals(interleaved, indices);

        int attachment = attachmentIndex(safePlacement.optString("attachment", "head"));
        float[] nativePlacement = new float[]{
                attachment,
                1f,
                (float) clamp(safePlacement.optDouble("x", 0), -1.5, 1.5),
                (float) clamp(safePlacement.optDouble("y", 0), -1.5, 1.5),
                (float) clamp(safePlacement.optDouble("z", 0), -1.5, 1.5),
                (float) clamp(safePlacement.optDouble("rx", 0), -180, 180),
                (float) clamp(safePlacement.optDouble("ry", 0), -180, 180),
                (float) clamp(safePlacement.optDouble("rz", 0), -180, 180)
        };
        return new MeshData(interleaved, indices, nativePlacement);
    }

    private static int[] readIndices(JSONObject primitive, JSONArray accessors,
                                     JSONArray views, ByteBuffer bin, int vertexCount) throws Exception {
        if (!primitive.has("indices")) {
            if (vertexCount % 3 != 0) throw new IllegalArgumentException("La malla no tiene índices y sus vértices no forman triángulos.");
            int[] sequential = new int[vertexCount];
            for (int i = 0; i < vertexCount; i++) sequential[i] = i;
            return sequential;
        }
        int accessorIndex = primitive.optInt("indices", -1);
        if (accessorIndex < 0 || accessorIndex >= accessors.length()) throw new IllegalArgumentException("Índices GLB no válidos.");
        JSONObject accessor = accessors.getJSONObject(accessorIndex);
        int component = accessor.optInt("componentType", 0);
        if (!"SCALAR".equals(accessor.optString("type")) || (component != 5121 && component != 5123 && component != 5125)) {
            throw new IllegalArgumentException("El GLB usa un formato de índices no compatible.");
        }
        int count = accessor.optInt("count", 0);
        int viewIndex = accessor.optInt("bufferView", -1);
        if (count < 3 || count > MAX_INDICES || viewIndex < 0 || viewIndex >= views.length()) {
            throw new IllegalArgumentException("El GLB contiene una lista de índices no válida.");
        }
        JSONObject view = views.getJSONObject(viewIndex);
        int componentBytes = component == 5121 ? 1 : component == 5123 ? 2 : 4;
        int base = view.optInt("byteOffset", 0) + accessor.optInt("byteOffset", 0);
        int stride = view.optInt("byteStride", componentBytes);
        if (stride < componentBytes || base < 0 || (long) base + (long) (count - 1) * stride + componentBytes > bin.capacity()) {
            throw new IllegalArgumentException("El bloque de índices del GLB está incompleto.");
        }
        int[] output = new int[count];
        for (int i = 0; i < count; i++) {
            int offset = base + i * stride;
            long value;
            if (component == 5121) value = bin.get(offset) & 0xFF;
            else if (component == 5123) value = bin.getShort(offset) & 0xFFFF;
            else value = bin.getInt(offset) & 0xFFFFFFFFL;
            if (value >= vertexCount) throw new IllegalArgumentException("El GLB hace referencia a un vértice inexistente.");
            output[i] = (int) value;
        }
        return output;
    }

    private static void buildNormals(float[] vertices, int[] indices) {
        for (int i = 0; i < indices.length; i += 3) {
            int ia = indices[i] * 6;
            int ib = indices[i + 1] * 6;
            int ic = indices[i + 2] * 6;
            float abx = vertices[ib] - vertices[ia];
            float aby = vertices[ib + 1] - vertices[ia + 1];
            float abz = vertices[ib + 2] - vertices[ia + 2];
            float acx = vertices[ic] - vertices[ia];
            float acy = vertices[ic + 1] - vertices[ia + 1];
            float acz = vertices[ic + 2] - vertices[ia + 2];
            float nx = aby * acz - abz * acy;
            float ny = abz * acx - abx * acz;
            float nz = abx * acy - aby * acx;
            for (int index : new int[]{ia, ib, ic}) {
                vertices[index + 3] += nx;
                vertices[index + 4] += ny;
                vertices[index + 5] += nz;
            }
        }
        for (int i = 0; i < vertices.length; i += 6) {
            float nx = vertices[i + 3], ny = vertices[i + 4], nz = vertices[i + 5];
            float length = (float) Math.sqrt(nx * nx + ny * ny + nz * nz);
            if (length < 0.00001f) {
                vertices[i + 3] = 0f; vertices[i + 4] = 1f; vertices[i + 5] = 0f;
            } else {
                vertices[i + 3] = nx / length;
                vertices[i + 4] = ny / length;
                vertices[i + 5] = nz / length;
            }
        }
    }

    private static int attachmentIndex(String attachment) {
        switch (attachment) {
            case "back": return 1;
            case "torso": return 2;
            case "waist": return 3;
            case "left-hand": return 4;
            case "right-hand": return 5;
            default: return 0;
        }
    }

    private static double clamp(double value, double min, double max) {
        if (Double.isNaN(value) || Double.isInfinite(value)) return min;
        return Math.max(min, Math.min(max, value));
    }

    private static boolean finite(float value) {
        return !Float.isNaN(value) && !Float.isInfinite(value);
    }
}
