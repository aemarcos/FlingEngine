#pragma once
#include <android/native_window.h>
#include <EGL/egl.h>
#include <vector>
#include <cstdint>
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
    void renderFrame(const PhysicsWorld& world, const Character& character,
                     const std::vector<Character>& remotePlayers, const Camera& camera,
                     float stickX = 0.f, float stickZ = 0.f,
                     float joinElapsedSeconds = 10.f);

private:
    EGLDisplay display_ = EGL_NO_DISPLAY;
    EGLSurface surface_ = EGL_NO_SURFACE;
    EGLContext context_ = EGL_NO_CONTEXT;
    int width_ = 0, height_ = 0;

    Shader shader_;
    BoxMesh boxMesh_;
    SphereMesh sphereMesh_;
    CylinderMesh cylinderMesh_;
    GLuint uiProgram_ = 0;
    GLuint uiVbo_ = 0;
    GLint uiColorLoc_ = -1;
    GLuint faceProgram_ = 0;
    GLuint faceVao_ = 0;
    GLuint faceVbo_ = 0;
    GLuint faceTexture_ = 0;
    std::vector<uint8_t> faceTexturePixels_;
    int faceTextureWidth_ = 0;
    int faceTextureHeight_ = 0;
    GLint faceModelLoc_ = -1;
    GLint faceViewLoc_ = -1;
    GLint faceProjLoc_ = -1;
    GLint faceSamplerLoc_ = -1;
    Mat4 currentView_;
    Mat4 currentProjection_;

    void drawTouchControls(float stickX, float stickZ);
    void drawJoinOverlay(float elapsedSeconds);
    void drawPixelText(const char* text, float left, float top, float cellW, float cellH,
                       const float color[4]);
    void drawCircle(float cx, float cy, float rx, float ry, const float color[4]);
    void drawRect(float cx, float cy, float halfW, float halfH, const float color[4]);
    void drawBox(const Mat4& root, const Vec3& center, const Vec3& size, const Vec3& color);
    void drawSphere(const Mat4& root, const Vec3& center, const Vec3& size, const Vec3& color);
    void drawCylinder(const Mat4& root, const Vec3& center, const Vec3& size, const Vec3& color);
    void uploadNoobFaceTexture();
    void drawFaceDecal(const Mat4& root, const Vec3& headCenter);
    void drawLimb(const Mat4& root, const Vec3& pivot, const Vec3& size,
                  float swingRadians, const Vec3& color);
    void drawAvatar(const Character& character, bool localPlayer);
};

} // namespace fling
