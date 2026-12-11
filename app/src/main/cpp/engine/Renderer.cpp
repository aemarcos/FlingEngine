#include "Renderer.h"
#include <android/log.h>
#include <cmath>
#define LOG_TAG "FlingRenderer"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)

namespace fling {

static const char* kVertexShader = R"(#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
uniform mat4 uModel;
uniform mat4 uView;
uniform mat4 uProj;
out vec3 vNormal;
void main() {
    vNormal = mat3(uModel) * aNormal;
    gl_Position = uProj * uView * uModel * vec4(aPos, 1.0);
}
)";

static const char* kFragmentShader = R"(#version 300 es
precision mediump float;
in vec3 vNormal;
uniform vec3 uColor;
out vec4 fragColor;
void main() {
    float light = max(dot(normalize(vNormal), normalize(vec3(0.4, 1.0, 0.3))), 0.15);
    fragColor = vec4(uColor * light, 1.0);
}
)";

static GLuint compileUiProgram() {
    const char* vertexSource = R"(#version 300 es
        layout(location = 0) in vec2 aPos;
        void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
    )";
    const char* fragmentSource = R"(#version 300 es
        precision mediump float;
        uniform vec4 uColor;
        out vec4 fragColor;
        void main() { fragColor = uColor; }
    )";
    auto compile = [](GLenum type, const char* source) -> GLuint {
        GLuint shader = glCreateShader(type);
        glShaderSource(shader, 1, &source, nullptr);
        glCompileShader(shader);
        GLint ok = GL_FALSE;
        glGetShaderiv(shader, GL_COMPILE_STATUS, &ok);
        if (ok != GL_TRUE) { glDeleteShader(shader); return 0; }
        return shader;
    };
    GLuint vs = compile(GL_VERTEX_SHADER, vertexSource);
    GLuint fs = compile(GL_FRAGMENT_SHADER, fragmentSource);
    if (!vs || !fs) {
        if (vs) glDeleteShader(vs);
        if (fs) glDeleteShader(fs);
        return 0;
    }
    GLuint program = glCreateProgram();
    glAttachShader(program, vs);
    glAttachShader(program, fs);
    glLinkProgram(program);
    glDeleteShader(vs);
    glDeleteShader(fs);
    GLint linked = GL_FALSE;
    glGetProgramiv(program, GL_LINK_STATUS, &linked);
    if (linked != GL_TRUE) { glDeleteProgram(program); return 0; }
    return program;
}

bool Renderer::init(ANativeWindow* window) {
    display_ = eglGetDisplay(EGL_DEFAULT_DISPLAY);
    if (display_ == EGL_NO_DISPLAY) { LOGE("eglGetDisplay failed"); return false; }
    if (!eglInitialize(display_, nullptr, nullptr)) { LOGE("eglInitialize failed"); return false; }

    const EGLint configAttribs[] = {
        EGL_SURFACE_TYPE, EGL_WINDOW_BIT,
        EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT,
        EGL_RED_SIZE, 8, EGL_GREEN_SIZE, 8, EGL_BLUE_SIZE, 8,
        EGL_DEPTH_SIZE, 16,
        EGL_NONE
    };
    EGLConfig config;
    EGLint numConfigs;
    eglChooseConfig(display_, configAttribs, &config, 1, &numConfigs);
    if (numConfigs <= 0) { LOGE("eglChooseConfig found no matching config"); return false; }

    EGLint format;
    eglGetConfigAttrib(display_, config, EGL_NATIVE_VISUAL_ID, &format);
    ANativeWindow_setBuffersGeometry(window, 0, 0, format);

    surface_ = eglCreateWindowSurface(display_, config, window, nullptr);
    const EGLint contextAttribs[] = { EGL_CONTEXT_CLIENT_VERSION, 3, EGL_NONE };
    context_ = eglCreateContext(display_, config, EGL_NO_CONTEXT, contextAttribs);

    if (!eglMakeCurrent(display_, surface_, surface_, context_)) {
        LOGE("eglMakeCurrent failed");
        return false;
    }

    eglQuerySurface(display_, surface_, EGL_WIDTH, &width_);
    eglQuerySurface(display_, surface_, EGL_HEIGHT, &height_);

    std::string err;
    if (!shader_.compile(kVertexShader, kFragmentShader, err)) {
        LOGE("shader compile failed: %s", err.c_str());
        return false;
    }
    boxMesh_.create();
    uiProgram_ = compileUiProgram();
    if (uiProgram_ != 0) {
        uiColorLoc_ = glGetUniformLocation(uiProgram_, "uColor");
        glGenBuffers(1, &uiVbo_);
    } else {
        LOGE("touch-control shader could not be created");
    }

    glEnable(GL_DEPTH_TEST);
    LOGI("Renderer initialized: %dx%d", width_, height_);
    return true;
}

void Renderer::resize(ANativeWindow* window) {
    if (display_ == EGL_NO_DISPLAY) return;
    eglQuerySurface(display_, surface_, EGL_WIDTH, &width_);
    eglQuerySurface(display_, surface_, EGL_HEIGHT, &height_);
}

void Renderer::renderFrame(const PhysicsWorld& world, const Character& character, const Camera& camera,
                           float stickX, float stickZ) {
    if (display_ == EGL_NO_DISPLAY) return;

    glViewport(0, 0, width_, height_);
    glClearColor(0.53f, 0.75f, 0.96f, 1.0f); // sky blue
    glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);

    shader_.use();
    Camera cam = camera;
    cam.aspect = height_ > 0 ? static_cast<float>(width_) / height_ : 1.f;
    Mat4 view = cam.viewMatrix(character.body.position);
    Mat4 proj = cam.projMatrix();
    shader_.setMat4("uView", view.m);
    shader_.setMat4("uProj", proj.m);

    // Draw every block.
    for (const auto& block : world.blocks()) {
        Mat4 scale; // reuse Mat4 as scale matrix via identity + manual diag edit
        scale.m[0] = block.halfExtents.x * 2.f;
        scale.m[5] = block.halfExtents.y * 2.f;
        scale.m[10] = block.halfExtents.z * 2.f;
        Mat4 model = Mat4::multiply(Mat4::translation(block.center), scale);
        shader_.setMat4("uModel", model.m);
        if (block.crazyCollision) shader_.setVec3("uColor", 1.0f, 0.35f, 0.2f); // orange = Fling pad
        else shader_.setVec3("uColor", 0.55f, 0.55f, 0.6f);
        boxMesh_.draw();
    }

    // Draw the character as a stand-in box (swap for a real skinned mesh later).
    Mat4 charScale;
    charScale.m[0] = character.body.radius * 2.f;
    charScale.m[5] = character.body.height;
    charScale.m[10] = character.body.radius * 2.f;
    Mat4 charModel = Mat4::multiply(character.worldMatrix(), charScale);
    shader_.setMat4("uModel", charModel.m);
    // Flash the character when it's stiff/flying, so the Fling is obviously visible.
    if (character.anim.isPhysicsDriven()) shader_.setVec3("uColor", 1.0f, 1.0f, 0.3f);
    else shader_.setVec3("uColor", 0.2f, 0.6f, 1.0f);
    boxMesh_.draw();

    drawTouchControls(stickX, stickZ);
    eglSwapBuffers(display_, surface_);
}

void Renderer::drawCircle(float cx, float cy, float rx, float ry, const float color[4]) {
    if (uiProgram_ == 0 || uiVbo_ == 0) return;
    constexpr int segments = 36;
    float vertices[(segments + 2) * 2];
    vertices[0] = cx;
    vertices[1] = cy;
    for (int i = 0; i <= segments; ++i) {
        const float angle = 6.28318530718f * static_cast<float>(i) / segments;
        vertices[2 + i * 2] = cx + std::cos(angle) * rx;
        vertices[3 + i * 2] = cy + std::sin(angle) * ry;
    }
    glUniform4fv(uiColorLoc_, 1, color);
    glBufferData(GL_ARRAY_BUFFER, sizeof(vertices), vertices, GL_STREAM_DRAW);
    glDrawArrays(GL_TRIANGLE_FAN, 0, segments + 2);
}

void Renderer::drawTouchControls(float stickX, float stickZ) {
    if (uiProgram_ == 0 || width_ <= 0 || height_ <= 0) return;
    const float aspect = static_cast<float>(width_) / static_cast<float>(height_);
    const float joystickRx = 0.19f;
    const float joystickRy = joystickRx * aspect;
    const float jumpRx = 0.145f;
    const float jumpRy = jumpRx * aspect;
    const float leftX = -0.68f;
    const float centerY = -0.64f;
    const float base[4] = {0.04f, 0.10f, 0.18f, 0.52f};
    const float rim[4] = {0.30f, 0.62f, 0.88f, 0.68f};
    const float knob[4] = {0.45f, 0.72f, 0.95f, 0.82f};
    const float jumpBase[4] = {0.06f, 0.20f, 0.12f, 0.58f};
    const float jumpInner[4] = {0.24f, 0.82f, 0.43f, 0.86f};

    glDisable(GL_DEPTH_TEST);
    glEnable(GL_BLEND);
    glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
    glUseProgram(uiProgram_);
    glBindBuffer(GL_ARRAY_BUFFER, uiVbo_);
    glEnableVertexAttribArray(0);
    glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, 2 * sizeof(float), nullptr);

    drawCircle(leftX, centerY, joystickRx, joystickRy, base);
    drawCircle(leftX, centerY, joystickRx * 0.88f, joystickRy * 0.88f, rim);
    const float knobX = leftX + std::max(-1.f, std::min(1.f, stickX)) * joystickRx * 0.52f;
    const float knobY = centerY - std::max(-1.f, std::min(1.f, stickZ)) * joystickRy * 0.52f;
    drawCircle(knobX, knobY, joystickRx * 0.43f, joystickRy * 0.43f, knob);

    drawCircle(0.68f, centerY, jumpRx, jumpRy, jumpBase);
    drawCircle(0.68f, centerY, jumpRx * 0.72f, jumpRy * 0.72f, jumpInner);

    glDisableVertexAttribArray(0);
    glBindBuffer(GL_ARRAY_BUFFER, 0);
    glDisable(GL_BLEND);
    glEnable(GL_DEPTH_TEST);
}

void Renderer::shutdown() {
    boxMesh_.destroy();
    if (uiVbo_) { glDeleteBuffers(1, &uiVbo_); uiVbo_ = 0; }
    if (uiProgram_) { glDeleteProgram(uiProgram_); uiProgram_ = 0; }
    if (display_ != EGL_NO_DISPLAY) {
        eglMakeCurrent(display_, EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT);
        if (context_ != EGL_NO_CONTEXT) eglDestroyContext(display_, context_);
        if (surface_ != EGL_NO_SURFACE) eglDestroySurface(display_, surface_);
        eglTerminate(display_);
    }
    display_ = EGL_NO_DISPLAY;
    surface_ = EGL_NO_SURFACE;
    context_ = EGL_NO_CONTEXT;
}

} // namespace fling
