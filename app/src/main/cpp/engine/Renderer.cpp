#include "Renderer.h"
#include "FaceTextureBridge.h"
#include "AvatarAccessoryBridge.h"
#include <android/log.h>
#include <cmath>
#include <algorithm>
#include <utility>
#include <cstring>
#include <iterator>
#include <cstdio>

#define LOG_TAG "FlingRenderer"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)
#define LOGW(...) __android_log_print(ANDROID_LOG_WARN, LOG_TAG, __VA_ARGS__)

namespace fling {

static const char* kVertexShader = R"( #version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec4 aColor;
uniform mat4 uModel;
uniform mat4 uView;
uniform mat4 uProj;
out mediump vec3 vNormal;
out mediump vec3 vWorldPos;
out mediump vec4 vColor;
void main() {
    vec4 world = uModel * vec4(aPos, 1.0);
    vWorldPos = world.xyz;
    vColor = aColor;
    mat3 modelRotation = mat3(uModel);
    vec3 modelScale = vec3(length(modelRotation[0]), length(modelRotation[1]), length(modelRotation[2]));
    vNormal = normalize(modelRotation * (aNormal / max(modelScale, vec3(0.0001))));
    gl_Position = uProj * uView * world;
}
)";

static const char* kFragmentShader = R"( #version 300 es
precision highp float;
in mediump vec3 vNormal;
in mediump vec3 vWorldPos;
in mediump vec4 vColor;
uniform vec3 uColor;
uniform float uUseVertexColor;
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
    vec3 sourceColor = mix(uColor, clamp(vColor.rgb, 0.0, 1.0), clamp(uUseVertexColor, 0.0, 1.0));
    vec3 n = normalize(vNormal);
    vec3 lightDir = normalize(vec3(-0.42, 0.88, 0.28));
    vec3 viewDir = normalize(uCameraPos - vWorldPos);
    vec3 halfDir = normalize(lightDir + viewDir);
    float nDotL = max(dot(n, lightDir), 0.0);
    float nDotV = max(dot(n, viewDir), 0.001);
    float nDotH = max(dot(n, halfDir), 0.0);
    float hDotV = max(dot(halfDir, viewDir), 0.0);

    // PBR-style plastic: tighter highlights, soft sky/ground bounce and warm sun.
    float roughness = 0.34;
    vec3 albedo = pow(clamp(sourceColor, 0.0, 1.0), vec3(2.2));
    vec3 f0 = vec3(0.045);
    vec3 fresnel = fresnelSchlick(hDotV, f0);
    float distribution = distributionGGX(nDotH, roughness);
    float geometry = geometrySchlickGGX(nDotV, roughness) * geometrySchlickGGX(nDotL, roughness);
    vec3 specular = (distribution * geometry * fresnel) / max(4.0 * nDotV * nDotL, 0.001);
    vec3 diffuse = (1.0 - fresnel) * albedo / PI;

    float skyHemisphere = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 skyIrradiance = vec3(0.34, 0.46, 0.64);
    vec3 groundIrradiance = vec3(0.13, 0.115, 0.095);
    vec3 hemisphereLight = mix(groundIrradiance, skyIrradiance, skyHemisphere);
    vec3 ambientFresnel = fresnelSchlick(nDotV, f0);
    vec3 ambientDiffuse = hemisphereLight * albedo * (1.0 - ambientFresnel) * 0.92;
    vec3 ambientSpecular = skyIrradiance * ambientFresnel * 0.20;
    float softContact = mix(0.88, 1.0, skyHemisphere);

    vec3 sunRadiance = vec3(3.4, 3.15, 2.78);
    vec3 directLight = (diffuse + specular) * sunRadiance * nDotL;
    vec3 linearColor = (ambientDiffuse + ambientSpecular) * softContact + directLight;

    // ACES-like filmic mapping preserves detail in bright yellow/blue avatar parts.
    vec3 mapped = (linearColor * (2.51 * linearColor + 0.03)) /
                  (linearColor * (2.43 * linearColor + 0.59) + 0.14);
    mapped = pow(clamp(mapped, 0.0, 1.0), vec3(1.0 / 2.2));
    float cameraDistance = distance(uCameraPos, vWorldPos);
    float fog = 1.0 - exp(-pow(cameraDistance * 0.012, 2.0));
    vec3 sky = vec3(0.48, 0.70, 0.91);
    fragColor = vec4(mix(mapped, sky, clamp(fog, 0.0, 0.88)), 1.0);
}
)";

static const char* kPerformanceFragmentShader = R"( #version 300 es
precision mediump float;
in mediump vec3 vNormal;
in mediump vec3 vWorldPos;
in mediump vec4 vColor;
uniform vec3 uColor;
uniform float uUseVertexColor;
uniform vec3 uCameraPos;
out vec4 fragColor;
void main() {
    vec3 sourceColor = mix(uColor, clamp(vColor.rgb, 0.0, 1.0), clamp(uUseVertexColor, 0.0, 1.0));
    vec3 normal = normalize(vNormal);
    vec3 sun = normalize(vec3(-0.42, 0.88, 0.28));
    float diffuse = max(dot(normal, sun), 0.0);
    vec3 color = sourceColor * (0.48 + diffuse * 0.72);
    float distanceToCamera = distance(uCameraPos, vWorldPos);
    float fog = smoothstep(24.0, 72.0, distanceToCamera) * 0.28;
    vec3 sky = vec3(0.48, 0.70, 0.91);
    fragColor = vec4(mix(color, sky, fog), 1.0);
}
)";

static const char* kDefaultAvatarVertexShader = R"( #version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec4 aColor;
uniform mat4 uModel;
uniform mat4 uView;
uniform mat4 uProj;
out mediump vec3 vNormal;
out mediump vec3 vWorldPos;
out mediump vec4 vColor;
void main() {
    vec4 world = uModel * vec4(aPos, 1.0);
    vWorldPos = world.xyz;
    mat3 rotation = mat3(uModel);
    vec3 modelScale = vec3(length(rotation[0]), length(rotation[1]), length(rotation[2]));
    vNormal = normalize(rotation * (aNormal / max(modelScale, vec3(0.0001))));
    vColor = aColor;
    gl_Position = uProj * uView * world;
}
)";

static const char* kDefaultAvatarFragmentShader = R"( #version 300 es
precision highp float;
in mediump vec3 vNormal;
in mediump vec3 vWorldPos;
in mediump vec4 vColor;
uniform vec3 uCameraPos;
out vec4 fragColor;
void main() {
    vec3 n = normalize(vNormal);
    vec3 sun = normalize(vec3(-0.42, 0.88, 0.28));
    float ndotl = max(dot(n, sun), 0.0);
    vec3 albedo = pow(clamp(vColor.rgb, 0.0, 1.0), vec3(2.2));
    vec3 lit = albedo * (0.46 + ndotl * 0.82);
    vec3 mapped = lit / (lit + vec3(0.62));
    mapped = pow(clamp(mapped, 0.0, 1.0), vec3(1.0 / 2.2));
    float distanceToCamera = distance(uCameraPos, vWorldPos);
    float fog = 1.0 - exp(-pow(distanceToCamera * 0.012, 2.0));
    vec3 sky = vec3(0.48, 0.70, 0.91);
    fragColor = vec4(mix(mapped, sky, clamp(fog, 0.0, 0.88)), 1.0);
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

bool Renderer::init(ANativeWindow* window, int graphicsQuality) {
    graphicsQuality_ = std::max(0, std::min(2, graphicsQuality));
    lastError_.clear();
    shutdown();
    if (!window) {
        lastError_ = "Android no proporcionó una ventana para el juego.";
        LOGE("%s", lastError_.c_str());
        return false;
    }

    auto fail = [this](const std::string& message) {
        lastError_ = message;
        LOGE("Renderer initialization failed: %s", lastError_.c_str());
        shutdown();
        return false;
    };

    display_ = eglGetDisplay(EGL_DEFAULT_DISPLAY);
    if (display_ == EGL_NO_DISPLAY) {
        return fail("El dispositivo no pudo abrir una pantalla EGL.");
    }
    if (!eglInitialize(display_, nullptr, nullptr)) {
        const EGLint error = eglGetError();
        char message[96];
        std::snprintf(message, sizeof(message), "No se pudo inicializar EGL (0x%04x).", error);
        return fail(message);
    }

    // Some mobile GPU drivers expose GLES 3 with a 16-bit depth buffer only.
    // Try the preferred 24-bit config first, then a lighter 16-bit fallback.
    const EGLint depthSizes[] = {24, 16};
    EGLConfig config = nullptr;
    EGLint numConfigs = 0;
    for (EGLint depthBits : depthSizes) {
        const EGLint configAttribs[] = {
            EGL_SURFACE_TYPE, EGL_WINDOW_BIT,
            EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT,
            EGL_RED_SIZE, 8,
            EGL_GREEN_SIZE, 8,
            EGL_BLUE_SIZE, 8,
            EGL_ALPHA_SIZE, 8,
            EGL_DEPTH_SIZE, depthBits,
            EGL_NONE
        };
        numConfigs = 0;
        if (eglChooseConfig(display_, configAttribs, &config, 1, &numConfigs) && numConfigs > 0) {
            break;
        }
        config = nullptr;
    }
    if (!config) {
        return fail("El controlador gráfico no ofrece una configuración OpenGL ES 3 compatible.");
    }

    EGLint format = 0;
    if (!eglGetConfigAttrib(display_, config, EGL_NATIVE_VISUAL_ID, &format)) {
        return fail("No se pudo consultar el formato de imagen de EGL.");
    }
    if (ANativeWindow_setBuffersGeometry(window, 0, 0, format) != 0) {
        LOGE("ANativeWindow_setBuffersGeometry could not set the EGL visual format");
    }

    surface_ = eglCreateWindowSurface(display_, config, window, nullptr);
    if (surface_ == EGL_NO_SURFACE) {
        const EGLint error = eglGetError();
        char message[96];
        std::snprintf(message, sizeof(message), "No se pudo crear la superficie del juego (0x%04x).", error);
        return fail(message);
    }

    const EGLint contextAttribs[] = { EGL_CONTEXT_CLIENT_VERSION, 3, EGL_NONE };
    context_ = eglCreateContext(display_, config, EGL_NO_CONTEXT, contextAttribs);
    if (context_ == EGL_NO_CONTEXT) {
        const EGLint error = eglGetError();
        char message[96];
        std::snprintf(message, sizeof(message), "No se pudo crear el contexto OpenGL ES 3 (0x%04x).", error);
        return fail(message);
    }
    if (!eglMakeCurrent(display_, surface_, surface_, context_)) {
        const EGLint error = eglGetError();
        char message[96];
        std::snprintf(message, sizeof(message), "No se pudo activar OpenGL ES (0x%04x).", error);
        return fail(message);
    }

    eglSwapInterval(display_, 1); // ask the driver to synchronize with display refresh
    eglQuerySurface(display_, surface_, EGL_WIDTH, &width_);
    eglQuerySurface(display_, surface_, EGL_HEIGHT, &height_);
    if (width_ <= 0 || height_ <= 0) {
        return fail("La superficie del juego tiene un tamaño no válido.");
    }

    const char* glVersion = reinterpret_cast<const char*>(glGetString(GL_VERSION));
    if (!glVersion) return fail("El controlador no inició OpenGL ES correctamente.");
    LOGI("OpenGL renderer: %s", glVersion);

    std::string err;
    const char* fragmentSource = graphicsQuality_ == 0
            ? kPerformanceFragmentShader : kFragmentShader;
    if (!shader_.compile(kVertexShader, fragmentSource, err)) {
        return fail("No se pudo compilar el shader 3D: " + err);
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
    glViewport(0, 0, width_, height_);
    LOGI("Renderer initialized: %dx%d (classic R6, graphics quality %d)",
         width_, height_, graphicsQuality_);
    return true;
}

void Renderer::resize(ANativeWindow* window) {
    if (display_ == EGL_NO_DISPLAY || surface_ == EGL_NO_SURFACE || !window) return;
    EGLint newWidth = 0;
    EGLint newHeight = 0;
    if (!eglQuerySurface(display_, surface_, EGL_WIDTH, &newWidth) ||
        !eglQuerySurface(display_, surface_, EGL_HEIGHT, &newHeight) ||
        newWidth <= 0 || newHeight <= 0) {
        LOGW("Ignoring invalid EGL surface resize");
        return;
    }
    width_ = newWidth;
    height_ = newHeight;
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

void Renderer::drawBaconHair(const Mat4& root, const Vec3& headCenter) {
    const Vec3 dark{0.20f, 0.105f, 0.055f};
    const Vec3 mid{0.34f, 0.19f, 0.095f};
    drawSphere(root, {0.f, headCenter.y + 0.205f, -0.015f}, {0.49f, 0.245f, 0.49f}, dark);
    drawSphere(root, {-0.13f, headCenter.y + 0.255f, 0.125f}, {0.27f, 0.22f, 0.34f}, mid);
    drawSphere(root, {0.055f, headCenter.y + 0.275f, 0.155f}, {0.25f, 0.23f, 0.34f}, dark);
    drawSphere(root, {0.205f, headCenter.y + 0.205f, 0.105f}, {0.22f, 0.20f, 0.31f}, mid);
    drawSphere(root, {-0.205f, headCenter.y + 0.125f, 0.075f}, {0.20f, 0.21f, 0.27f}, dark);
    drawBox(root, {-0.015f, headCenter.y + 0.105f, 0.225f}, {0.31f, 0.13f, 0.18f}, mid);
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

void Renderer::uploadDefaultAvatarMesh() {
    if (defaultAvatarVao_ || defaultAvatarUploadAttempted_) return;
    std::vector<float> vertices;
    std::vector<uint32_t> indices;
    if (!copyDefaultAvatarMesh(vertices, indices)) return;

    defaultAvatarUploadAttempted_ = true;
    constexpr size_t FLOATS_PER_VERTEX = 10;
    if (vertices.size() < FLOATS_PER_VERTEX * 3 ||
        vertices.size() % FLOATS_PER_VERTEX != 0 ||
        indices.size() < 3 || indices.size() % 3 != 0 ||
        vertices.size() / FLOATS_PER_VERTEX > 20000 ||
        indices.size() > 90000) {
        LOGW("Static Robad avatar mesh rejected: invalid or oversized data");
        return;
    }
    const size_t vertexCount = vertices.size() / FLOATS_PER_VERTEX;
    for (uint32_t index : indices) {
        if (index >= vertexCount) {
            LOGW("Static Robad avatar mesh rejected: out-of-range index");
            return;
        }
    }

    glGenVertexArrays(1, &defaultAvatarVao_);
    glGenBuffers(1, &defaultAvatarVbo_);
    glGenBuffers(1, &defaultAvatarEbo_);
    glBindVertexArray(defaultAvatarVao_);
    glBindBuffer(GL_ARRAY_BUFFER, defaultAvatarVbo_);
    glBufferData(GL_ARRAY_BUFFER,
                 static_cast<GLsizeiptr>(vertices.size() * sizeof(float)),
                 vertices.data(), GL_STATIC_DRAW);
    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, defaultAvatarEbo_);
    glBufferData(GL_ELEMENT_ARRAY_BUFFER,
                 static_cast<GLsizeiptr>(indices.size() * sizeof(uint32_t)),
                 indices.data(), GL_STATIC_DRAW);
    constexpr GLsizei stride = static_cast<GLsizei>(FLOATS_PER_VERTEX * sizeof(float));
    glEnableVertexAttribArray(0);
    glVertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, stride, nullptr);
    glEnableVertexAttribArray(1);
    glVertexAttribPointer(1, 3, GL_FLOAT, GL_FALSE, stride,
                          reinterpret_cast<void*>(3 * sizeof(float)));
    glEnableVertexAttribArray(2);
    glVertexAttribPointer(2, 4, GL_FLOAT, GL_FALSE, stride,
                          reinterpret_cast<void*>(6 * sizeof(float)));
    glBindVertexArray(0);
    defaultAvatarIndexCount_ = static_cast<GLsizei>(indices.size());
    LOGI("Static Robad avatar ready: %zu vertices, %d triangles",
         vertexCount, defaultAvatarIndexCount_ / 3);
}

void Renderer::drawDefaultAvatar(const Mat4& root) {
    if (!defaultAvatarVao_ || defaultAvatarIndexCount_ <= 0) return;
    // Use the renderer's already-validated main shader. This removes the
    // separate avatar-shader failure path that could leave the entire player invisible.
    shader_.use();
    glUniformMatrix4fv(shader_.uniformLocation("uModel"), 1, GL_FALSE, root.m);
    glUniformMatrix4fv(shader_.uniformLocation("uView"), 1, GL_FALSE, currentView_.m);
    glUniformMatrix4fv(shader_.uniformLocation("uProj"), 1, GL_FALSE, currentProjection_.m);
    glUniform3f(shader_.uniformLocation("uCameraPos"),
                currentCameraPosition_.x, currentCameraPosition_.y, currentCameraPosition_.z);
    glUniform3f(shader_.uniformLocation("uColor"), 1.f, 1.f, 1.f);
    glUniform1f(shader_.uniformLocation("uUseVertexColor"), 1.f);
    glBindVertexArray(defaultAvatarVao_);
    const GLboolean wasCullingEnabled = glIsEnabled(GL_CULL_FACE);
    glDisable(GL_CULL_FACE);
    glDrawElements(GL_TRIANGLES, defaultAvatarIndexCount_, GL_UNSIGNED_INT, nullptr);
    glUniform1f(shader_.uniformLocation("uUseVertexColor"), 0.f);
    glBindVertexArray(0);
    if (wasCullingEnabled) glEnable(GL_CULL_FACE);
    shader_.use();
}

void Renderer::drawDefaultAvatarTool(const Mat4& root, const Character& character) {
    if (character.equippedTool == CharacterTool::None) return;
    Mat4 handRoot = Mat4::multiply(root, Mat4::translation({0.39f, 0.28f, 0.05f}));
    if (character.equippedTool == CharacterTool::Knife) {
        drawBox(handRoot, {0.f, -0.02f, -0.075f}, {0.075f, 0.10f, 0.19f},
                {0.16f, 0.18f, 0.22f});
        drawBox(handRoot, {0.f, -0.01f, 0.145f}, {0.095f, 0.045f, 0.27f},
                {0.78f, 0.86f, 0.94f});
        drawBox(handRoot, {0.f, 0.f, 0.29f}, {0.035f, 0.027f, 0.075f},
                {0.96f, 0.98f, 1.0f});
    } else if (character.equippedTool == CharacterTool::SheriffBlaster) {
        drawBox(handRoot, {0.f, 0.f, 0.01f}, {0.18f, 0.13f, 0.28f},
                {0.15f, 0.20f, 0.29f});
        drawBox(handRoot, {0.f, -0.13f, -0.01f}, {0.095f, 0.20f, 0.105f},
                {0.10f, 0.13f, 0.19f});
        drawBox(handRoot, {0.f, 0.012f, 0.19f}, {0.075f, 0.075f, 0.22f},
                {0.45f, 0.55f, 0.66f});
    }
}

void Renderer::uploadAvatarAccessoryMesh() {
    std::vector<float> vertices;
    std::vector<uint32_t> indices;
    std::array<float, 8> placement{};
    if (!consumeAvatarAccessoryMesh(vertices, indices, placement)) return;

    if (avatarAccessoryEbo_) glDeleteBuffers(1, &avatarAccessoryEbo_);
    if (avatarAccessoryVbo_) glDeleteBuffers(1, &avatarAccessoryVbo_);
    if (avatarAccessoryVao_) glDeleteVertexArrays(1, &avatarAccessoryVao_);
    avatarAccessoryEbo_ = avatarAccessoryVbo_ = avatarAccessoryVao_ = 0;
    avatarAccessoryIndexCount_ = 0;
    avatarAccessoryPlacement_ = placement;

    if (vertices.size() < 18 || vertices.size() % 6 != 0 ||
        indices.size() < 3 || indices.size() % 3 != 0 ||
        vertices.size() / 6 > 120000 || indices.size() > 360000) {
        avatarAccessoryPlacement_ = {};
        return;
    }

    const size_t vertexCount = vertices.size() / 6;
    for (uint32_t index : indices) {
        if (index >= vertexCount) {
            avatarAccessoryPlacement_ = {};
            return;
        }
    }

    glGenVertexArrays(1, &avatarAccessoryVao_);
    glGenBuffers(1, &avatarAccessoryVbo_);
    glGenBuffers(1, &avatarAccessoryEbo_);
    glBindVertexArray(avatarAccessoryVao_);
    glBindBuffer(GL_ARRAY_BUFFER, avatarAccessoryVbo_);
    glBufferData(GL_ARRAY_BUFFER, static_cast<GLsizeiptr>(vertices.size() * sizeof(float)),
                 vertices.data(), GL_STATIC_DRAW);
    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, avatarAccessoryEbo_);
    glBufferData(GL_ELEMENT_ARRAY_BUFFER, static_cast<GLsizeiptr>(indices.size() * sizeof(uint32_t)),
                 indices.data(), GL_STATIC_DRAW);
    glEnableVertexAttribArray(0);
    glVertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, 6 * sizeof(float), nullptr);
    glEnableVertexAttribArray(1);
    glVertexAttribPointer(1, 3, GL_FLOAT, GL_FALSE, 6 * sizeof(float),
                          reinterpret_cast<void*>(3 * sizeof(float)));
    glBindVertexArray(0);
    avatarAccessoryIndexCount_ = static_cast<GLsizei>(indices.size());
}

void Renderer::drawAvatarAccessory(const Mat4& root, const Vec3& headCenter) {
    if (!avatarAccessoryVao_ || avatarAccessoryIndexCount_ <= 0) return;
    const int attachment = static_cast<int>(avatarAccessoryPlacement_[0]);
    Vec3 anchor{0.f, headCenter.y + 0.30f, 0.f};
    switch (attachment) {
        case 1: anchor = {0.f, 0.10f, -0.20f}; break; // back
        case 2: anchor = {0.f, 0.10f, 0.20f}; break;  // torso
        case 3: anchor = {0.f, -0.30f, 0.f}; break;   // waist
        case 4: anchor = {-0.50f, -0.18f, 0.f}; break; // left hand
        case 5: anchor = {0.50f, -0.18f, 0.f}; break;  // right hand
        default: break; // head
    }
    anchor.x += avatarAccessoryPlacement_[2];
    anchor.y += avatarAccessoryPlacement_[3];
    anchor.z += avatarAccessoryPlacement_[4];

    constexpr float degreesToRadians = 0.01745329251994329577f;
    Mat4 model = Mat4::multiply(root, Mat4::translation(anchor));
    model = Mat4::multiply(model, Mat4::rotation({1.f, 0.f, 0.f}, avatarAccessoryPlacement_[5] * degreesToRadians));
    model = Mat4::multiply(model, Mat4::rotation({0.f, 1.f, 0.f}, avatarAccessoryPlacement_[6] * degreesToRadians));
    model = Mat4::multiply(model, Mat4::rotation({0.f, 0.f, 1.f}, avatarAccessoryPlacement_[7] * degreesToRadians));
    const float scale = std::max(0.1f, std::min(2.5f, avatarAccessoryPlacement_[1]));
    model = Mat4::multiply(model, scaleMatrix({scale, scale, scale}));
    shader_.setMat4("uModel", model.m);
    shader_.setVec3("uColor", 0.22f, 0.13f, 0.075f);
    glBindVertexArray(avatarAccessoryVao_);
    glDrawElements(GL_TRIANGLES, avatarAccessoryIndexCount_, GL_UNSIGNED_INT, nullptr);
    glBindVertexArray(0);
}

void Renderer::drawFaceDecal(const Mat4& root, const Vec3& headCenter,
                             float surfaceZ, const Vec3& decalScale) {
    if (!faceTexture_ || faceProgram_ == 0 || faceVao_ == 0) return;
    Mat4 model = Mat4::multiply(root,
            Mat4::translation({headCenter.x, headCenter.y, surfaceZ}));
    model = Mat4::multiply(model, scaleMatrix(decalScale));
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
                        float swingRadians, const Vec3& color, float twistRadians) {
    Mat4 model = Mat4::multiply(root, Mat4::translation(pivot));
    // A second joint axis lets eliminated R6 limbs swing independently instead
    // of remaining welded in a stiff T-pose while the torso tumbles.
    model = Mat4::multiply(model, Mat4::rotation({1.f, 0.f, 0.f}, swingRadians));
    model = Mat4::multiply(model, Mat4::rotation({0.f, 0.f, 1.f}, twistRadians));
    model = Mat4::multiply(model, Mat4::translation({0.f, -size.y * 0.5f, 0.f}));
    model = Mat4::multiply(model, scaleMatrix(size));
    shader_.setMat4("uModel", model.m);
    shader_.setVec3("uColor", color.x, color.y, color.z);
    boxMesh_.draw();
}

void Renderer::drawSheriffBeam(const Vec3& from, const Vec3& to, float intensity) {
    const Vec3 delta = to - from;
    const float length = delta.length();
    if (length < 0.08f || intensity <= 0.f) return;
    const float horizontal = std::sqrt(delta.x * delta.x + delta.z * delta.z);
    const float yaw = std::atan2(delta.x, delta.z);
    const float pitch = -std::atan2(delta.y, std::max(0.001f, horizontal));
    const Vec3 midpoint = (from + to) * 0.5f;
    Mat4 root = Mat4::translation(midpoint);
    root = Mat4::multiply(root, Mat4::rotation({0.f, 1.f, 0.f}, yaw));
    root = Mat4::multiply(root, Mat4::rotation({1.f, 0.f, 0.f}, pitch));
    const float thickness = 0.035f + 0.018f * std::min(1.f, intensity);
    drawBox(root, {0.f, 0.f, 0.f}, {thickness, thickness, length},
            {1.f, 0.83f, 0.30f});
}

void Renderer::drawAvatar(const Character& character, bool localPlayer) {
    if (defaultAvatarVao_ && defaultAvatarIndexCount_ > 0) {
        const Mat4 staticRoot = character.rigidWorldMatrix();
        drawDefaultAvatar(staticRoot);
        // The default mesh is geometry-only; keep its classic face as the
        // generated transparent 2D image mapped flat onto the front of the head.
        drawFaceDecal(staticRoot, {0.f, 0.91f, 0.f}, 0.337f,
                      {0.32f, 0.30f, 1.f});
        drawDefaultAvatarTool(staticRoot, character);
        if (localPlayer) drawAvatarAccessory(staticRoot, {0.f, 0.91f, 0.f});
        return;
    }
    // Bacon R6 is the only permitted default avatar. Never draw the legacy
    // procedural classic avatar while its GLB is loading or if loading fails.
    if (!defaultAvatarVao_ || defaultAvatarIndexCount_ <= 0) return;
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

    // Arms counter-swing at a shorter range while the legs drive the stride.
    const float armSwing = swing * 0.68f;
    float armSwingLeft = -armSwing + limbWobble;
    float armSwingRight = armSwing - limbWobble * 0.72f;
    float armTwistLeft = 0.f;
    float armTwistRight = 0.f;
    float legTwistLeft = 0.f;
    float legTwistRight = 0.f;
    const bool ragdoll = character.anim.state() == AnimState::Ragdoll;
    const float ragdollTime = character.anim.stateTime();
    const float toolAttack = character.toolAttackBlend();
    if (!flinging && character.equippedTool == CharacterTool::Knife) {
        armSwingRight -= 1.08f * toolAttack;
    } else if (!flinging && character.equippedTool == CharacterTool::SheriffBlaster) {
        armSwingRight -= 0.38f * toolAttack;
    }
    float legSwingLeft = swing - limbWobble * 0.48f;
    float legSwingRight = -swing + limbWobble * 0.84f;
    if (character.anim.state() == AnimState::GettingUp) {
        armSwingLeft = -0.48f;
        armSwingRight = 0.36f;
    } else if (character.body.velocity.y > 1.0f && !flinging) {
        // Jump: both arms reach forward while the legs tuck slightly.
        armSwingLeft = -0.58f;
        armSwingRight = -0.58f;
        legSwingLeft = 0.20f;
        legSwingRight = -0.20f;
    } else if (character.body.velocity.y < -1.0f && !flinging) {
        // Falling: reach forward with both arms and bend the knees.
        armSwingLeft = -0.68f;
        armSwingRight = -0.68f;
        legSwingLeft = -0.24f;
        legSwingRight = 0.24f;
    } else if (ragdoll) {
        // Damped, asymmetric joint motion reacts to angular momentum. The
        // limbs settle into a loose pose instead of freezing straight out.
        const float decay = std::exp(-0.82f * ragdollTime);
        const Vec3 spin = character.body.angularVelocity;
        armSwingLeft = std::max(-1.55f, std::min(1.55f,
                0.26f + (std::sin(ragdollTime * 8.8f + spin.z * 0.18f) * 0.82f
                        + spin.x * 0.055f) * decay));
        armSwingRight = std::max(-1.55f, std::min(1.55f,
                -0.34f + (std::sin(ragdollTime * 7.6f + 1.2f - spin.x * 0.16f) * 0.90f
                         - spin.z * 0.05f) * decay));
        legSwingLeft = std::max(-1.1f, std::min(1.1f,
                -0.16f + (std::sin(ragdollTime * 6.2f + 0.7f) * 0.54f
                         + spin.x * 0.035f) * decay));
        legSwingRight = std::max(-1.1f, std::min(1.1f,
                0.18f + (std::sin(ragdollTime * 6.8f + 2.0f) * 0.58f
                         - spin.z * 0.035f) * decay));
        armTwistLeft = (0.48f + std::sin(ragdollTime * 5.3f) * 0.42f) * decay;
        armTwistRight = (-0.52f + std::sin(ragdollTime * 5.8f + 1.6f) * 0.38f) * decay;
        legTwistLeft = (0.20f + std::sin(ragdollTime * 4.1f + 0.4f) * 0.20f) * decay;
        legTwistRight = (-0.18f + std::sin(ragdollTime * 4.7f + 1.8f) * 0.22f) * decay;
    }

    drawLimb(root, {-0.43f, 0.34f, 0.f}, {0.24f, 0.68f, 0.29f},
             armSwingLeft, character.armColor, armTwistLeft);
    drawLimb(root, { 0.43f, 0.34f, 0.f}, {0.24f, 0.68f, 0.29f},
             armSwingRight, character.armColor, armTwistRight);

    if (!flinging && character.equippedTool != CharacterTool::None) {
        Mat4 handRoot = Mat4::multiply(root, Mat4::translation({0.43f, 0.34f, 0.f}));
        handRoot = Mat4::multiply(handRoot, Mat4::rotation({1.f, 0.f, 0.f}, armSwingRight));
        handRoot = Mat4::multiply(handRoot, Mat4::translation({0.f, -0.62f, 0.14f}));
        if (character.equippedTool == CharacterTool::Knife) {
            Mat4 bladeRoot = Mat4::multiply(handRoot,
                    Mat4::rotation({1.f, 0.f, 0.f}, -0.72f * toolAttack));
            drawBox(bladeRoot, {0.f, 0.f, -0.075f}, {0.075f, 0.10f, 0.19f},
                    {0.16f, 0.18f, 0.22f});
            drawBox(bladeRoot, {0.f, 0.f, 0.145f}, {0.095f, 0.045f, 0.27f},
                    {0.78f, 0.86f, 0.94f});
            drawBox(bladeRoot, {0.f, 0.f, 0.29f}, {0.035f, 0.027f, 0.075f},
                    {0.96f, 0.98f, 1.0f});
        } else if (character.equippedTool == CharacterTool::SheriffBlaster) {
            drawBox(handRoot, {0.f, 0.f, 0.01f}, {0.18f, 0.13f, 0.28f},
                    {0.15f, 0.20f, 0.29f});
            drawBox(handRoot, {0.f, -0.13f, -0.01f}, {0.095f, 0.20f, 0.105f},
                    {0.10f, 0.13f, 0.19f});
            drawBox(handRoot, {0.f, 0.012f, 0.19f}, {0.075f, 0.075f, 0.22f},
                    {0.45f, 0.55f, 0.66f});
            if (toolAttack > 0.82f) {
                drawSphere(handRoot, {0.f, 0.01f, 0.34f}, {0.13f, 0.13f, 0.13f},
                        {1.0f, 0.78f, 0.28f});
            }
        }
    }

    drawLimb(root, {-0.16f, -0.21f, 0.f}, {0.28f, 0.70f, 0.31f},
             legSwingLeft, character.legColor, legTwistLeft);
    drawLimb(root, { 0.16f, -0.21f, 0.f}, {0.28f, 0.70f, 0.31f},
             legSwingRight, character.legColor, legTwistRight);

    // Classic noob head: a true cylinder with a flat 2D face decal layout.
    const Vec3 headCenter{0.f, 0.72f + headBob, 0.f};
    const Vec3 headColor = (flinging && localPlayer)
        ? Vec3{1.0f, 0.88f, 0.28f} : character.headColor;
    constexpr float headRadius = 0.26f;
    drawCylinder(root, headCenter, {headRadius * 2.f, 0.44f, headRadius * 2.f}, headColor);

    // The exact generated 2D transparent PNG is mapped as a flat face decal.
    drawFaceDecal(root, headCenter);
    drawBaconHair(root, headCenter);
    if (localPlayer) drawAvatarAccessory(root, headCenter);
    // Eyes and smile are intentionally image-only: no 3D eye or mouth primitives.

}

void Renderer::renderFrame(const PhysicsWorld& world, const Character& character,
                           const std::vector<Character>& remotePlayers, const Camera& camera,
                           float stickX, float stickZ,
                           const Vec3* sheriffShotFrom, const Vec3* sheriffShotTo,
                           float sheriffShotTimer, bool shiftLockEnabled) {
    if (display_ == EGL_NO_DISPLAY || surface_ == EGL_NO_SURFACE) return;
    glViewport(0, 0, width_, height_);
    glClearColor(0.48f, 0.72f, 0.94f, 1.0f);
    glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);

    shader_.use();
    glUniform1f(shader_.uniformLocation("uUseVertexColor"), 0.f);
    Camera cam = camera;
    cam.aspect = height_ > 0 ? static_cast<float>(width_) / static_cast<float>(height_) : 1.f;
    const Mat4 view = cam.viewMatrix(character.body.position);
    const Mat4 proj = cam.projMatrix();
    currentView_ = view;
    currentProjection_ = proj;
    uploadDefaultAvatarMesh();
    uploadNoobFaceTexture();
    uploadAvatarAccessoryMesh();
    shader_.setMat4("uView", view.m);
    shader_.setMat4("uProj", proj.m);
    const Vec3 cameraPosition = cam.position(character.body.position);
    currentCameraPosition_ = cameraPosition;
    shader_.setVec3("uCameraPos", cameraPosition.x, cameraPosition.y, cameraPosition.z);

    for (const auto& block : world.blocks()) {
        Mat4 model = Mat4::multiply(Mat4::translation(block.center), scaleMatrix(block.halfExtents * 2.f));
        shader_.setMat4("uModel", model.m);
        if (block.crazyCollision) {
            shader_.setVec3("uColor", 1.0f, 0.30f, 0.08f);
        } else {
            shader_.setVec3("uColor", block.color.x, block.color.y, block.color.z);
        }
        switch (block.shape) {
            case PrimitiveShape::Sphere:
                sphereMesh_.draw();
                break;
            case PrimitiveShape::Cylinder:
                cylinderMesh_.draw();
                break;
            case PrimitiveShape::Box:
            default:
                boxMesh_.draw();
                break;
        }
    }

    for (const Character& remote : remotePlayers) drawAvatar(remote, false);
    drawAvatar(character, true);
    if (sheriffShotFrom && sheriffShotTo && sheriffShotTimer > 0.f) {
        drawSheriffBeam(*sheriffShotFrom, *sheriffShotTo,
                        std::min(1.f, sheriffShotTimer / 0.18f));
    }

    drawTouchControls(stickX, stickZ, shiftLockEnabled);
    if (!eglSwapBuffers(display_, surface_)) {
        const EGLint error = eglGetError();
        LOGE("eglSwapBuffers failed: 0x%04x", error);
    }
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

void Renderer::drawTouchControls(float stickX, float stickZ, bool shiftLockEnabled) {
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

    // Shift Lock toggle below reset. The lock fills blue when camera-facing mode is on.
    const float shiftBase[4] = {0.035f, 0.075f, 0.12f, 0.82f};
    const float shiftOn[4] = {0.10f, 0.54f, 0.88f, 0.96f};
    const float shiftOff[4] = {0.72f, 0.82f, 0.90f, 0.94f};
    const float shiftMark[4] = {0.96f, 0.98f, 1.f, 1.f};
    const float shiftDark[4] = {0.04f, 0.10f, 0.16f, 1.f};
    const float* activeLockColor = shiftLockEnabled ? shiftOn : shiftOff;
    drawCircle(0.84f, 0.36f, 0.075f, 0.075f * aspect, shiftBase);
    drawCircle(0.84f, 0.385f, 0.025f, 0.025f * aspect, activeLockColor);
    drawCircle(0.84f, 0.385f, 0.014f, 0.014f * aspect, shiftBase);
    drawRect(0.84f, 0.335f, 0.030f, 0.022f * aspect, shiftMark);
    drawCircle(0.84f, 0.335f, 0.008f, 0.008f * aspect, shiftDark);

    glDisableVertexAttribArray(0);
    glBindBuffer(GL_ARRAY_BUFFER, 0);
    glDisable(GL_BLEND);
    glEnable(GL_DEPTH_TEST);
}


void Renderer::shutdown() {
    bool glContextCurrent = false;
    if (display_ != EGL_NO_DISPLAY && context_ != EGL_NO_CONTEXT) {
        glContextCurrent = (eglGetCurrentContext() == context_);
        if (!glContextCurrent && surface_ != EGL_NO_SURFACE) {
            glContextCurrent = eglMakeCurrent(display_, surface_, surface_, context_) == EGL_TRUE;
        }
    }

    if (glContextCurrent) {
        boxMesh_.destroy();
        sphereMesh_.destroy();
        cylinderMesh_.destroy();
        shader_.destroy();
        if (defaultAvatarEbo_) glDeleteBuffers(1, &defaultAvatarEbo_);
        if (defaultAvatarVbo_) glDeleteBuffers(1, &defaultAvatarVbo_);
        if (defaultAvatarVao_) glDeleteVertexArrays(1, &defaultAvatarVao_);
        if (uiVbo_) glDeleteBuffers(1, &uiVbo_);
        if (uiProgram_) glDeleteProgram(uiProgram_);
        if (faceTexture_) glDeleteTextures(1, &faceTexture_);
        if (avatarAccessoryEbo_) glDeleteBuffers(1, &avatarAccessoryEbo_);
        if (avatarAccessoryVbo_) glDeleteBuffers(1, &avatarAccessoryVbo_);
        if (avatarAccessoryVao_) glDeleteVertexArrays(1, &avatarAccessoryVao_);
        if (faceVbo_) glDeleteBuffers(1, &faceVbo_);
        if (faceVao_) glDeleteVertexArrays(1, &faceVao_);
        if (faceProgram_) glDeleteProgram(faceProgram_);
        eglMakeCurrent(display_, EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT);
    } else {
        // Destroying the EGL context releases its GL resources. Clear stale C++
        // handles without issuing GL calls against a lost/non-current context.
        shader_.abandon();

    }

    defaultAvatarVao_ = defaultAvatarVbo_ = defaultAvatarEbo_ = 0;
    defaultAvatarIndexCount_ = 0;
    defaultAvatarUploadAttempted_ = false;
    uiVbo_ = faceVbo_ = faceVao_ = 0;
    avatarAccessoryVao_ = avatarAccessoryVbo_ = avatarAccessoryEbo_ = 0;
    avatarAccessoryIndexCount_ = 0;
    avatarAccessoryPlacement_ = {};
    uiProgram_ = faceProgram_ = faceTexture_ = 0;
    uiColorLoc_ = faceModelLoc_ = faceViewLoc_ = faceProjLoc_ = faceSamplerLoc_ = -1;
    faceTexturePixels_.clear();
    faceTextureWidth_ = faceTextureHeight_ = 0;

    if (display_ != EGL_NO_DISPLAY) {
        if (surface_ != EGL_NO_SURFACE) eglDestroySurface(display_, surface_);
        if (context_ != EGL_NO_CONTEXT) eglDestroyContext(display_, context_);
        eglTerminate(display_);
    }
    display_ = EGL_NO_DISPLAY;
    surface_ = EGL_NO_SURFACE;
    context_ = EGL_NO_CONTEXT;
    width_ = height_ = 0;
}

} // namespace fling

