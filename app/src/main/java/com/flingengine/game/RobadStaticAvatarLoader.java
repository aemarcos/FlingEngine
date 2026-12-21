package com.flingengine.game;

import android.content.Context;

import java.util.ArrayList;
import java.util.List;

/**
 * Builds Robad's static block avatar in a fixed pose.
 *
 * This is deliberately a geometry-only avatar: it contains no skeleton,
 * animation clips, Casual_Walk playback, idle bob or gait animation.
 * Rounded parts and per-vertex colors keep the classic blue-and-orange look.
 */
final class RobadStaticAvatarLoader {
    private static final int SUBDIVISIONS = 6;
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

    static MeshData load(Context ignored) {
        Builder builder = new Builder();

        // Head: smooth rounded cylinder-like block, without a face decal.
        builder.roundedBox(0f, 0.91f, 0f,
                0.66f, 0.62f, 0.66f, 0.27f,
                0.66f, 0.77f, 0.96f, 1f);

        // Bright orange torso.
        builder.roundedBox(0f, 0.12f, 0f,
                0.84f, 0.88f, 0.43f, 0.075f,
                1f, 0.68f, 0.015f, 1f);

        // Arms stay slightly apart from the torso and never swing.
        builder.roundedBox(-0.55f, 0.01f, 0f,
                0.32f, 0.91f, 0.38f, 0.105f,
                0.66f, 0.77f, 0.96f, 1f);
        builder.roundedBox(0.55f, 0.01f, 0f,
                0.32f, 0.91f, 0.38f, 0.105f,
                0.66f, 0.77f, 0.96f, 1f);

        // Two separate block legs, fixed in a neutral standing pose.
        builder.roundedBox(-0.215f, -0.49f, 0f,
                0.39f, 0.84f, 0.41f, 0.075f,
                0.66f, 0.77f, 0.96f, 1f);
        builder.roundedBox(0.215f, -0.49f, 0f,
                0.39f, 0.84f, 0.41f, 0.075f,
                0.66f, 0.77f, 0.96f, 1f);

        return builder.build();
    }

    private static final class Builder {
        private final List<Float> vertices = new ArrayList<>();
        private final List<Integer> indices = new ArrayList<>();

        void roundedBox(float cx, float cy, float cz,
                        float sx, float sy, float sz, float radius,
                        float red, float green, float blue, float alpha) {
            float hx = sx * 0.5f;
            float hy = sy * 0.5f;
            float hz = sz * 0.5f;
            float r = Math.max(0.001f, Math.min(radius,
                    Math.min(hx, Math.min(hy, hz)) * 0.95f));

            // Six independent grids produce clean, stable normals on every face.
            for (int axis = 0; axis < 3; axis++) {
                for (int sign : new int[]{-1, 1}) {
                    int base = vertices.size() / FLOATS_PER_VERTEX;
                    for (int i = 0; i <= SUBDIVISIONS; i++) {
                        float u = -1f + 2f * i / SUBDIVISIONS;
                        for (int j = 0; j <= SUBDIVISIONS; j++) {
                            float v = -1f + 2f * j / SUBDIVISIONS;
                            float x, y, z;
                            if (axis == 0) {
                                x = sign * hx; y = u * hy; z = v * hz;
                            } else if (axis == 1) {
                                x = u * hx; y = sign * hy; z = v * hz;
                            } else {
                                x = u * hx; y = v * hy; z = sign * hz;
                            }
                            addRoundedVertex(x, y, z, cx, cy, cz,
                                    hx, hy, hz, r, red, green, blue, alpha);
                        }
                    }
                    int side = SUBDIVISIONS + 1;
                    for (int i = 0; i < SUBDIVISIONS; i++) {
                        for (int j = 0; j < SUBDIVISIONS; j++) {
                            int a = base + i * side + j;
                            int b = base + (i + 1) * side + j;
                            int c = base + (i + 1) * side + j + 1;
                            int d = base + i * side + j + 1;
                            // Renderer disables face culling for this mesh, so either
                            // winding is safe while normals still point outwards.
                            indices.add(a); indices.add(b); indices.add(c);
                            indices.add(a); indices.add(c); indices.add(d);
                        }
                    }
                }
            }
        }

        private void addRoundedVertex(float x, float y, float z,
                                      float cx, float cy, float cz,
                                      float hx, float hy, float hz, float radius,
                                      float red, float green, float blue, float alpha) {
            float qx = clamp(x, -hx + radius, hx - radius);
            float qy = clamp(y, -hy + radius, hy - radius);
            float qz = clamp(z, -hz + radius, hz - radius);
            float nx = x - qx;
            float ny = y - qy;
            float nz = z - qz;
            float length = (float) Math.sqrt(nx * nx + ny * ny + nz * nz);
            if (length < 0.00001f) {
                // A point on the flat portion of a face.
                nx = Math.abs(x) >= hx - 0.0001f ? Math.signum(x) : 0f;
                ny = Math.abs(y) >= hy - 0.0001f ? Math.signum(y) : 0f;
                nz = Math.abs(z) >= hz - 0.0001f ? Math.signum(z) : 0f;
                length = (float) Math.sqrt(nx * nx + ny * ny + nz * nz);
            }
            if (length < 0.00001f) length = 1f;
            nx /= length; ny /= length; nz /= length;

            vertices.add(cx + qx + nx * radius);
            vertices.add(cy + qy + ny * radius);
            vertices.add(cz + qz + nz * radius);
            vertices.add(nx); vertices.add(ny); vertices.add(nz);
            vertices.add(red); vertices.add(green); vertices.add(blue); vertices.add(alpha);
        }

        MeshData build() {
            float[] vertexArray = new float[vertices.size()];
            for (int i = 0; i < vertices.size(); i++) vertexArray[i] = vertices.get(i);
            int[] indexArray = new int[indices.size()];
            for (int i = 0; i < indices.size(); i++) indexArray[i] = indices.get(i);
            return new MeshData(vertexArray, indexArray);
        }

        private static float clamp(float value, float min, float max) {
            return Math.max(min, Math.min(max, value));
        }
    }
}
