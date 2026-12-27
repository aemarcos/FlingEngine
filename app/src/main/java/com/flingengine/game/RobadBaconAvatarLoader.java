package com.flingengine.game;

import android.content.Context;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/** Loads every mesh node from the bundled Bacon R6 GLB into the native static-avatar format. */
final class RobadBaconAvatarLoader {
    private static final int GLB_MAGIC = 0x46546C67;
    private static final int JSON_CHUNK = 0x4E4F534A;
    private static final int BIN_CHUNK = 0x004E4942;
    private static final int MAX_VERTICES = 20000;
    private static final int MAX_INDICES = 90000;
    private static final int FLOATS_PER_VERTEX = 10;

    static final class MeshData {
        final float[] vertices;
        final int[] indices;
        MeshData(float[] vertices, int[] indices) {
            this.vertices = vertices;
            this.indices = indices;
        }
    }

    private static final class Part {
        final float[] positions;
        final int[] indices;
        Part(float[] p, int[] i) { positions = p; indices = i; }
    }

    private RobadBaconAvatarLoader() { }

    static MeshData load(Context context) throws Exception {
        byte[] bytes;
        try (InputStream in = context.getAssets().open("robad-bacon-r6.glb");
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            int n;
            while ((n = in.read(buffer)) != -1) {
                if (out.size() + n > 8 * 1024 * 1024) throw new IllegalArgumentException("Bacon GLB supera 8 MB.");
                out.write(buffer, 0, n);
            }
            bytes = out.toByteArray();
        }
        if (bytes.length < 32) throw new IllegalArgumentException("Bacon GLB incompleto.");
        ByteBuffer file = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN);
        if (file.getInt(0) != GLB_MAGIC || file.getInt(4) != 2 || file.getInt(8) != bytes.length)
            throw new IllegalArgumentException("Bacon GLB no es GLB 2.0 válido.");

        JSONObject doc = null;
        byte[] binary = null;
        int offset = 12;
        while (offset + 8 <= bytes.length) {
            int size = file.getInt(offset);
            int type = file.getInt(offset + 4);
            offset += 8;
            if (size < 0 || size > bytes.length - offset) throw new IllegalArgumentException("Chunk GLB dañado.");
            if (type == JSON_CHUNK) {
                doc = new JSONObject(new String(bytes, offset, size, java.nio.charset.StandardCharsets.UTF_8)
                        .replace(String.valueOf((char) 0), "").trim());
            } else if (type == BIN_CHUNK) {
                binary = new byte[size];
                System.arraycopy(bytes, offset, binary, 0, size);
            }
            offset += size;
        }
        if (doc == null || binary == null) throw new IllegalArgumentException("Falta JSON o BIN en Bacon GLB.");

        JSONArray nodes = doc.optJSONArray("nodes");
        JSONArray meshes = doc.optJSONArray("meshes");
        JSONArray accessors = doc.optJSONArray("accessors");
        JSONArray views = doc.optJSONArray("bufferViews");
        JSONArray scenes = doc.optJSONArray("scenes");
        if (nodes == null || meshes == null || accessors == null || views == null || scenes == null)
            throw new IllegalArgumentException("Bacon GLB no contiene una escena completa.");

        int sceneIndex = doc.optInt("scene", 0);
        if (sceneIndex < 0 || sceneIndex >= scenes.length()) sceneIndex = 0;
        JSONObject scene = scenes.optJSONObject(sceneIndex);
        JSONArray roots = scene == null ? null : scene.optJSONArray("nodes");
        if (roots == null || roots.length() == 0) throw new IllegalArgumentException("Escena Bacon vacía.");

        float[][] nodeWorld = new float[nodes.length()][];
        boolean[] worldVisited = new boolean[nodes.length()];
        for (int i = 0; i < roots.length(); i++) {
            int root = roots.optInt(i, -1);
            if (root >= 0 && root < nodes.length())
                buildWorldMatrices(root, identity(), nodes, nodeWorld, worldVisited);
        }
        List<Part> parts = new ArrayList<>();
        boolean[] visited = new boolean[nodes.length()];
        ByteBuffer bin = ByteBuffer.wrap(binary).order(ByteOrder.LITTLE_ENDIAN);
        for (int i = 0; i < roots.length(); i++) {
            int root = roots.optInt(i, -1);
            if (root >= 0 && root < nodes.length()) collect(root, identity(), nodes, meshes, accessors, views,
                    bin, visited, parts, skinsArray(doc), nodeWorld);
        }
        if (parts.isEmpty()) throw new IllegalArgumentException("No se encontraron mallas del avatar Bacon.");

        int vertexTotal = 0, indexTotal = 0;
        float minY = Float.POSITIVE_INFINITY, maxY = Float.NEGATIVE_INFINITY;
        for (Part part : parts) {
            vertexTotal += part.positions.length / 3;
            indexTotal += part.indices.length;
            for (int i = 1; i < part.positions.length; i += 3) {
                minY = Math.min(minY, part.positions[i]);
                maxY = Math.max(maxY, part.positions[i]);
            }
        }
        if (vertexTotal < 3 || vertexTotal > MAX_VERTICES || indexTotal < 3 || indexTotal > MAX_INDICES
                || indexTotal % 3 != 0 || !(maxY > minY))
            throw new IllegalArgumentException("Tamaño o topología del Bacon R6 fuera de los límites del motor.");

        float height = maxY - minY;
        float centerX = 0f, centerY = (minY + maxY) * 0.5f, centerZ = 0f;
        float[] outVertices = new float[vertexTotal * FLOATS_PER_VERTEX];
        int[] outIndices = new int[indexTotal];
        int vertexBase = 0, indexBase = 0;
        float minX = Float.POSITIVE_INFINITY, maxX = Float.NEGATIVE_INFINITY;
        float minZ = Float.POSITIVE_INFINITY, maxZ = Float.NEGATIVE_INFINITY;
        for (Part part : parts) {
            int count = part.positions.length / 3;
            for (int i = 0; i < count; i++) {
                float x = part.positions[i * 3], y = part.positions[i * 3 + 1], z = part.positions[i * 3 + 2];
                minX = Math.min(minX, x); maxX = Math.max(maxX, x);
                minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
                int dst = (vertexBase + i) * FLOATS_PER_VERTEX;
                outVertices[dst] = x;
                outVertices[dst + 1] = y;
                outVertices[dst + 2] = z;
            }
            for (int index : part.indices) outIndices[indexBase++] = vertexBase + index;
            vertexBase += count;
        }
        centerX = (minX + maxX) * 0.5f;
        centerZ = (minZ + maxZ) * 0.5f;
        float scale = 1.85f / height;
        for (int i = 0; i < vertexTotal; i++) {
            int p = i * FLOATS_PER_VERTEX;
            float x = (outVertices[p] - centerX) * scale;
            float y = (outVertices[p + 1] - centerY) * scale;
            float z = (outVertices[p + 2] - centerZ) * scale;
            outVertices[p] = x; outVertices[p + 1] = y; outVertices[p + 2] = z;
            float t = (outVertices[p + 1] + 0.925f) / 1.85f;
            float r, g, b;
            if (t > 0.82f) { r = 0.34f; g = 0.18f; b = 0.08f; }       // Bacon hair
            else if (t > 0.68f) { r = 0.93f; g = 0.72f; b = 0.52f; }  // Head/skin
            else if (t > 0.34f) { r = 1.0f; g = 0.43f; b = 0.08f; }   // Orange torso
            else { r = 0.035f; g = 0.045f; b = 0.065f; }               // Black legs
            outVertices[p + 6] = r; outVertices[p + 7] = g;
            outVertices[p + 8] = b; outVertices[p + 9] = 1f;
        }
        buildNormals(outVertices, outIndices);
        return new MeshData(outVertices, outIndices);
    }

    private static JSONArray skinsArray(JSONObject doc) {
        JSONArray skins = doc.optJSONArray("skins");
        return skins == null ? new JSONArray() : skins;
    }

    private static void buildWorldMatrices(int nodeIndex, float[] parent, JSONArray nodes,
                                           float[][] world, boolean[] visited) throws Exception {
        if (nodeIndex < 0 || nodeIndex >= nodes.length() || visited[nodeIndex]) return;
        visited[nodeIndex] = true;
        JSONObject node = nodes.getJSONObject(nodeIndex);
        float[] current = multiply(parent, nodeMatrix(node));
        world[nodeIndex] = current;
        JSONArray children = node.optJSONArray("children");
        if (children != null) for (int i = 0; i < children.length(); i++) {
            int child = children.optInt(i, -1);
            if (child >= 0) buildWorldMatrices(child, current, nodes, world, visited);
        }
    }

    private static void collect(int nodeIndex, float[] parent, JSONArray nodes, JSONArray meshes,
                                JSONArray accessors, JSONArray views, ByteBuffer bin,
                                boolean[] visited, List<Part> output, JSONArray skins,
                                float[][] nodeWorld) throws Exception {
        if (nodeIndex < 0 || nodeIndex >= nodes.length() || visited[nodeIndex]) return;
        visited[nodeIndex] = true;
        JSONObject node = nodes.getJSONObject(nodeIndex);
        float[] world = multiply(parent, nodeMatrix(node));
        int meshIndex = node.optInt("mesh", -1);
        if (meshIndex >= 0 && meshIndex < meshes.length()) {
            JSONObject mesh = meshes.getJSONObject(meshIndex);
            JSONArray primitives = mesh.optJSONArray("primitives");
            if (primitives != null) for (int i = 0; i < primitives.length(); i++) {
                JSONObject primitive = primitives.optJSONObject(i);
                if (primitive == null || primitive.optInt("mode", 4) != 4) continue;
                JSONObject attrs = primitive.optJSONObject("attributes");
                if (attrs == null) continue;
                int posIndex = attrs.optInt("POSITION", -1);
                if (posIndex < 0 || posIndex >= accessors.length()) continue;
                float[] positions = readPositions(posIndex, accessors, views, bin, identity());
                int[] indices = readIndices(primitive, accessors, views, bin, positions.length / 3);
                // A glTF mesh with a skin is stored in mesh-local bind space.
                // Its vertices are not in the final body position until the joint
                // palette (joint world * inverse bind matrix) is applied. Applying
                // only the mesh node transform leaves the body pieces clustered or
                // displaced, which is why the player appeared to have no body.
                int skinIndex = node.optInt("skin", -1);
                if (skinIndex >= 0) {
                    if (skinIndex >= skins.length())
                        throw new IllegalArgumentException("Bacon R6 referencia una piel inexistente.");
                    positions = applySkin(positions, attrs, skins.getJSONObject(skinIndex),
                            accessors, views, bin, world, nodeWorld);
                    // applySkin returns coordinates in this mesh node's local space.
                    // The avatar is flattened into one GPU mesh, so restore the node's
                    // scene-space transform before merging this part with the others.
                    transformPositions(positions, world);
                } else {
                    transformPositions(positions, world);
                }
                if (indices.length >= 3) output.add(new Part(positions, indices));
            }
        }
        JSONArray children = node.optJSONArray("children");
        if (children != null) for (int i = 0; i < children.length(); i++) {
            int child = children.optInt(i, -1);
            if (child >= 0) collect(child, world, nodes, meshes, accessors, views, bin,
                    visited, output, skins, nodeWorld);
        }
    }

    private static void transformPositions(float[] p, float[] m) {
        for (int i = 0; i < p.length; i += 3) {
            float x=p[i], y=p[i+1], z=p[i+2];
            p[i]=m[0]*x+m[4]*y+m[8]*z+m[12];
            p[i+1]=m[1]*x+m[5]*y+m[9]*z+m[13];
            p[i+2]=m[2]*x+m[6]*y+m[10]*z+m[14];
        }
    }

    private static float[] invertMatrix(float[] matrix) throws Exception {
        if (matrix == null || matrix.length != 16)
            throw new IllegalArgumentException("Transformación global del Bacon inválida.");
        // Gauss-Jordan inversion using row-major working storage. Input/output
        // remain glTF/OpenGL column-major matrices.
        double[][] a = new double[4][8];
        for (int row = 0; row < 4; row++) {
            for (int col = 0; col < 4; col++) {
                a[row][col] = matrix[col * 4 + row];
                if (!Double.isFinite(a[row][col]))
                    throw new IllegalArgumentException("Transformación global del Bacon no finita.");
            }
            a[row][row + 4] = 1.0;
        }
        for (int col = 0; col < 4; col++) {
            int pivot = col;
            for (int row = col + 1; row < 4; row++) {
                if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
            }
            if (Math.abs(a[pivot][col]) < 1.0e-10)
                throw new IllegalArgumentException("Transformación del mesh Bacon no invertible.");
            if (pivot != col) {
                double[] swap = a[pivot];
                a[pivot] = a[col];
                a[col] = swap;
            }
            double divisor = a[col][col];
            for (int j = 0; j < 8; j++) a[col][j] /= divisor;
            for (int row = 0; row < 4; row++) {
                if (row == col) continue;
                double factor = a[row][col];
                for (int j = 0; j < 8; j++) a[row][j] -= factor * a[col][j];
            }
        }
        float[] inverse = new float[16];
        for (int row = 0; row < 4; row++) {
            for (int col = 0; col < 4; col++) {
                double value = a[row][col + 4];
                if (!Double.isFinite(value) || Math.abs(value) > Float.MAX_VALUE)
                    throw new IllegalArgumentException("Matriz inversa del Bacon fuera de rango.");
                inverse[col * 4 + row] = (float) value;
            }
        }
        return inverse;
    }

    private static float[] applySkin(float[] positions, JSONObject attrs, JSONObject skin,
                                     JSONArray accessors, JSONArray views, ByteBuffer bin,
                                     float[] meshWorld, float[][] nodeWorld) throws Exception {
        int jointsAccessor=attrs.optInt("JOINTS_0", -1);
        int weightsAccessor=attrs.optInt("WEIGHTS_0", -1);
        JSONArray jointNodes=skin.optJSONArray("joints");
        int inverseAccessor=skin.optInt("inverseBindMatrices", -1);
        int count=positions.length/3;
        if (jointsAccessor<0 || weightsAccessor<0 || jointNodes==null ||
                inverseAccessor<0 || jointsAccessor>=accessors.length() ||
                weightsAccessor>=accessors.length() || inverseAccessor>=accessors.length())
            throw new IllegalArgumentException("Bacon R6 tiene datos de esqueleto incompletos.");
        float[][] inverseBind=readMat4Accessor(inverseAccessor, accessors, views, bin, jointNodes.length());
        float[] meshWorldInverse = invertMatrix(meshWorld);
        float[][] jointMatrices=new float[jointNodes.length()][];
        for (int j=0;j<jointNodes.length();j++) {
            int node=jointNodes.optInt(j,-1);
            if (node<0 || node>=nodeWorld.length || nodeWorld[node]==null)
                throw new IllegalArgumentException("Bacon R6 referencia una articulación inválida.");
            // glTF skinning is evaluated in the skinned mesh node's local space:
            // inverse(meshGlobal) * jointGlobal * inverseBindMatrix.
            jointMatrices[j]=multiply(meshWorldInverse, multiply(nodeWorld[node], inverseBind[j]));
        }
        int[][] jointIds=readJointIndices(jointsAccessor, accessors, views, bin, count);
        float[][] weights=readFloatVec4(weightsAccessor, accessors, views, bin, count);
        float[] result=new float[positions.length];
        for (int i=0;i<count;i++) {
            float x=positions[i*3], y=positions[i*3+1], z=positions[i*3+2];
            float sum=0f, ox=0f, oy=0f, oz=0f;
            for (int c=0;c<4;c++) {
                float w=weights[i][c];
                int j=jointIds[i][c];
                if (w<=0f) continue;
                if (j<0 || j>=jointMatrices.length) throw new IllegalArgumentException("Índice de articulación Bacon inválido.");
                float[] m=jointMatrices[j];
                ox+=(m[0]*x+m[4]*y+m[8]*z+m[12])*w;
                oy+=(m[1]*x+m[5]*y+m[9]*z+m[13])*w;
                oz+=(m[2]*x+m[6]*y+m[10]*z+m[14])*w;
                sum+=w;
            }
            if (sum<1e-6f) { result[i*3]=x; result[i*3+1]=y; result[i*3+2]=z; }
            else { result[i*3]=ox/sum; result[i*3+1]=oy/sum; result[i*3+2]=oz/sum; }
        }
        return result;
    }

    private static float[][] readMat4Accessor(int ai, JSONArray accessors, JSONArray views,
                                               ByteBuffer bin, int expected) throws Exception {
        JSONObject a=accessors.getJSONObject(ai);
        if (a.optInt("componentType")!=5126 || !"MAT4".equals(a.optString("type")) ||
                a.optInt("count")<expected) throw new IllegalArgumentException("Matrices inversas Bacon inválidas.");
        JSONObject v=views.getJSONObject(a.optInt("bufferView",-1));
        int base=v.optInt("byteOffset",0)+a.optInt("byteOffset",0), stride=v.optInt("byteStride",64);
        if (stride<64 || base<0 || (long)base+(long)(expected-1)*stride+64>bin.capacity())
            throw new IllegalArgumentException("Matrices inversas Bacon incompletas.");
        float[][] out=new float[expected][16];
        for(int i=0;i<expected;i++) for(int c=0;c<16;c++) out[i][c]=bin.getFloat(base+i*stride+c*4);
        return out;
    }

    private static int[][] readJointIndices(int ai, JSONArray accessors, JSONArray views,
                                             ByteBuffer bin, int expected) throws Exception {
        JSONObject a=accessors.getJSONObject(ai);
        int type=a.optInt("componentType"), bytes=type==5121?1:type==5123?2:0;
        if ((type!=5121 && type!=5123) || !"VEC4".equals(a.optString("type")) ||
                a.optInt("count")!=expected) throw new IllegalArgumentException("JOINTS_0 Bacon inválido.");
        JSONObject v=views.getJSONObject(a.optInt("bufferView",-1));
        int base=v.optInt("byteOffset",0)+a.optInt("byteOffset",0), stride=v.optInt("byteStride",bytes*4);
        if(stride<bytes*4 || base<0 || (long)base+(long)(expected-1)*stride+bytes*4>bin.capacity())
            throw new IllegalArgumentException("JOINTS_0 Bacon incompleto.");
        int[][] out=new int[expected][4];
        for(int i=0;i<expected;i++) for(int c=0;c<4;c++) {
            int p=base+i*stride+c*bytes;
            out[i][c]=type==5121?(bin.get(p)&255):(bin.getShort(p)&65535);
        }
        return out;
    }

    private static float[][] readFloatVec4(int ai, JSONArray accessors, JSONArray views,
                                           ByteBuffer bin, int expected) throws Exception {
        JSONObject a=accessors.getJSONObject(ai);
        if(a.optInt("componentType")!=5126 || !"VEC4".equals(a.optString("type")) ||
                a.optInt("count")!=expected) throw new IllegalArgumentException("WEIGHTS_0 Bacon inválido.");
        JSONObject v=views.getJSONObject(a.optInt("bufferView",-1));
        int base=v.optInt("byteOffset",0)+a.optInt("byteOffset",0), stride=v.optInt("byteStride",16);
        if(stride<16 || base<0 || (long)base+(long)(expected-1)*stride+16>bin.capacity())
            throw new IllegalArgumentException("WEIGHTS_0 Bacon incompleto.");
        float[][] out=new float[expected][4];
        for(int i=0;i<expected;i++) for(int c=0;c<4;c++) {
            float w=bin.getFloat(base+i*stride+c*4);
            if(!finite(w) || w<0f) throw new IllegalArgumentException("Peso Bacon inválido.");
            out[i][c]=w;
        }
        return out;
    }

    private static float[] readPositions(int accessorIndex, JSONArray accessors, JSONArray views,
                                         ByteBuffer bin, float[] transform) throws Exception {
        JSONObject a = accessors.getJSONObject(accessorIndex);
        if (a.optInt("componentType") != 5126 || !"VEC3".equals(a.optString("type")))
            throw new IllegalArgumentException("POSITION Bacon debe ser VEC3 float.");
        int count = a.optInt("count");
        int viewIndex = a.optInt("bufferView", -1);
        if (count < 3 || count > MAX_VERTICES || viewIndex < 0 || viewIndex >= views.length())
            throw new IllegalArgumentException("Accessor POSITION Bacon inválido.");
        JSONObject v = views.getJSONObject(viewIndex);
        int base = v.optInt("byteOffset", 0) + a.optInt("byteOffset", 0);
        int stride = v.optInt("byteStride", 12);
        if (stride < 12 || base < 0 || (long) base + (long)(count - 1) * stride + 12 > bin.capacity())
            throw new IllegalArgumentException("Datos POSITION Bacon incompletos.");
        float[] out = new float[count * 3];
        for (int i = 0; i < count; i++) {
            int p = base + i * stride;
            float x = bin.getFloat(p), y = bin.getFloat(p + 4), z = bin.getFloat(p + 8);
            float tx = transform[0]*x + transform[4]*y + transform[8]*z + transform[12];
            float ty = transform[1]*x + transform[5]*y + transform[9]*z + transform[13];
            float tz = transform[2]*x + transform[6]*y + transform[10]*z + transform[14];
            if (!finite(tx) || !finite(ty) || !finite(tz)) throw new IllegalArgumentException("Vértice Bacon no finito.");
            out[i*3] = tx; out[i*3+1] = ty; out[i*3+2] = tz;
        }
        return out;
    }

    private static int[] readIndices(JSONObject primitive, JSONArray accessors, JSONArray views,
                                     ByteBuffer bin, int vertexCount) throws Exception {
        if (!primitive.has("indices")) {
            if (vertexCount % 3 != 0) throw new IllegalArgumentException("Primitiva Bacon sin índices triangulares.");
            int[] out = new int[vertexCount];
            for (int i=0;i<vertexCount;i++) out[i]=i;
            return out;
        }
        int ai = primitive.optInt("indices", -1);
        if (ai < 0 || ai >= accessors.length()) throw new IllegalArgumentException("Accessor índices Bacon inválido.");
        JSONObject a = accessors.getJSONObject(ai);
        int type = a.optInt("componentType");
        int count = a.optInt("count");
        int vi = a.optInt("bufferView", -1);
        int bytes = type == 5121 ? 1 : type == 5123 ? 2 : type == 5125 ? 4 : 0;
        if (!"SCALAR".equals(a.optString("type")) || bytes == 0 || count < 3 || count > MAX_INDICES
                || vi < 0 || vi >= views.length()) throw new IllegalArgumentException("Índices Bacon no compatibles.");
        JSONObject v = views.getJSONObject(vi);
        int base = v.optInt("byteOffset", 0) + a.optInt("byteOffset", 0);
        int stride = v.optInt("byteStride", bytes);
        if (stride < bytes || base < 0 || (long)base + (long)(count-1)*stride + bytes > bin.capacity())
            throw new IllegalArgumentException("Índices Bacon incompletos.");
        int[] out = new int[count];
        for (int i=0;i<count;i++) {
            int p=base+i*stride;
            long value=type==5121 ? bin.get(p)&255L : type==5123 ? bin.getShort(p)&65535L : bin.getInt(p)&0xffffffffL;
            if (value >= vertexCount) throw new IllegalArgumentException("Índice Bacon fuera de rango.");
            out[i]=(int)value;
        }
        return out;
    }

    private static float[] nodeMatrix(JSONObject node) throws Exception {
        JSONArray matrix = node.optJSONArray("matrix");
        if (matrix != null && matrix.length() == 16) {
            float[] out = new float[16];
            for (int i=0;i<16;i++) out[i]=(float)matrix.getDouble(i);
            return out;
        }
        float[] t = vec3(node.optJSONArray("translation"), 0,0,0);
        float[] s = vec3(node.optJSONArray("scale"), 1,1,1);
        JSONArray qj = node.optJSONArray("rotation");
        float x=0,y=0,z=0,w=1;
        if (qj != null && qj.length()==4) { x=(float)qj.getDouble(0); y=(float)qj.getDouble(1); z=(float)qj.getDouble(2); w=(float)qj.getDouble(3); }
        float[] out=identity();
        out[0]=(1-2*y*y-2*z*z)*s[0]; out[1]=(2*x*y+2*w*z)*s[0]; out[2]=(2*x*z-2*w*y)*s[0];
        out[4]=(2*x*y-2*w*z)*s[1]; out[5]=(1-2*x*x-2*z*z)*s[1]; out[6]=(2*y*z+2*w*x)*s[1];
        out[8]=(2*x*z+2*w*y)*s[2]; out[9]=(2*y*z-2*w*x)*s[2]; out[10]=(1-2*x*x-2*y*y)*s[2];
        out[12]=t[0]; out[13]=t[1]; out[14]=t[2];
        return out;
    }

    private static float[] vec3(JSONArray a,float x,float y,float z) throws Exception {
        if (a==null || a.length()!=3) return new float[]{x,y,z};
        return new float[]{(float)a.getDouble(0),(float)a.getDouble(1),(float)a.getDouble(2)};
    }
    private static float[] identity() { return new float[]{1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1}; }
    private static float[] multiply(float[] a,float[] b) {
        float[] o=new float[16];
        for(int c=0;c<4;c++) for(int r=0;r<4;r++)
            o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];
        return o;
    }
    private static void buildNormals(float[] v,int[] indices) {
        for(int i=0;i<indices.length;i+=3) {
            int a=indices[i]*10,b=indices[i+1]*10,c=indices[i+2]*10;
            float abx=v[b]-v[a],aby=v[b+1]-v[a+1],abz=v[b+2]-v[a+2];
            float acx=v[c]-v[a],acy=v[c+1]-v[a+1],acz=v[c+2]-v[a+2];
            float nx=aby*acz-abz*acy,ny=abz*acx-abx*acz,nz=abx*acy-aby*acx;
            for(int p:new int[]{a,b,c}) { v[p+3]+=nx;v[p+4]+=ny;v[p+5]+=nz; }
        }
        for(int i=0;i<v.length;i+=10) {
            float x=v[i+3],y=v[i+4],z=v[i+5],l=(float)Math.sqrt(x*x+y*y+z*z);
            if(l<1e-6f) {v[i+3]=0;v[i+4]=1;v[i+5]=0;}
            else {v[i+3]=x/l;v[i+4]=y/l;v[i+5]=z/l;}
        }
    }
    private static boolean finite(float v) { return !Float.isNaN(v) && !Float.isInfinite(v); }
}
