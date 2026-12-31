package com.flingengine.game;

import android.content.Context;
import android.opengl.GLES20;
import android.opengl.GLSurfaceView;
import android.opengl.Matrix;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.nio.ShortBuffer;

/**
 * Real-time OpenGL portrait of the same Bacon R6 GLB used by the native game.
 * The profile and gameplay now load the same seven source mesh pieces.
 */
final class RobadAvatar3DPreviewView extends GLSurfaceView {
    private static final String TAG = "RobadAvatar3DPreview";
    private static final long FRAME_INTERVAL_MS = 33L;

    private final Handler frameHandler = new Handler(Looper.getMainLooper());
    private boolean attached;

    private final Runnable framePulse = new Runnable() {
        @Override public void run() {
            if (!attached || getVisibility() != VISIBLE) return;
            requestRender();
            frameHandler.postDelayed(this, FRAME_INTERVAL_MS);
        }
    };

    RobadAvatar3DPreviewView(Context context) {
        super(context);
        setEGLContextClientVersion(2);
        setEGLConfigChooser(8, 8, 8, 8, 16, 0);
        setPreserveEGLContextOnPause(true);
        setRenderer(new AvatarRenderer(context));
        setRenderMode(GLSurfaceView.RENDERMODE_WHEN_DIRTY);
        setFocusable(false);
        setContentDescription("Avatar 3D de Robad en vista previa en tiempo real");
    }

    @Override protected void onAttachedToWindow() {
        super.onAttachedToWindow();
        attached = true;
        scheduleFrames();
    }

    @Override protected void onDetachedFromWindow() {
        attached = false;
        frameHandler.removeCallbacks(framePulse);
        super.onDetachedFromWindow();
    }

    @Override protected void onWindowVisibilityChanged(int visibility) {
        super.onWindowVisibilityChanged(visibility);
        if (visibility == VISIBLE) scheduleFrames();
        else frameHandler.removeCallbacks(framePulse);
    }

    @Override public void onPause() {
        frameHandler.removeCallbacks(framePulse);
        super.onPause();
    }

    @Override public void onResume() {
        super.onResume();
        scheduleFrames();
    }

    private void scheduleFrames() {
        if (!attached || getVisibility() != VISIBLE) return;
        frameHandler.removeCallbacks(framePulse);
        requestRender();
        frameHandler.postDelayed(framePulse, FRAME_INTERVAL_MS);
    }

    private static final class AvatarRenderer implements GLSurfaceView.Renderer {
        private static final int FLOATS_PER_VERTEX = 10;
        private static final int STRIDE_BYTES = FLOATS_PER_VERTEX * 4;

        private static final String VERTEX_SHADER =
                "attribute vec3 aPosition;\n" +
                "attribute vec3 aNormal;\n" +
                "attribute vec4 aColor;\n" +
                "uniform mat4 uMvp;\n" +
                "uniform mat4 uModel;\n" +
                "varying vec3 vNormal;\n" +
                "varying vec4 vColor;\n" +
                "void main() {\n" +
                "  vNormal = mat3(uModel) * aNormal;\n" +
                "  vColor = aColor;\n" +
                "  gl_Position = uMvp * vec4(aPosition, 1.0);\n" +
                "}";

        private static final String FRAGMENT_SHADER =
                "precision mediump float;\n" +
                "varying vec3 vNormal;\n" +
                "varying vec4 vColor;\n" +
                "void main() {\n" +
                "  vec3 lightDir = normalize(vec3(-0.42, 0.78, 0.52));\n" +
                "  float diffuse = max(dot(normalize(vNormal), lightDir), 0.0);\n" +
                "  float light = 0.56 + diffuse * 0.44;\n" +
                "  gl_FragColor = vec4(vColor.rgb * light, vColor.a);\n" +
                "}";

        private final FloatBuffer vertexBuffer;
        private final ShortBuffer indexBuffer;
        private final int indexCount;
        private final float[] projection = new float[16];
        private final float[] view = new float[16];
        private final float[] model = new float[16];
        private final float[] viewProjection = new float[16];
        private final float[] mvp = new float[16];

        private int program;
        private int vertexBufferId;
        private int indexBufferId;
        private int positionLocation;
        private int normalLocation;
        private int colorLocation;
        private int mvpLocation;
        private int modelLocation;
        private int width = 1;
        private int height = 1;
        private long startedAtNanos;

        AvatarRenderer(Context context) {
            // Use the exact bundled GLB and skin conversion used in gameplay.
            // A procedural placeholder here made the profile show a different avatar.
            final RobadBaconAvatarLoader.MeshData mesh;
            try {
                mesh = RobadBaconAvatarLoader.load(context);
            } catch (Exception error) {
                throw new IllegalStateException("No se pudo cargar el GLB Bacon R6 para la vista 3D.", error);
            }
            if (mesh.vertices == null || mesh.vertices.length < FLOATS_PER_VERTEX * 3 ||
                    mesh.vertices.length % FLOATS_PER_VERTEX != 0 ||
                    mesh.indices == null || mesh.indices.length < 3) {
                throw new IllegalStateException("La malla del avatar Robad no es válida.");
            }

            ByteBuffer vertices = ByteBuffer.allocateDirect(mesh.vertices.length * 4)
                    .order(ByteOrder.nativeOrder());
            vertexBuffer = vertices.asFloatBuffer();
            vertexBuffer.put(mesh.vertices).position(0);

            ByteBuffer indices = ByteBuffer.allocateDirect(mesh.indices.length * 2)
                    .order(ByteOrder.nativeOrder());
            indexBuffer = indices.asShortBuffer();
            for (int index : mesh.indices) {
                if (index < 0 || index > 65535) {
                    throw new IllegalArgumentException("La malla del avatar supera el límite de índices.");
                }
                indexBuffer.put((short) (index & 0xFFFF));
            }
            indexBuffer.position(0);
            indexCount = mesh.indices.length;
        }

        @Override public void onSurfaceCreated(javax.microedition.khronos.opengles.GL10 unused,
                                                javax.microedition.khronos.egl.EGLConfig config) {
            GLES20.glClearColor(0.025f, 0.055f, 0.095f, 1f);
            GLES20.glEnable(GLES20.GL_DEPTH_TEST);
            GLES20.glDepthFunc(GLES20.GL_LEQUAL);
            GLES20.glDisable(GLES20.GL_CULL_FACE);

            program = createProgram(VERTEX_SHADER, FRAGMENT_SHADER);
            positionLocation = GLES20.glGetAttribLocation(program, "aPosition");
            normalLocation = GLES20.glGetAttribLocation(program, "aNormal");
            colorLocation = GLES20.glGetAttribLocation(program, "aColor");
            mvpLocation = GLES20.glGetUniformLocation(program, "uMvp");
            modelLocation = GLES20.glGetUniformLocation(program, "uModel");

            int[] buffers = new int[2];
            GLES20.glGenBuffers(2, buffers, 0);
            vertexBufferId = buffers[0];
            indexBufferId = buffers[1];

            GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, vertexBufferId);
            GLES20.glBufferData(GLES20.GL_ARRAY_BUFFER, vertexBuffer.capacity() * 4,
                    vertexBuffer, GLES20.GL_STATIC_DRAW);
            GLES20.glBindBuffer(GLES20.GL_ELEMENT_ARRAY_BUFFER, indexBufferId);
            GLES20.glBufferData(GLES20.GL_ELEMENT_ARRAY_BUFFER, indexBuffer.capacity() * 2,
                    indexBuffer, GLES20.GL_STATIC_DRAW);
            GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0);
            GLES20.glBindBuffer(GLES20.GL_ELEMENT_ARRAY_BUFFER, 0);
            startedAtNanos = System.nanoTime();
        }

        @Override public void onSurfaceChanged(javax.microedition.khronos.opengles.GL10 unused,
                                                int surfaceWidth, int surfaceHeight) {
            width = Math.max(1, surfaceWidth);
            height = Math.max(1, surfaceHeight);
            GLES20.glViewport(0, 0, width, height);
            Matrix.perspectiveM(projection, 0, 38f, width / (float) height, 0.1f, 30f);
        }

        @Override public void onDrawFrame(javax.microedition.khronos.opengles.GL10 unused) {
            GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT | GLES20.GL_DEPTH_BUFFER_BIT);
            if (program == 0 || vertexBufferId == 0 || indexBufferId == 0) return;

            // Rotate the viewing angle, not the avatar's body or limbs.
            double elapsed = (System.nanoTime() - startedAtNanos) / 1_000_000_000.0;
            float orbit = (float) (elapsed * (Math.PI * 2.0 / 14.0));
            float eyeX = (float) Math.sin(orbit) * 3.18f;
            float eyeZ = (float) Math.cos(orbit) * 3.18f;
            Matrix.setLookAtM(view, 0, eyeX, 0.31f, eyeZ,
                    0f, 0.15f, 0f, 0f, 1f, 0f);
            Matrix.setIdentityM(model, 0);
            Matrix.multiplyMM(viewProjection, 0, projection, 0, view, 0);
            Matrix.multiplyMM(mvp, 0, viewProjection, 0, model, 0);

            GLES20.glUseProgram(program);
            GLES20.glUniformMatrix4fv(mvpLocation, 1, false, mvp, 0);
            GLES20.glUniformMatrix4fv(modelLocation, 1, false, model, 0);

            GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, vertexBufferId);
            GLES20.glEnableVertexAttribArray(positionLocation);
            GLES20.glVertexAttribPointer(positionLocation, 3, GLES20.GL_FLOAT,
                    false, STRIDE_BYTES, 0);
            GLES20.glEnableVertexAttribArray(normalLocation);
            GLES20.glVertexAttribPointer(normalLocation, 3, GLES20.GL_FLOAT,
                    false, STRIDE_BYTES, 3 * 4);
            GLES20.glEnableVertexAttribArray(colorLocation);
            GLES20.glVertexAttribPointer(colorLocation, 4, GLES20.GL_FLOAT,
                    false, STRIDE_BYTES, 6 * 4);

            GLES20.glBindBuffer(GLES20.GL_ELEMENT_ARRAY_BUFFER, indexBufferId);
            GLES20.glDrawElements(GLES20.GL_TRIANGLES, indexCount,
                    GLES20.GL_UNSIGNED_SHORT, 0);

            GLES20.glDisableVertexAttribArray(positionLocation);
            GLES20.glDisableVertexAttribArray(normalLocation);
            GLES20.glDisableVertexAttribArray(colorLocation);
            GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0);
            GLES20.glBindBuffer(GLES20.GL_ELEMENT_ARRAY_BUFFER, 0);
        }

        private static int createProgram(String vertexSource, String fragmentSource) {
            int vertex = compileShader(GLES20.GL_VERTEX_SHADER, vertexSource);
            int fragment = compileShader(GLES20.GL_FRAGMENT_SHADER, fragmentSource);
            int result = GLES20.glCreateProgram();
            GLES20.glAttachShader(result, vertex);
            GLES20.glAttachShader(result, fragment);
            GLES20.glLinkProgram(result);
            int[] status = new int[1];
            GLES20.glGetProgramiv(result, GLES20.GL_LINK_STATUS, status, 0);
            String info = GLES20.glGetProgramInfoLog(result);
            GLES20.glDeleteShader(vertex);
            GLES20.glDeleteShader(fragment);
            if (status[0] == 0) {
                GLES20.glDeleteProgram(result);
                throw new IllegalStateException("No se pudo iniciar el retrato 3D: " + info);
            }
            return result;
        }

        private static int compileShader(int type, String source) {
            int shader = GLES20.glCreateShader(type);
            GLES20.glShaderSource(shader, source);
            GLES20.glCompileShader(shader);
            int[] status = new int[1];
            GLES20.glGetShaderiv(shader, GLES20.GL_COMPILE_STATUS, status, 0);
            if (status[0] == 0) {
                String info = GLES20.glGetShaderInfoLog(shader);
                GLES20.glDeleteShader(shader);
                throw new IllegalStateException("Shader del avatar no válido: " + info);
            }
            return shader;
        }
    }
}
