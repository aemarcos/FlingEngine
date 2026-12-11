#pragma once
#include <android/native_window.h>
#include <EGL/egl.h>
#include "Shader.h"
#include "Mesh.h"
#include "Camera.h"
#include "../math/Mat4.h"
#include "../physics/PhysicsWorld.h"
#include "../character/Character.h"

namespace fling {

class Renderer {
public:
    bool init(ANativeWindow* window);
    void shutdown();
    void resize(ANativeWindow* window);

    // Draws every block in the world plus the character, from the camera's point of view.
    void renderFrame(const PhysicsWorld& world, const Character& character, const Camera& camera,
                     float stickX = 0.f, float stickZ = 0.f);

private:
    EGLDisplay display_ = EGL_NO_DISPLAY;
    EGLSurface surface_ = EGL_NO_SURFACE;
    EGLContext context_ = EGL_NO_CONTEXT;
    int width_ = 0, height_ = 0;

    Shader shader_;
    BoxMesh boxMesh_;
    GLuint uiProgram_ = 0;
    GLuint uiVbo_ = 0;
    GLint uiColorLoc_ = -1;

    void drawTouchControls(float stickX, float stickZ);
    void drawCircle(float cx, float cy, float rx, float ry, const float color[4]);
};

} // namespace fling
