#pragma once
#include <android/native_window.h>
#include <EGL/egl.h>
#include <vector>
#include <array>
#include <string>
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
    bool init(ANativeWindow* window, int graphicsQuality = 1);
    void shutdown();
    void resize(ANativeWindow* window);
    const std::string& lastError() const { return lastError_; }
    void renderFrame(const PhysicsWorld& world, const Character& character,
                     const std::vector<Character>& remotePlayers, const Camera& camera,
                     float stickX = 0.f, float stickZ = 0.f,
                     const Vec3* sheriffShotFrom = nullptr,
                     const Vec3* sheriffShotTo = nullptr,
                     float sheriffShotTimer = 0.f,
                     bool shiftLockEnabled = false,
                     bool christmasEvent = false,
                     int christmasGiftsCollected = 0,
                     float christmasEventElapsed = 0.f);
    bool renderAvatarThumbnail(const Character& avatar, const Vec3& shirtColor,
                               int width, int height, std::vector<uint8_t>& rgba);

private:
    EGLDisplay display_ = EGL_NO_DISPLAY;
    EGLSurface surface_ = EGL_NO_SURFACE;
    EGLContext context_ = EGL_NO_CONTEXT;
    int width_ = 0, height_ = 0;
    int graphicsQuality_ = 1;
    std::string lastError_;

    Shader shader_;
    std::array<GLuint, 5> christmasMaterialTextures_{};
    GLint materialStyleLoc_ = -1;
    GLint materialTextureLoc_ = -1;
    GLint textureRepeatLoc_ = -1;
    GLint cartoonStyleLoc_ = -1;
    GLint cartoonTimeLoc_ = -1;
    bool christmasEventStyle_ = false;
    BoxMesh boxMesh_;
    SphereMesh sphereMesh_;
    CylinderMesh cylinderMesh_;
    ConeMesh coneMesh_;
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
    GLuint defaultAvatarVao_ = 0;
    GLuint defaultAvatarVbo_ = 0;
    GLuint defaultAvatarEbo_ = 0;
    GLsizei defaultAvatarIndexCount_ = 0;
    struct AvatarPartRange { GLsizei firstIndex = 0; GLsizei indexCount = 0; Vec3 pivot{}; std::array<float, 4> pivotQuaternion{0.f, 0.f, 0.f, 1.f}; };
    std::array<AvatarPartRange, 7> defaultAvatarPartRanges_{};
    float defaultAvatarAnimationScale_ = 0.35f;
    bool defaultAvatarUploadAttempted_ = false;
    bool defaultAvatarFallbackLogged_ = false;
    GLuint avatarAccessoryVao_ = 0;
    GLuint avatarAccessoryVbo_ = 0;
    GLuint avatarAccessoryEbo_ = 0;
    GLsizei avatarAccessoryIndexCount_ = 0;
    std::array<float, 8> avatarAccessoryPlacement_{};
    Mat4 currentView_;
    Mat4 currentProjection_;
    Vec3 currentCameraPosition_;
    GLuint avatarThumbnailFramebuffer_ = 0;
    GLuint avatarThumbnailTexture_ = 0;
    GLuint avatarThumbnailDepth_ = 0;
    int avatarThumbnailWidth_ = 0;
    int avatarThumbnailHeight_ = 0;

    void drawTouchControls(float stickX, float stickZ, bool shiftLockEnabled);
    void createChristmasMaterialTextures();
    void drawChristmasEventHud(int giftsCollected, float elapsedSeconds);
    void drawChatBubbles(const Character& character, const std::vector<Character>& remotePlayers);
    void drawCircle(float cx, float cy, float rx, float ry, const float color[4]);
    void drawRect(float cx, float cy, float halfW, float halfH, const float color[4]);
    void drawBox(const Mat4& root, const Vec3& center, const Vec3& size, const Vec3& color);
    void drawSphere(const Mat4& root, const Vec3& center, const Vec3& size, const Vec3& color);
    void drawCylinder(const Mat4& root, const Vec3& center, const Vec3& size, const Vec3& color);
    void drawBaconHair(const Mat4& root, const Vec3& headCenter);
    void uploadNoobFaceTexture();
    void uploadDefaultAvatarMesh();
    void drawDefaultAvatar(const Mat4& root, const Character& character,
                           const Vec3* torsoColorOverride = nullptr);
    void drawBaconFallbackAvatar(const Mat4& root, const Character& character, bool localPlayer);
    void drawDefaultAvatarTool(const Mat4& root, const Character& character);
    void uploadAvatarAccessoryMesh();
    void drawAvatarAccessory(const Mat4& root, const Vec3& headCenter);
    void drawFaceDecal(const Mat4& root, const Vec3& headCenter,
                       float surfaceZ = 0.266f,
                       const Vec3& decalScale = Vec3{0.34f, 0.34f, 1.f});
    void drawLimb(const Mat4& root, const Vec3& pivot, const Vec3& size,
                  float swingRadians, const Vec3& color, float twistRadians = 0.f);
    void drawSheriffBeam(const Vec3& from, const Vec3& to, float intensity);
    void drawAvatar(const Character& character, bool localPlayer);
};

} // namespace fling
