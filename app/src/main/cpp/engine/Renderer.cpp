#include "Renderer.h"
#include "FaceTextureBridge.h"
#include <android/log.h>
#include <cmath>
#include <algorithm>
#include <utility>
#include <cstring>
#include <iterator>

#define LOG_TAG "FlingRenderer"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)

namespace fling {

static const char* kVertexShader = R"( #version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
uniform mat4 uModel;
uniform mat4 uView;
uniform mat4 uProj;
out mediump vec3 vNormal;
out mediump vec3 vWorldPos;
void main() {
    vec4 world = uModel * vec4(aPos, 1.0);
    vWorldPos = world.xyz;
    vNormal = transpose(inverse(mat3(uModel))) * aNormal;
    gl_Position = uProj * uView * world;
}
)";

static const char* kFragmentShader = R"( #version 300 es
precision highp float;
in mediump vec3 vNormal;
in mediump vec3 vWorldPos;
uniform vec3 uColor;
uniform vec3 uCameraPos;
out vec4 fragColor;
const float PI = 3.14159265359;
float distributionGGX(float nDotH, float roughness) {
    float a = roughness * roughness;
    float a2 = a * a;
    float d = nDotH * nDotH * (a2 - 1.0) + 1.0;
    return a2 / max(PI * d * d, 0.001);
}
float geometrySchlickGGX(float nDotV, float roughness) {
    float r = roughness + 1.0;
    float k = (r * r) / 8.0;
    return nDotV / max(nDotV * (1.0 - k) + k, 0.001);
}
vec3 fresnelSchlick(float cosTheta, vec3 f0) {
    return f0 + (1.0 - f0) * pow(1.0 - clamp(cosTheta, 0.0, 1.0), 5.0);
}
void main() {
    vec3 n = normalize(vNormal);
    vec3 lightDir = normalize(vec3(-0.38, 0.84, 0.40));
    vec3 viewDir = normalize(uCameraPos - vWorldPos);
    vec3 halfDir = normalize(lightDir + viewDir);
    float nDotL = max(dot(n, lightDir), 0.0);
    float nDotV = max(dot(n, viewDir), 0.001);
    float nDotH = max(dot(n, halfDir), 0.0);
    float hDotV = max(dot(halfDir, viewDir), 0.0);
    float roughness = 0.48; // classic plastic with broad, restrained highlights
    vec3 albedo = pow(clamp(uColor, 0.0, 1.0), vec3(2.2));
    vec3 f0 = vec3(0.045);
    vec3 fresnel = fresnelSchlick(hDotV, f0);
    float distribution = distributionGGX(nDotH, roughness);
    float geometry = geometrySchlickGGX(nDotV, roughness) * geometrySchlickGGX(nDotL, roughness);
    vec3 specular = (distribution * geometry * fresnel) / max(4.0 * nDotV * nDotL, 0.001);
    vec3 diffuse = (1.0 - fresnel) * albedo / PI;
    vec3 sunColor = vec3(1.0, 0.94, 0.82) * 2.0;
    float skyHemisphere = 0.5 + 0.5 * n.y;
    vec3 ambient = mix(vec3(0.055, 0.060, 0.075), vec3(0.25, 0.34, 0.48), skyHemisphere);
    vec3 lit = ambient * albedo + (diffuse + specular) * sunColor * nDotL;
    // Filmic compression avoids clipped highlights on yellow and blue classic parts.
    vec3 mapped = lit / (lit + vec3(1.0));
    mapped = pow(mapped, vec3(1.0 / 2.2));
    float fog = smoothstep(30.0, 100.0, distance(uCameraPos, vWorldPos));
    vec3 sky = vec3(0.48, 0.72, 0.94);
    fragColor = vec4(mix(mapped, sky, fog), 1.0);
}
)";

static GLuint compileUiProgram() {
    const char* vertexSource = R"( #version 300 es
        layout(location = 0) in vec2 aPos;
        void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
    )";
    const char* fragmentSource = R"( #version 300 es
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
        if (ok != GL_TRUE) {
            GLint length = 0;
            glGetShaderiv(shader, GL_INFO_LOG_LENGTH, &length);
            std::vector<char> log(static_cast<size_t>(std::max(1, length)));
            glGetShaderInfoLog(shader, length, nullptr, log.data());
            LOGE("UI shader compile: %s", log.data());
            glDeleteShader(shader);
            return 0;
        }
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
    if (linked != GL_TRUE) {
        GLint length = 0;
        glGetProgramiv(program, GL_INFO_LOG_LENGTH, &length);
        std::vector<char> log(static_cast<size_t>(std::max(1, length)));
        glGetProgramInfoLog(program, length, nullptr, log.data());
        LOGE("UI shader link: %s", log.data());
        glDeleteProgram(program);
        return 0;
    }
    return program;
}

static GLuint compileFaceProgram() {
    const char* vertexSource = R"( #version 300 es
        layout(location = 0) in vec3 aPos;
        layout(location = 1) in vec2 aUV;
        uniform mat4 uModel;
        uniform mat4 uView;
        uniform mat4 uProj;
        out vec2 vUV;
        void main() {
            vUV = aUV;
            gl_Position = uProj * uView * uModel * vec4(aPos, 1.0);
        }
    )";
    const char* fragmentSource = R"( #version 300 es
        precision mediump float;
        in vec2 vUV;
        uniform sampler2D uFace;
        out vec4 fragColor;
        void main() {
            vec4 texel = texture(uFace, vUV);
            if (texel.a < 0.025) discard;
            fragColor = texel;
        }
    )";
    auto compile = [](GLenum type, const char* source) -> GLuint {
        GLuint shader = glCreateShader(type);
        glShaderSource(shader, 1, &source, nullptr);
        glCompileShader(shader);
        GLint ok = GL_FALSE;
        glGetShaderiv(shader, GL_COMPILE_STATUS, &ok);
        if (ok != GL_TRUE) {
            GLint length = 0;
            glGetShaderiv(shader, GL_INFO_LOG_LENGTH, &length);
            std::vector<char> log(static_cast<size_t>(std::max(1, length)));
            glGetShaderInfoLog(shader, length, nullptr, log.data());
            LOGE("Face shader compile: %s", log.data());
            glDeleteShader(shader);
            return 0;
        }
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
    if (linked != GL_TRUE) {
        GLint length = 0;
        glGetProgramiv(program, GL_INFO_LOG_LENGTH, &length);
        std::vector<char> log(static_cast<size_t>(std::max(1, length)));
        glGetProgramInfoLog(program, length, nullptr, log.data());
        LOGE("Face shader link: %s", log.data());
        glDeleteProgram(program);
        return 0;
    }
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
        EGL_DEPTH_SIZE, 24,
        EGL_NONE
    };
    EGLConfig config{};
    EGLint numConfigs = 0;
    if (!eglChooseConfig(display_, configAttribs, &config, 1, &numConfigs) || numConfigs <= 0) {
        LOGE("eglChooseConfig found no matching config");
        return false;
    }

    EGLint format = 0;
    eglGetConfigAttrib(display_, config, EGL_NATIVE_VISUAL_ID, &format);
    ANativeWindow_setBuffersGeometry(window, 0, 0, format);
    surface_ = eglCreateWindowSurface(display_, config, window, nullptr);
    const EGLint contextAttribs[] = { EGL_CONTEXT_CLIENT_VERSION, 3, EGL_NONE };
    context_ = eglCreateContext(display_, config, EGL_NO_CONTEXT, contextAttribs);
    if (surface_ == EGL_NO_SURFACE || context_ == EGL_NO_CONTEXT ||
        !eglMakeCurrent(display_, surface_, surface_, context_)) {
        LOGE("EGL surface/context setup failed: 0x%x", eglGetError());
        return false;
    }

    eglQuerySurface(display_, surface_, EGL_WIDTH, &width_);
    eglQuerySurface(display_, surface_, EGL_HEIGHT, &height_);
    std::string err;
    if (!shader_.compile(kVertexShader, kFragmentShader, err)) {
        LOGE("3D shader compile failed: %s", err.c_str());
        return false;
    }
    boxMesh_.create();
    sphereMesh_.create();
    cylinderMesh_.create();
    uiProgram_ = compileUiProgram();
    if (uiProgram_ != 0) {
        uiColorLoc_ = glGetUniformLocation(uiProgram_, "uColor");
        glGenBuffers(1, &uiVbo_);
    }

    faceProgram_ = compileFaceProgram();
    if (faceProgram_ != 0) {
        faceModelLoc_ = glGetUniformLocation(faceProgram_, "uModel");
        faceViewLoc_ = glGetUniformLocation(faceProgram_, "uView");
        faceProjLoc_ = glGetUniformLocation(faceProgram_, "uProj");
        faceSamplerLoc_ = glGetUniformLocation(faceProgram_, "uFace");
        const float faceVertices[] = {
            -0.5f, -0.5f, 0.f, 0.f, 1.f,
             0.5f, -0.5f, 0.f, 1.f, 1.f,
             0.5f,  0.5f, 0.f, 1.f, 0.f,
            -0.5f, -0.5f, 0.f, 0.f, 1.f,
             0.5f,  0.5f, 0.f, 1.f, 0.f,
            -0.5f,  0.5f, 0.f, 0.f, 0.f
        };
        glGenVertexArrays(1, &faceVao_);
        glGenBuffers(1, &faceVbo_);
        glBindVertexArray(faceVao_);
        glBindBuffer(GL_ARRAY_BUFFER, faceVbo_);
        glBufferData(GL_ARRAY_BUFFER, sizeof(faceVertices), faceVertices, GL_STATIC_DRAW);
        glEnableVertexAttribArray(0);
        glVertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, 5 * sizeof(float), nullptr);
        glEnableVertexAttribArray(1);
        glVertexAttribPointer(1, 2, GL_FLOAT, GL_FALSE, 5 * sizeof(float), reinterpret_cast<void*>(3 * sizeof(float)));
        glBindVertexArray(0);
    }

    glEnable(GL_DEPTH_TEST);
    glDepthFunc(GL_LEQUAL);
    glEnable(GL_CULL_FACE);
    glCullFace(GL_BACK);
    glEnable(GL_BLEND);
    glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
    LOGI("Renderer initialized: %dx%d (classic R6 avatar renderer)", width_, height_);
    return true;
}

void Renderer::resize(ANativeWindow* window) {
    if (display_ == EGL_NO_DISPLAY || surface_ == EGL_NO_SURFACE || !window) return;
    eglQuerySurface(display_, surface_, EGL_WIDTH, &width_);
    eglQuerySurface(display_, surface_, EGL_HEIGHT, &height_);
    glViewport(0, 0, width_, height_);
}

static Mat4 scaleMatrix(const Vec3& size) {
    Mat4 m;
    m.m[0] = size.x;
    m.m[5] = size.y;
    m.m[10] = size.z;
    return m;
}

void Renderer::drawBox(const Mat4& root, const Vec3& center, const Vec3& size, const Vec3& color) {
    Mat4 model = Mat4::multiply(root, Mat4::translation(center));
    model = Mat4::multiply(model, scaleMatrix(size));
    shader_.setMat4("uModel", model.m);
    shader_.setVec3("uColor", color.x, color.y, color.z);
    boxMesh_.draw();
}

void Renderer::drawSphere(const Mat4& root, const Vec3& center, const Vec3& size, const Vec3& color) {
    Mat4 model = Mat4::multiply(root, Mat4::translation(center));
    model = Mat4::multiply(model, scaleMatrix(size));
    shader_.setMat4("uModel", model.m);
    shader_.setVec3("uColor", color.x, color.y, color.z);
    sphereMesh_.draw();
}

void Renderer::drawCylinder(const Mat4& root, const Vec3& center, const Vec3& size, const Vec3& color) {
    Mat4 model = Mat4::multiply(root, Mat4::translation(center));
    model = Mat4::multiply(model, scaleMatrix(size));
    shader_.setMat4("uModel", model.m);
    shader_.setVec3("uColor", color.x, color.y, color.z);
    cylinderMesh_.draw();
}

void Renderer::uploadNoobFaceTexture() {
    if (faceProgram_ == 0) return;
    std::vector<uint8_t> rgba;
    int width = 0, height = 0;
    if (consumeNoobFaceTexture(rgba, width, height)) {
        faceTexturePixels_ = std::move(rgba);
        faceTextureWidth_ = width;
        faceTextureHeight_ = height;
    }
    if (faceTexturePixels_.empty() || faceTextureWidth_ <= 0 || faceTextureHeight_ <= 0) return;
    if (faceTexturePixels_.size() != static_cast<size_t>(faceTextureWidth_) * faceTextureHeight_ * 4u) return;
    if (faceTexture_) return;
    glGenTextures(1, &faceTexture_);
    glBindTexture(GL_TEXTURE_2D, faceTexture_);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
    glPixelStorei(GL_UNPACK_ALIGNMENT, 1);
    glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, faceTextureWidth_, faceTextureHeight_, 0,
                 GL_RGBA, GL_UNSIGNED_BYTE, faceTexturePixels_.data());
    glBindTexture(GL_TEXTURE_2D, 0);
}

void Renderer::drawFaceDecal(const Mat4& root, const Vec3& headCenter) {
    if (!faceTexture_ || faceProgram_ == 0 || faceVao_ == 0) return;
    Mat4 model = Mat4::multiply(root, Mat4::translation({headCenter.x, headCenter.y, 0.266f}));
    model = Mat4::multiply(model, scaleMatrix({0.34f, 0.34f, 1.f}));
    glEnable(GL_BLEND);
    glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
    glUseProgram(faceProgram_);
    glUniformMatrix4fv(faceModelLoc_, 1, GL_FALSE, model.m);
    glUniformMatrix4fv(faceViewLoc_, 1, GL_FALSE, currentView_.m);
    glUniformMatrix4fv(faceProjLoc_, 1, GL_FALSE, currentProjection_.m);
    glUniform1i(faceSamplerLoc_, 0);
    glActiveTexture(GL_TEXTURE0);
    glBindTexture(GL_TEXTURE_2D, faceTexture_);
    glBindVertexArray(faceVao_);
    glDrawArrays(GL_TRIANGLES, 0, 6);
    glBindVertexArray(0);
    glBindTexture(GL_TEXTURE_2D, 0);
    shader_.use();
}

void Renderer::drawLimb(const Mat4& root, const Vec3& pivot, const Vec3& size,
                        float swingRadians, const Vec3& color) {
    Mat4 model = Mat4::multiply(root, Mat4::translation(pivot));
    model = Mat4::multiply(model, Mat4::rotation({0.f, 0.f, 1.f}, swingRadians));
    model = Mat4::multiply(model, Mat4::translation({0.f, -size.y * 0.5f, 0.f}));
    model = Mat4::multiply(model, scaleMatrix(size));
    shader_.setMat4("uModel", model.m);
    shader_.setVec3("uColor", color.x, color.y, color.z);
    boxMesh_.draw();
}

void Renderer::drawAvatar(const Character& character, bool localPlayer) {
    const Mat4 root = character.worldMatrix();
    const bool flinging = character.anim.isPhysicsDriven();
    float swing = flinging ? 0.f : character.walkSwing();
    const float limbWobble = flinging ? 0.f : character.classicLimbWobble();
    const float headBob = flinging ? 0.f : character.headBob();

    // Classic blocky torso and four separate limbs, all welded to the rigid
    // character frame so the whole R6 figure tumbles together during Fling.
    drawBox(root, {0.f, 0.10f, 0.f}, {0.62f, 0.62f, 0.34f}, character.torsoColor);
    drawBox(root, {0.f, -0.10f, 0.176f}, {0.34f, 0.12f, 0.018f},
            {std::min(1.f, character.torsoColor.x + 0.20f),
             std::min(1.f, character.torsoColor.y + 0.20f),
             std::min(1.f, character.torsoColor.z + 0.12f)});

    float armSwingLeft = -swing + limbWobble;
    float armSwingRight = swing - limbWobble * 0.72f;
    float legSwingLeft = swing - limbWobble * 0.48f;
    float legSwingRight = -swing + limbWobble * 0.84f;
    if (character.anim.state() == AnimState::GettingUp) {
        armSwingLeft = -0.48f;
        armSwingRight = 0.36f;
    } else if (character.body.velocity.y > 1.0f && !flinging) {
        armSwingLeft = -0.48f;
        armSwingRight = 0.48f;
        legSwingLeft = 0.20f;
        legSwingRight = -0.20f;
    }

    drawLimb(root, {-0.43f, 0.34f, 0.f}, {0.24f, 0.68f, 0.29f}, armSwingLeft, character.armColor);
    drawLimb(root, { 0.43f, 0.34f, 0.f}, {0.24f, 0.68f, 0.29f}, armSwingRight, character.armColor);
    drawLimb(root, {-0.16f, -0.21f, 0.f}, {0.28f, 0.70f, 0.31f}, legSwingLeft, character.legColor);
    drawLimb(root, { 0.16f, -0.21f, 0.f}, {0.28f, 0.70f, 0.31f}, legSwingRight, character.legColor);

    // Classic noob head: a true cylinder with a flat 2D face decal layout.
    const Vec3 headCenter{0.f, 0.72f + headBob, 0.f};
    const Vec3 headColor = (flinging && localPlayer)
        ? Vec3{1.0f, 0.88f, 0.28f} : character.headColor;
    constexpr float headRadius = 0.26f;
    drawCylinder(root, headCenter, {headRadius * 2.f, 0.44f, headRadius * 2.f}, headColor);

    // The exact generated 2D transparent PNG is mapped as a flat face decal.
    drawFaceDecal(root, headCenter);
    if (!faceTexture_) {
        const float faceZ = headRadius + 0.006f;
        drawSphere(root, {-0.086f, headCenter.y + 0.048f, faceZ - 0.008f},
                   {0.026f, 0.043f, 0.006f}, character.faceColor);
        drawSphere(root, { 0.086f, headCenter.y + 0.048f, faceZ - 0.008f},
                   {0.026f, 0.043f, 0.006f}, character.faceColor);
        for (int i = 0; i <= 12; ++i) {
            const float x = -0.108f + 0.018f * static_cast<float>(i);
            const float nx = x / 0.108f;
            const float y = headCenter.y - 0.112f + 0.056f * nx * nx;
            const float z = std::sqrt(std::max(0.001f, headRadius * headRadius - x * x)) + 0.006f;
            drawSphere(root, {x, y, z}, {0.012f, 0.014f, 0.005f}, character.faceColor);
        }
    }

}

void Renderer::renderFrame(const PhysicsWorld& world, const Character& character,
                           const std::vector<Character>& remotePlayers, const Camera& camera,
                           float stickX, float stickZ, float joinElapsedSeconds) {
    if (display_ == EGL_NO_DISPLAY || surface_ == EGL_NO_SURFACE) return;
    glViewport(0, 0, width_, height_);
    glClearColor(0.48f, 0.72f, 0.94f, 1.0f);
    glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);

    shader_.use();
    Camera cam = camera;
    cam.aspect = height_ > 0 ? static_cast<float>(width_) / static_cast<float>(height_) : 1.f;
    const Mat4 view = cam.viewMatrix(character.body.position);
    const Mat4 proj = cam.projMatrix();
    currentView_ = view;
    currentProjection_ = proj;
    uploadNoobFaceTexture();
    shader_.setMat4("uView", view.m);
    shader_.setMat4("uProj", proj.m);
    const Vec3 cameraPosition = cam.position(character.body.position);
    shader_.setVec3("uCameraPos", cameraPosition.x, cameraPosition.y, cameraPosition.z);

    for (const auto& block : world.blocks()) {
        Mat4 model = Mat4::multiply(Mat4::translation(block.center), scaleMatrix(block.halfExtents * 2.f));
        shader_.setMat4("uModel", model.m);
        if (block.crazyCollision) {
            shader_.setVec3("uColor", 1.0f, 0.30f, 0.08f);
        } else {
            shader_.setVec3("uColor", block.color.x, block.color.y, block.color.z);
        }
        boxMesh_.draw();
    }

    for (const Character& remote : remotePlayers) drawAvatar(remote, false);
    drawAvatar(character, true);

    drawTouchControls(stickX, stickZ);
    drawJoinOverlay(joinElapsedSeconds);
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

void Renderer::drawRect(float cx, float cy, float halfW, float halfH, const float color[4]) {
    if (uiProgram_ == 0 || uiVbo_ == 0) return;
    const float vertices[] = {
        cx-halfW, cy-halfH, cx+halfW, cy-halfH, cx+halfW, cy+halfH,
        cx-halfW, cy-halfH, cx+halfW, cy+halfH, cx-halfW, cy+halfH
    };
    glUniform4fv(uiColorLoc_, 1, color);
    glBufferData(GL_ARRAY_BUFFER, sizeof(vertices), vertices, GL_STREAM_DRAW);
    glDrawArrays(GL_TRIANGLES, 0, 6);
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
    const float base[4] = {0.035f, 0.075f, 0.12f, 0.50f};
    const float rim[4] = {0.22f, 0.52f, 0.76f, 0.72f};
    const float knob[4] = {0.43f, 0.70f, 0.96f, 0.90f};
    const float jumpBase[4] = {0.04f, 0.16f, 0.09f, 0.58f};
    const float jumpInner[4] = {0.22f, 0.78f, 0.36f, 0.92f};
    const float resetBase[4] = {0.82f, 0.25f, 0.12f, 0.78f};
    const float resetMark[4] = {1.f, 1.f, 1.f, 0.96f};
    const float chatBase[4] = {0.035f, 0.10f, 0.18f, 0.82f};
    const float chatMark[4] = {0.92f, 0.96f, 1.f, 0.98f};
    const float chatInner[4] = {0.08f, 0.18f, 0.27f, 1.f};

    glDisable(GL_DEPTH_TEST);
    glEnable(GL_BLEND);
    glUseProgram(uiProgram_);
    glBindBuffer(GL_ARRAY_BUFFER, uiVbo_);
    glEnableVertexAttribArray(0);
    glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, 2 * sizeof(float), nullptr);

    drawCircle(leftX, centerY, joystickRx, joystickRy, base);
    drawCircle(leftX, centerY, joystickRx * 0.88f, joystickRy * 0.88f, rim);
    const float knobX = leftX + std::max(-1.f, std::min(1.f, stickX)) * joystickRx * 0.52f;
    const float knobY = centerY - std::max(-1.f, std::min(1.f, stickZ)) * joystickRy * 0.52f;
    drawCircle(knobX, knobY, joystickRx * 0.43f, joystickRy * 0.43f, knob);
    drawCircle(-0.84f, 0.82f, 0.095f, 0.095f * aspect, chatBase);
    drawRect(-0.84f, 0.825f, 0.052f, 0.032f * aspect, chatMark);
    drawRect(-0.84f, 0.825f, 0.040f, 0.021f * aspect, chatInner);
    drawRect(-0.875f, 0.785f, 0.013f, 0.014f * aspect, chatMark);
    drawCircle(0.68f, centerY, jumpRx, jumpRy, jumpBase);
    drawCircle(0.68f, centerY, jumpRx * 0.72f, jumpRy * 0.72f, jumpInner);

    // Top-right reset control. Its white cross is drawn as two simple HUD bars.
    drawCircle(0.84f, 0.80f, 0.075f, 0.075f * aspect, resetBase);
    drawRect(0.84f, 0.80f, 0.034f, 0.009f * aspect, resetMark);
    drawRect(0.84f, 0.80f, 0.009f, 0.034f * aspect, resetMark);

    glDisableVertexAttribArray(0);
    glBindBuffer(GL_ARRAY_BUFFER, 0);
    glDisable(GL_BLEND);
    glEnable(GL_DEPTH_TEST);
}


static uint8_t pixelGlyphRow(char c, int row) {
    if (row < 0 || row >= 7) return 0;
    static const uint8_t glyphs[26][7] = {
        {14,17,17,31,17,17,17}, // A
        {30,17,17,30,17,17,30}, // B
        {14,17,16,16,16,17,14}, // C
        {30,17,17,17,17,17,30}, // D
        {31,16,16,30,16,16,31}, // E
        {31,16,16,30,16,16,16}, // F
        {14,17,16,23,17,17,14}, // G
        {17,17,17,31,17,17,17}, // H
        {31,4,4,4,4,4,31},      // I
        {7,2,2,2,18,18,12},     // J
        {17,18,20,24,20,18,17}, // K
        {16,16,16,16,16,16,31}, // L
        {17,27,21,21,17,17,17}, // M
        {17,25,25,21,19,19,17}, // N
        {14,17,17,17,17,17,14}, // O
        {30,17,17,30,16,16,16}, // P
        {14,17,17,17,21,18,13}, // Q
        {30,17,17,30,20,18,17}, // R
        {15,16,16,14,1,1,30},   // S
        {31,4,4,4,4,4,4},       // T
        {17,17,17,17,17,17,14}, // U
        {17,17,17,17,17,10,4},  // V
        {17,17,17,21,21,21,10}, // W
        {17,17,10,4,10,17,17},  // X
        {17,17,10,4,4,4,4},     // Y
        {31,1,2,4,8,16,31}      // Z
    };
    if (c >= 'a' && c <= 'z') c = static_cast<char>(c - 'a' + 'A');
    if (c < 'A' || c > 'Z') return 0;
    return glyphs[c - 'A'][row];
}

void Renderer::drawPixelText(const char* text, float left, float top, float cellW,
                             float cellH, const float color[4]) {
    if (!text || !*text || uiProgram_ == 0 || uiVbo_ == 0) return;
    std::vector<float> vertices;
    const size_t length = std::strlen(text);
    vertices.reserve(length * 5u * 7u * 12u);
    for (size_t ci = 0; ci < length; ++ci) {
        const char c = text[ci];
        if (c == ' ') continue;
        for (int row = 0; row < 7; ++row) {
            const uint8_t bits = pixelGlyphRow(c, row);
            for (int col = 0; col < 5; ++col) {
                if ((bits & (1u << (4 - col))) == 0) continue;
                const float x0 = left + static_cast<float>(ci) * cellW * 6.f + static_cast<float>(col) * cellW;
                const float y0 = top - static_cast<float>(row) * cellH;
                const float x1 = x0 + cellW * 0.78f;
                const float y1 = y0 - cellH * 0.78f;
                const float quad[] = {x0,y0, x1,y0, x1,y1, x0,y0, x1,y1, x0,y1};
                vertices.insert(vertices.end(), std::begin(quad), std::end(quad));
            }
        }
    }
    if (vertices.empty()) return;
    glUseProgram(uiProgram_);
    glUniform4fv(uiColorLoc_, 1, color);
    glBindBuffer(GL_ARRAY_BUFFER, uiVbo_);
    glBufferData(GL_ARRAY_BUFFER, static_cast<GLsizeiptr>(vertices.size() * sizeof(float)),
                 vertices.data(), GL_STREAM_DRAW);
    glEnableVertexAttribArray(0);
    glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, 2 * sizeof(float), nullptr);
    glDrawArrays(GL_TRIANGLES, 0, static_cast<GLsizei>(vertices.size() / 2u));
}

void Renderer::drawJoinOverlay(float elapsedSeconds) {
    // Fully native, frame-driven C++ transition. No Android View animation,
    // ProgressBar spinner, ValueAnimator or platform transition is involved.
    constexpr float duration = 2.15f;
    if (elapsedSeconds < 0.f || elapsedSeconds >= duration || width_ <= 0 || height_ <= 0) return;
    const float fadeIn = std::min(1.f, elapsedSeconds / 0.20f);
    const float fadeOut = elapsedSeconds > 1.82f
        ? std::max(0.f, (duration - elapsedSeconds) / 0.33f) : 1.f;
    const float alpha = fadeIn * fadeOut;
    const float aspect = static_cast<float>(width_) / static_cast<float>(height_);
    const float dim[4] = {0.012f, 0.025f, 0.045f, 0.56f * alpha};
    const float cardShadow[4] = {0.0f, 0.0f, 0.0f, 0.30f * alpha};
    const float card[4] = {0.045f, 0.085f, 0.14f, 0.97f * alpha};
    const float edge[4] = {0.26f, 0.58f, 0.90f, 0.88f * alpha};
    const float text[4] = {0.94f, 0.97f, 1.0f, alpha};
    const float muted[4] = {0.53f, 0.69f, 0.82f, alpha};
    const float barBack[4] = {0.16f, 0.24f, 0.32f, alpha};
    const float barFill[4] = {0.22f, 0.64f, 0.98f, alpha};
    const float dotBase[4] = {0.25f, 0.68f, 0.98f, alpha};

    glDisable(GL_DEPTH_TEST);
    glEnable(GL_BLEND);
    glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
    glUseProgram(uiProgram_);
    glBindBuffer(GL_ARRAY_BUFFER, uiVbo_);
    glEnableVertexAttribArray(0);
    glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, 2 * sizeof(float), nullptr);
    drawRect(0.f, 0.f, 1.f, 1.f, dim);
    const float pulse = 1.f + 0.012f * std::sin(elapsedSeconds * 8.f);
    drawRect(0.f, 0.f, 0.48f * pulse, 0.205f * pulse, cardShadow);
    drawRect(0.f, 0.f, 0.465f * pulse, 0.190f * pulse, edge);
    drawRect(0.f, 0.f, 0.458f * pulse, 0.183f * pulse, card);
    drawRect(0.f, 0.105f, 0.30f, 0.0025f, edge);
    drawPixelText("ENTRANDO AL JUEGO", -0.365f, 0.135f, 0.0073f, 0.010f, text);

    // A twelve-dot spinner sweeps in C++ time; each dot trails in opacity.
    for (int i = 0; i < 12; ++i) {
        const float angle = elapsedSeconds * 5.5f - static_cast<float>(i) * 0.52359878f;
        const float fade = 1.f - static_cast<float>(i) / 15.f;
        const float dotColor[4] = {dotBase[0], dotBase[1], dotBase[2], alpha * fade};
        drawCircle(std::cos(angle) * 0.105f, -0.008f + std::sin(angle) * 0.105f,
                   0.010f, 0.010f * aspect, dotColor);
    }
    drawPixelText("PREPARANDO MUNDO", -0.285f, -0.105f, 0.0062f, 0.0082f, muted);
    const float progress = std::min(1.f, elapsedSeconds / 1.95f);
    drawRect(0.f, -0.145f, 0.355f, 0.010f * aspect, barBack);
    drawRect(-0.355f + 0.355f * progress, -0.145f,
             0.355f * progress, 0.010f * aspect, barFill);
    glDisableVertexAttribArray(0);
    glBindBuffer(GL_ARRAY_BUFFER, 0);
    glDisable(GL_BLEND);
    glEnable(GL_DEPTH_TEST);
}

void Renderer::shutdown() {
    boxMesh_.destroy();
    sphereMesh_.destroy();
    cylinderMesh_.destroy();
    if (uiVbo_) { glDeleteBuffers(1, &uiVbo_); uiVbo_ = 0; }
    if (uiProgram_) { glDeleteProgram(uiProgram_); uiProgram_ = 0; }
    if (faceTexture_) { glDeleteTextures(1, &faceTexture_); faceTexture_ = 0; }
    if (faceVbo_) { glDeleteBuffers(1, &faceVbo_); faceVbo_ = 0; }
    if (faceVao_) { glDeleteVertexArrays(1, &faceVao_); faceVao_ = 0; }
    if (faceProgram_) { glDeleteProgram(faceProgram_); faceProgram_ = 0; }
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

