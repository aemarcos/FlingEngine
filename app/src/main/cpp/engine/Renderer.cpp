#include "Renderer.h"
#include <android/log.h>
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

    glEnable(GL_DEPTH_TEST);
    LOGI("Renderer initialized: %dx%d", width_, height_);
    return true;
}

void Renderer::resize(ANativeWindow* window) {
    if (display_ == EGL_NO_DISPLAY) return;
    eglQuerySurface(display_, surface_, EGL_WIDTH, &width_);
    eglQuerySurface(display_, surface_, EGL_HEIGHT, &height_);
}

void Renderer::renderFrame(const PhysicsWorld& world, const Character& character, const Camera& camera) {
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

    eglSwapBuffers(display_, surface_);
}

void Renderer::shutdown() {
    boxMesh_.destroy();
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
