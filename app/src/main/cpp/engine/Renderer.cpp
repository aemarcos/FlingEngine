#include "Renderer.h"
#include "FaceTextureBridge.h"
#include "AvatarAccessoryBridge.h"
#include "../character/Roblox2014Animations.h"
#include <android/log.h>
#include <cmath>
#include <algorithm>
#include <utility>
#include <cstring>
#include <iterator>
#include <cstdio>
#include <cctype>

#define LOG_TAG "FlingRenderer"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)
#define LOGW(...) __android_log_print(ANDROID_LOG_WARN, LOG_TAG, __VA_ARGS__)

namespace fling {

static const char* kVertexShader = R"( #version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec4 aColor;
layout(location = 3) in vec2 aUv;
uniform mat4 uModel;
uniform mat4 uView;
uniform mat4 uProj;
out mediump vec3 vNormal;
out mediump vec3 vWorldPos;
out mediump vec4 vColor;
out mediump vec2 vUv;
void main() {
    vec4 world = uModel * vec4(aPos, 1.0);
    vWorldPos = world.xyz;
    vColor = aColor;
    vUv = aUv;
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
in mediump vec2 vUv;
uniform vec3 uColor;
uniform sampler2D uMaterialTexture;
uniform int uMaterialStyle;
uniform float uTextureRepeat;
uniform int uCartoonStyle;
uniform float uCartoonTime;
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
    if (uMaterialStyle > 0) sourceColor *= texture(uMaterialTexture, vUv * uTextureRepeat).rgb;
    vec3 n = normalize(vNormal);
    vec3 lightDir = normalize(vec3(-0.42, 0.88, 0.28));
    vec3 viewDir = normalize(uCameraPos - vWorldPos);
    vec3 halfDir = normalize(lightDir + viewDir);
    float nDotL = max(dot(n, lightDir), 0.0);
    float nDotV = max(dot(n, viewDir), 0.001);
    float nDotH = max(dot(n, halfDir), 0.0);
    float hDotV = max(dot(halfDir, viewDir), 0.0);

    // PBR-style plastic: tighter highlights, soft sky/ground bounce and warm sun.
    float roughness = uMaterialStyle == 1 ? 0.88 :
                      (uMaterialStyle == 2 ? 0.16 :
                      (uMaterialStyle == 3 ? 0.66 :
                      (uMaterialStyle == 4 ? 0.27 :
                      (uMaterialStyle == 5 ? 0.82 : 0.34))));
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
    if (uCartoonStyle == 1) {
        float toonBand = nDotL > 0.72 ? 1.0 : (nDotL > 0.28 ? 0.78 : 0.58);
        float rim = pow(1.0 - nDotV, 2.6);
        vec3 toonBase = albedo * (0.58 + toonBand * 0.62);
        vec3 coolRim = vec3(0.12, 0.28, 0.38) * rim * 0.22;
        float brightest = max(sourceColor.r, max(sourceColor.g, sourceColor.b));
        float darkest = min(sourceColor.r, min(sourceColor.g, sourceColor.b));
        float ornamentMask = smoothstep(0.12, 0.42, brightest - darkest) *
                             smoothstep(0.45, 0.88, brightest);
        float twinkle = 0.90 + 0.10 * sin(uCartoonTime * 4.4 +
                            vWorldPos.x * 1.3 + vWorldPos.y * 2.1 + vWorldPos.z);
        linearColor = (toonBase + coolRim) * (1.0 + ornamentMask * (twinkle - 0.90));
    }

    // ACES-like filmic mapping preserves detail in bright yellow/blue avatar parts.
    vec3 mapped = (linearColor * (2.51 * linearColor + 0.03)) /
                  (linearColor * (2.43 * linearColor + 0.59) + 0.14);
    mapped = pow(clamp(mapped, 0.0, 1.0), vec3(1.0 / 2.2));
    float cameraDistance = distance(uCameraPos, vWorldPos);
    float fog = uCartoonStyle == 1
            ? 1.0 - exp(-pow(cameraDistance * 0.0055, 2.0))
            : 1.0 - exp(-pow(cameraDistance * 0.012, 2.0));
    vec3 sky = uCartoonStyle == 1 ? vec3(0.63, 0.84, 1.0) : vec3(0.48, 0.70, 0.91);
    fragColor = vec4(mix(mapped, sky, clamp(fog, 0.0, 0.88)), 1.0);
}
)";

static const char* kPerformanceFragmentShader = R"( #version 300 es
precision mediump float;
in mediump vec3 vNormal;
in mediump vec3 vWorldPos;
in mediump vec4 vColor;
in mediump vec2 vUv;
uniform vec3 uColor;
uniform sampler2D uMaterialTexture;
uniform int uMaterialStyle;
uniform float uTextureRepeat;
uniform int uCartoonStyle;
uniform float uCartoonTime;
uniform float uUseVertexColor;
uniform vec3 uCameraPos;
out vec4 fragColor;
void main() {
    vec3 sourceColor = mix(uColor, clamp(vColor.rgb, 0.0, 1.0), clamp(uUseVertexColor, 0.0, 1.0));
    if (uMaterialStyle > 0) sourceColor *= texture(uMaterialTexture, vUv * uTextureRepeat).rgb;
    vec3 normal = normalize(vNormal);
    vec3 sun = normalize(vec3(-0.42, 0.88, 0.28));
    float diffuse = max(dot(normal, sun), 0.0);
    float toonBand = diffuse > 0.70 ? 1.0 : (diffuse > 0.25 ? 0.78 : 0.58);
    vec3 viewDirection = normalize(uCameraPos - vWorldPos);
    float rim = pow(1.0 - max(dot(normal, viewDirection), 0.0), 2.4);
    float brightest = max(sourceColor.r, max(sourceColor.g, sourceColor.b));
    float darkest = min(sourceColor.r, min(sourceColor.g, sourceColor.b));
    float ornamentMask = smoothstep(0.12, 0.42, brightest - darkest) *
                         smoothstep(0.45, 0.88, brightest);
    float twinkle = 0.90 + 0.10 * sin(uCartoonTime * 4.4 +
                        vWorldPos.x * 1.3 + vWorldPos.y * 2.1 + vWorldPos.z);
    vec3 cartoonColor = (sourceColor * (0.58 + toonBand * 0.62)
                      + vec3(0.12, 0.28, 0.38) * rim * 0.14)
                      * (1.0 + ornamentMask * (twinkle - 0.90));
    vec3 color = uCartoonStyle == 1 ? cartoonColor : sourceColor * (0.48 + diffuse * 0.72);
    float distanceToCamera = distance(uCameraPos, vWorldPos);
    float fog = uCartoonStyle == 1
            ? smoothstep(90.0, 165.0, distanceToCamera) * 0.34
            : smoothstep(24.0, 72.0, distanceToCamera) * 0.28;
    vec3 sky = uCartoonStyle == 1 ? vec3(0.63, 0.84, 1.0) : vec3(0.48, 0.70, 0.91);
    fragColor = vec4(mix(color, sky, fog), 1.0);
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

void Renderer::createChristmasMaterialTextures() {
    constexpr int textureSize = 128;
    constexpr size_t pixelCount = static_cast<size_t>(textureSize) * textureSize * 3u;
    std::array<std::vector<uint8_t>, 5> materials;
    for (auto& pixels : materials) pixels.resize(pixelCount);

    auto noise = [](int x, int y) {
        const float value = std::sin(static_cast<float>(x) * 127.1f +
                                     static_cast<float>(y) * 311.7f) * 43758.5453f;
        return value - std::floor(value);
    };
    auto writePixel = [](std::vector<uint8_t>& pixels, int x, int y,
                         float red, float green, float blue) {
        const size_t offset = (static_cast<size_t>(y) * 128u +
                               static_cast<size_t>(x)) * 3u;
        auto channel = [](float value) {
            return static_cast<uint8_t>(std::clamp(value, 0.f, 255.f));
        };
        pixels[offset] = channel(red);
        pixels[offset + 1u] = channel(green);
        pixels[offset + 2u] = channel(blue);
    };

    for (int y = 0; y < textureSize; ++y) {
        for (int x = 0; x < textureSize; ++x) {
            const float u = static_cast<float>(x) / textureSize;
            const float v = static_cast<float>(y) / textureSize;
            const float n = noise(x, y);
            const float n2 = noise(x / 4, y / 4);

            // 0: granular powder snow with soft blue frost and tiny crystals.
            const float snowGrain = (n - 0.5f) * 30.f + (n2 - 0.5f) * 18.f;
            const float snowSpark = std::max(0.f, std::sin((u * 43.f + v * 29.f) * 6.28318f)) * 8.f;
            writePixel(materials[0], x, y,
                       224.f + snowGrain + snowSpark,
                       238.f + snowGrain + snowSpark,
                       250.f + snowGrain + snowSpark);

            // 1: blue ice with fine branching-looking white fracture lines.
            const float crackA = std::fabs(std::sin((u * 5.2f +
                    std::sin(v * 31.f) * 0.018f) * 50.f));
            const float crackB = std::fabs(std::sin((v * 5.8f +
                    std::sin(u * 27.f) * 0.016f) * 57.f));
            const float crack = (std::min(crackA, crackB) < 0.075f) ? 1.f : 0.f;
            const float iceNoise = (n - 0.5f) * 22.f;
            writePixel(materials[1], x, y,
                       39.f + iceNoise + crack * 150.f,
                       112.f + iceNoise + crack * 125.f,
                       174.f + iceNoise + crack * 78.f);

            // 2: warm wooden boards, visible seams and flowing grain.
            const float grain = std::sin(v * 92.f + std::sin(u * 24.f) * 2.4f +
                                         std::sin(u * 63.f) * 0.55f);
            const float boardSeam = std::fmod(v * 4.f, 1.f) < 0.035f ? -48.f : 0.f;
            const float woodNoise = (n - 0.5f) * 17.f;
            writePixel(materials[2], x, y,
                       124.f + grain * 18.f + boardSeam + woodNoise,
                       61.f + grain * 12.f + boardSeam * 0.72f + woodNoise * 0.7f,
                       29.f + grain * 8.f + boardSeam * 0.42f + woodNoise * 0.45f);

            // 3: glossy diagonal peppermint stripes.
            const float stripe = std::fmod((u + v) * 7.f, 1.f);
            const bool redStripe = stripe < 0.48f;
            const float shine = std::max(0.f, 1.f - std::fabs(stripe - 0.24f) * 4.f) * 8.f;
            const float candyNoise = (n - 0.5f) * 6.f;
            writePixel(materials[3], x, y,
                       redStripe ? 222.f + shine + candyNoise : 248.f + shine + candyNoise,
                       redStripe ? 19.f + candyNoise : 246.f + candyNoise,
                       redStripe ? 32.f + candyNoise : 255.f);

            // 4: cool blue-grey stone with broad marbling and tiny flecks.
            const float stoneMarble = std::sin(u * 21.f + std::sin(v * 13.f) * 2.0f) * 10.f;
            const float stoneVein = std::max(0.f, 1.f - std::fabs(
                    std::sin(u * 18.f + std::sin(v * 24.f) * 0.8f)) * 18.f);
            const float stoneGrain = (n - 0.5f) * 22.f + (n2 - 0.5f) * 12.f;
            writePixel(materials[4], x, y,
                       103.f + stoneMarble + stoneVein * 16.f + stoneGrain,
                       137.f + stoneMarble + stoneVein * 21.f + stoneGrain,
                       159.f + stoneMarble + stoneVein * 27.f + stoneGrain);
        }
    }

    glGenTextures(static_cast<GLsizei>(christmasMaterialTextures_.size()),
                  christmasMaterialTextures_.data());
    for (size_t i = 0; i < christmasMaterialTextures_.size(); ++i) {
        if (!christmasMaterialTextures_[i]) continue;
        glBindTexture(GL_TEXTURE_2D, christmasMaterialTextures_[i]);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR_MIPMAP_LINEAR);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_REPEAT);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_REPEAT);
        glPixelStorei(GL_UNPACK_ALIGNMENT, 1);
        glTexImage2D(GL_TEXTURE_2D, 0, GL_RGB8, textureSize, textureSize, 0,
                     GL_RGB, GL_UNSIGNED_BYTE, materials[i].data());
        glGenerateMipmap(GL_TEXTURE_2D);
    }
    glBindTexture(GL_TEXTURE_2D, 0);
    LOGI("Christmas material textures ready: snow, ice, wood, peppermint and stone.");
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
    materialStyleLoc_ = shader_.uniformLocation("uMaterialStyle");
    materialTextureLoc_ = shader_.uniformLocation("uMaterialTexture");
    textureRepeatLoc_ = shader_.uniformLocation("uTextureRepeat");
    cartoonStyleLoc_ = shader_.uniformLocation("uCartoonStyle");
    cartoonTimeLoc_ = shader_.uniformLocation("uCartoonTime");
    createChristmasMaterialTextures();
    boxMesh_.create();
    sphereMesh_.create();
    cylinderMesh_.create();
    coneMesh_.create();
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
    LOGI("Renderer initialized: %dx%d (Bacon R6, graphics quality %d)",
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
    std::array<std::vector<float>, 7> partVertices;
    std::array<std::vector<uint32_t>, 7> partIndices;
    std::array<float, 50> pivots{};
    if (!copyDefaultAvatarParts(partVertices, partIndices, pivots)) return;
    bool validPivotData = true;
    for (size_t i = 0; i < 21; ++i) validPivotData = validPivotData && std::isfinite(pivots[i]);
    for (size_t i = 21; i < 49; i += 4) {
        const float x=pivots[i], y=pivots[i+1], z=pivots[i+2], w=pivots[i+3];
        const float norm=std::sqrt(x*x+y*y+z*z+w*w);
        validPivotData = validPivotData && std::isfinite(norm) && std::fabs(norm-1.f)<0.02f;
    }
    validPivotData = validPivotData && std::isfinite(pivots[49]) &&
        pivots[49] > 0.0001f && pivots[49] < 2.f;
    if (!validPivotData) {
        setDefaultAvatarGpuStatus(false, "Los pivotes, marcos locales o la escala Motor6D del Bacon R6 no son válidos.");
        defaultAvatarUploadAttempted_ = false;
        return;
    }
    defaultAvatarAnimationScale_ = pivots[49];
    defaultAvatarUploadAttempted_ = true;
    constexpr size_t STRIDE = 10;
    std::vector<float> vertices;
    std::vector<uint32_t> indices;
    vertices.reserve(20000 * STRIDE);
    indices.reserve(90000);
    size_t totalVertices = 0, totalIndices = 0;
    for (size_t part = 0; part < 7; ++part) {
        const auto& pv = partVertices[part];
        const auto& pi = partIndices[part];
        if (pv.size() < STRIDE * 3 || pv.size() % STRIDE != 0 || pi.size() < 3 || pi.size() % 3 != 0) {
            setDefaultAvatarGpuStatus(false, "Una pieza articulada de Bacon R6 tiene datos inválidos.");
            defaultAvatarUploadAttempted_ = false; return;
        }
        const size_t count = pv.size() / STRIDE;
        if (totalVertices + count > 20000 || totalIndices + pi.size() > 90000) {
            setDefaultAvatarGpuStatus(false, "Las siete piezas Bacon R6 superan los límites de memoria.");
            defaultAvatarUploadAttempted_ = false; return;
        }
        for (float v : pv) if (!std::isfinite(v)) {
            setDefaultAvatarGpuStatus(false, "Una pieza Bacon R6 contiene un vértice no finito.");
            defaultAvatarUploadAttempted_ = false; return;
        }
        for (uint32_t index : pi) if (index >= count) {
            setDefaultAvatarGpuStatus(false, "Una pieza Bacon R6 contiene un índice fuera de rango.");
            defaultAvatarUploadAttempted_ = false; return;
        }
        defaultAvatarPartRanges_[part].firstIndex = static_cast<GLsizei>(indices.size());
        defaultAvatarPartRanges_[part].indexCount = static_cast<GLsizei>(pi.size());
        defaultAvatarPartRanges_[part].pivot = {pivots[part*3], pivots[part*3+1], pivots[part*3+2]};
        const size_t frameOffset = 21 + part * 4;
        defaultAvatarPartRanges_[part].pivotQuaternion = {pivots[frameOffset], pivots[frameOffset+1], pivots[frameOffset+2], pivots[frameOffset+3]};
        for (uint32_t index : pi) indices.push_back(static_cast<uint32_t>(totalVertices) + index);
        vertices.insert(vertices.end(), pv.begin(), pv.end());
        totalVertices += count; totalIndices += pi.size();
    }

    while (glGetError() != GL_NO_ERROR) { }
    glGenVertexArrays(1, &defaultAvatarVao_);
    glGenBuffers(1, &defaultAvatarVbo_);
    glGenBuffers(1, &defaultAvatarEbo_);
    if (!defaultAvatarVao_ || !defaultAvatarVbo_ || !defaultAvatarEbo_) {
        const std::string error = "La GPU no pudo reservar VAO/VBO/EBO para Bacon R6 articulado.";
        setDefaultAvatarGpuStatus(false, error); LOGE("%s", error.c_str());
        if (defaultAvatarEbo_) glDeleteBuffers(1, &defaultAvatarEbo_);
        if (defaultAvatarVbo_) glDeleteBuffers(1, &defaultAvatarVbo_);
        if (defaultAvatarVao_) glDeleteVertexArrays(1, &defaultAvatarVao_);
        defaultAvatarVao_ = defaultAvatarVbo_ = defaultAvatarEbo_ = 0;
        defaultAvatarUploadAttempted_ = false; return;
    }
    glBindVertexArray(defaultAvatarVao_);
    glBindBuffer(GL_ARRAY_BUFFER, defaultAvatarVbo_);
    glBufferData(GL_ARRAY_BUFFER, static_cast<GLsizeiptr>(vertices.size()*sizeof(float)), vertices.data(), GL_STATIC_DRAW);
    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, defaultAvatarEbo_);
    glBufferData(GL_ELEMENT_ARRAY_BUFFER, static_cast<GLsizeiptr>(indices.size()*sizeof(uint32_t)), indices.data(), GL_STATIC_DRAW);
    constexpr GLsizei stride = static_cast<GLsizei>(STRIDE * sizeof(float));
    glEnableVertexAttribArray(0); glVertexAttribPointer(0,3,GL_FLOAT,GL_FALSE,stride,nullptr);
    glEnableVertexAttribArray(1); glVertexAttribPointer(1,3,GL_FLOAT,GL_FALSE,stride,reinterpret_cast<void*>(3*sizeof(float)));
    glEnableVertexAttribArray(2); glVertexAttribPointer(2,4,GL_FLOAT,GL_FALSE,stride,reinterpret_cast<void*>(6*sizeof(float)));
    GLint vb=0, eb=0;
    glBindBuffer(GL_ARRAY_BUFFER, defaultAvatarVbo_); glGetBufferParameteriv(GL_ARRAY_BUFFER,GL_BUFFER_SIZE,&vb);
    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, defaultAvatarEbo_); glGetBufferParameteriv(GL_ELEMENT_ARRAY_BUFFER,GL_BUFFER_SIZE,&eb);
    glBindVertexArray(0); glFlush(); glFinish();
    const GLenum error = glGetError();
    const GLint expectedV = static_cast<GLint>(vertices.size()*sizeof(float));
    const GLint expectedE = static_cast<GLint>(indices.size()*sizeof(uint32_t));
    if (error != GL_NO_ERROR || vb != expectedV || eb != expectedE ||
        !glIsBuffer(defaultAvatarVbo_) || !glIsBuffer(defaultAvatarEbo_) || !glIsVertexArray(defaultAvatarVao_)) {
        char msg[256];
        std::snprintf(msg,sizeof(msg),"Falló la carga GPU de Bacon R6 articulado: GL=0x%04x, VBO=%d/%d, EBO=%d/%d.",
                      error,vb,expectedV,eb,expectedE);
        setDefaultAvatarGpuStatus(false,msg); LOGE("%s",msg);
        glDeleteBuffers(1,&defaultAvatarEbo_); glDeleteBuffers(1,&defaultAvatarVbo_);
        glDeleteVertexArrays(1,&defaultAvatarVao_);
        defaultAvatarVao_=defaultAvatarVbo_=defaultAvatarEbo_=0;
        defaultAvatarUploadAttempted_=false; return;
    }
    defaultAvatarIndexCount_=static_cast<GLsizei>(indices.size());
    setDefaultAvatarGpuStatus(true,"Bacon R6 articulado cargado y verificado en la GPU.");
    LOGI("Bacon R6 articulated mesh ready: %zu vertices, %zu triangles, 7 pieces.",totalVertices,totalIndices/3);
}

void Renderer::drawDefaultAvatar(const Mat4& root, const Character& character,
                                 const Vec3* torsoColorOverride) {
    if (!defaultAvatarVao_ || defaultAvatarIndexCount_ <= 0) return;
    shader_.use();
    glUniformMatrix4fv(shader_.uniformLocation("uView"),1,GL_FALSE,currentView_.m);
    glUniformMatrix4fv(shader_.uniformLocation("uProj"),1,GL_FALSE,currentProjection_.m);
    glUniform3f(shader_.uniformLocation("uCameraPos"),currentCameraPosition_.x,currentCameraPosition_.y,currentCameraPosition_.z);
    glUniform3f(shader_.uniformLocation("uColor"),1.f,1.f,1.f);
    glUniform1f(shader_.uniformLocation("uUseVertexColor"),1.f);
    glBindVertexArray(defaultAvatarVao_);
    const GLboolean culling=glIsEnabled(GL_CULL_FACE);
    glDisable(GL_CULL_FACE);

    float leftArm=0.f,rightArm=0.f,leftLeg=0.f,rightLeg=0.f;
    const AnimState state=character.anim.state();
    if(state==AnimState::Normal || state==AnimState::GettingUp){
        const float gait=character.walkSwing(), idle=character.classicLimbWobble();
        leftArm=-gait*0.62f+idle; rightArm=gait*0.62f-idle;
        leftLeg=gait*0.66f; rightLeg=-gait*0.66f;
        const float jumpPose=character.jumpPoseBlend();
        leftArm-=0.88f*jumpPose; rightArm-=0.88f*jumpPose;
        leftLeg-=0.07f*jumpPose; rightLeg-=0.07f*jumpPose;
        if(state==AnimState::GettingUp){
            const float progress=std::clamp(character.anim.stateTime()/
                std::max(0.001f,character.anim.getUpDurationSeconds()),0.f,1.f);
            const float pose=std::sin(progress*3.14159265f);
            leftArm-=0.48f*pose; rightArm-=0.48f*pose;
            leftLeg*=0.45f; rightLeg*=0.45f;
        }
    }
    const float angles[7] = {0.f, 0.f, rightLeg, rightArm, leftLeg, leftArm, 0.f};
    float zAngles[7] = {};
    if (character.isEmoteActive() && state == AnimState::Normal) {
        const float t = character.emoteTime();
        const float wave = std::sin(t * 8.5f);
        switch (character.activeEmoteId()) {
            case 1: // Saludar: right arm raised, small repeated wave.
                zAngles[3] = 1.32f + wave * 0.20f;
                break;
            case 2: // Celebrar: both arms raised.
                zAngles[3] = 1.58f + std::sin(t * 6.5f) * 0.12f;
                zAngles[5] = -1.58f - std::sin(t * 6.5f + 0.35f) * 0.12f;
                break;
            case 3: // Bailar: alternating shoulder rhythm.
                zAngles[3] = 0.92f + std::sin(t * 7.0f) * 0.45f;
                zAngles[5] = -0.92f + std::sin(t * 7.0f + 3.14159265f) * 0.45f;
                break;
            case 4: // Reír: arms slightly lifted with a quick shoulder bounce.
                zAngles[3] = 0.42f + std::fabs(wave) * 0.18f;
                zAngles[5] = -0.42f - std::fabs(wave) * 0.18f;
                break;
            case 5: // Señalar: extend the right arm sideways.
                zAngles[3] = 1.50f + std::sin(t * 3.0f) * 0.035f;
                break;
            default:
                break;
        }
    }
    const bool sourceClimb = state == AnimState::Normal && !character.isEmoteActive() && character.isClimbing();
    const bool sourceWalk = state == AnimState::Normal && !character.isEmoteActive() && !sourceClimb &&
        character.jumpPoseBlend() < 0.08f && character.moveBlend() > 0.08f;
    const bool useRoblox2014Clip = sourceClimb || sourceWalk;
    const auto sourcePose = sourceClimb
        ? roblox2014::sampleClimb(character.animationTime())
        : roblox2014::sampleWalk(character.animationTime());
    // Roblox stores these as local Pose.CFrame values on Motor6D joints.
    // Apply the Torso RootJoint first; every child Motor6D then remains in Torso space.
    auto quaternionRotationMatrix = [](float x, float y, float z, float w) {
        Mat4 matrix;
        matrix.m[0]=1.f-2.f*(y*y+z*z);
        matrix.m[1]=2.f*(x*y+z*w);
        matrix.m[2]=2.f*(x*z-y*w);
        matrix.m[4]=2.f*(x*y-z*w);
        matrix.m[5]=1.f-2.f*(x*x+z*z);
        matrix.m[6]=2.f*(y*z+x*w);
        matrix.m[8]=2.f*(x*z+y*w);
        matrix.m[9]=2.f*(y*z-x*w);
        matrix.m[10]=1.f-2.f*(x*x+y*y);
        return matrix;
    };
    auto motorCFrameMatrix = [&](const roblox2014::MotorCFrame& pose) {
        Mat4 matrix=quaternionRotationMatrix(pose.qx,pose.qy,pose.qz,pose.qw);
        matrix.m[12]=pose.x*defaultAvatarAnimationScale_;
        matrix.m[13]=pose.y*defaultAvatarAnimationScale_;
        matrix.m[14]=pose.z*defaultAvatarAnimationScale_;
        return matrix;
    };
    auto applyMotor6D = [&](const Mat4& parent, const AvatarPartRange& range,
                            const roblox2014::MotorCFrame& transform) {
        // Convert source Motor6D-local CFrame through the target GLB joint's rest frame.
        const auto& q=range.pivotQuaternion;
        const Mat4 jointBasis=Mat4::multiply(
            Mat4::translation(range.pivot),quaternionRotationMatrix(q[0],q[1],q[2],q[3]));
        const Mat4 inverseJointBasis=Mat4::multiply(
            quaternionRotationMatrix(-q[0],-q[1],-q[2],q[3]),
            Mat4::translation(-range.pivot));
        const Mat4 local=Mat4::multiply(
            Mat4::multiply(jointBasis,motorCFrameMatrix(transform)),inverseJointBasis);
        return Mat4::multiply(parent,local);
    };
    const Mat4 torsoRoot = useRoblox2014Clip
        ? applyMotor6D(root,defaultAvatarPartRanges_[1],sourcePose.torso)
        : root;
    for(size_t part=0;part<7;++part){
        const AvatarPartRange& range=defaultAvatarPartRanges_[part];
        if(range.indexCount<=0)continue;
        if (torsoColorOverride && part == 1) {
            glUniform1f(shader_.uniformLocation("uUseVertexColor"), 0.f);
            glUniform3f(shader_.uniformLocation("uColor"), torsoColorOverride->x,
                        torsoColorOverride->y, torsoColorOverride->z);
        } else {
            glUniform1f(shader_.uniformLocation("uUseVertexColor"), 1.f);
            glUniform3f(shader_.uniformLocation("uColor"), 1.f, 1.f, 1.f);
        }
        Mat4 model=torsoRoot;
        if(useRoblox2014Clip){
            // Mesh array order: Head, Torso, RightLeg, RightArm, LeftLeg, LeftArm, Hair.
            // Each CFrame is applied at its exact GLB Motor6D pivot, in Torso-local space.
            switch(part){
                case 0: model=applyMotor6D(torsoRoot,range,sourcePose.head); break;
                case 2: model=applyMotor6D(torsoRoot,range,sourcePose.rightLeg); break;
                case 3: model=applyMotor6D(torsoRoot,range,sourcePose.rightArm); break;
                case 4: model=applyMotor6D(torsoRoot,range,sourcePose.leftLeg); break;
                case 5: model=applyMotor6D(torsoRoot,range,sourcePose.leftArm); break;
                case 6: model=applyMotor6D(torsoRoot,range,sourcePose.head); break;
                default: break; // The Torso itself already has its RootJoint transform.
            }
        } else if(std::fabs(angles[part])>1e-5f || std::fabs(zAngles[part])>1e-5f){
            model=Mat4::multiply(model,Mat4::translation(range.pivot));
            model=Mat4::multiply(model,Mat4::rotation({0.f,0.f,1.f},zAngles[part]));
            model=Mat4::multiply(model,Mat4::rotation({1.f,0.f,0.f},angles[part]));
            model=Mat4::multiply(model,Mat4::translation(-range.pivot));
        }
        glUniformMatrix4fv(shader_.uniformLocation("uModel"),1,GL_FALSE,model.m);
        const uintptr_t offset=static_cast<uintptr_t>(range.firstIndex)*sizeof(uint32_t);
        glDrawElements(GL_TRIANGLES,range.indexCount,GL_UNSIGNED_INT,reinterpret_cast<const void*>(offset));
    }
    glUniform1f(shader_.uniformLocation("uUseVertexColor"),0.f);
    glBindVertexArray(0); if(culling)glEnable(GL_CULL_FACE); shader_.use();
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

void Renderer::drawBaconFallbackAvatar(const Mat4& root, const Character& character, bool localPlayer) {
    // Emergency Bacon R6 body. This is deliberately not the retired blue/yellow
    // classic avatar; it keeps the player visible if GLB parsing or GPU upload fails.
    const Vec3 skin{0.91f, 0.70f, 0.51f};
    const Vec3 orange{1.00f, 0.34f, 0.045f};
    const Vec3 black{0.035f, 0.045f, 0.065f};

    drawBox(root, {0.f, 0.15f, 0.f}, {0.72f, 0.72f, 0.38f}, orange);
    drawBox(root, {0.f, 0.83f, 0.f}, {0.58f, 0.58f, 0.58f}, skin);
    drawBox(root, {-0.48f, 0.16f, 0.f}, {0.24f, 0.72f, 0.30f}, black);
    drawBox(root, { 0.48f, 0.16f, 0.f}, {0.24f, 0.72f, 0.30f}, black);
    drawBox(root, {-0.20f, -0.55f, 0.f}, {0.30f, 0.72f, 0.34f}, black);
    drawBox(root, { 0.20f, -0.55f, 0.f}, {0.30f, 0.72f, 0.34f}, black);
    drawBaconHair(root, {0.f, 0.83f, 0.f});
    drawFaceDecal(root, {0.f, 0.83f, 0.f}, 0.296f, {0.32f, 0.30f, 1.f});
    drawDefaultAvatarTool(root, character);
    if (localPlayer) drawAvatarAccessory(root, {0.f, 0.83f, 0.f});
}

void Renderer::drawAvatar(const Character& character, bool localPlayer) {
    // Never replace the requested Bacon GLB with a recreated/classic body.
    // The join overlay remains visible until the real mesh is GPU-ready.
    if (!defaultAvatarVao_ || defaultAvatarIndexCount_ <= 0) return;

    // Use the Character animation root so Bacon R6 receives the existing
    // idle bob, walk bounce and torso sway instead of remaining perfectly rigid.
    const Mat4 root = character.worldMatrix();
    drawDefaultAvatar(root, character);
    // Keep the decal on the face plane, lower inside the head so it no longer
    // floats at the hairline on the Bacon R6 mesh.
    drawFaceDecal(root, {0.f, 0.72f, 0.f}, 0.337f, {0.32f, 0.30f, 1.f});
    drawDefaultAvatarTool(root, character);
    if (localPlayer) drawAvatarAccessory(root, {0.f, 0.85f, 0.f});
}

bool Renderer::renderAvatarThumbnail(const Character& avatar, const Vec3& shirtColor,
                                      int width, int height, std::vector<uint8_t>& rgba) {
    rgba.clear();
    if (display_ == EGL_NO_DISPLAY || surface_ == EGL_NO_SURFACE ||
        context_ == EGL_NO_CONTEXT || eglGetCurrentContext() != context_) return false;
    width = std::clamp(width, 64, 256);
    height = std::clamp(height, 96, 320);

    uploadDefaultAvatarMesh();
    uploadNoobFaceTexture();
    if (!defaultAvatarVao_ || defaultAvatarIndexCount_ <= 0) return false;

    const Mat4 savedView = currentView_;
    const Mat4 savedProjection = currentProjection_;
    const Vec3 savedCameraPosition = currentCameraPosition_;
    GLint previousFramebuffer = 0;
    GLint previousTexture = 0;
    GLint previousRenderbuffer = 0;
    GLint previousActiveTexture = GL_TEXTURE0;
    GLint previousViewport[4]{};
    GLint previousPackAlignment = 4;
    GLfloat previousClearColor[4]{};
    GLfloat previousClearDepth = 1.f;
    GLboolean previousDepthMask = GL_TRUE;
    GLboolean previousColorMask[4] = {GL_TRUE, GL_TRUE, GL_TRUE, GL_TRUE};
    glGetIntegerv(GL_FRAMEBUFFER_BINDING, &previousFramebuffer);
    glGetIntegerv(GL_TEXTURE_BINDING_2D, &previousTexture);
    glGetIntegerv(GL_RENDERBUFFER_BINDING, &previousRenderbuffer);
    glGetIntegerv(GL_ACTIVE_TEXTURE, &previousActiveTexture);
    glGetIntegerv(GL_VIEWPORT, previousViewport);
    glGetIntegerv(GL_PACK_ALIGNMENT, &previousPackAlignment);
    glGetFloatv(GL_COLOR_CLEAR_VALUE, previousClearColor);
    glGetFloatv(GL_DEPTH_CLEAR_VALUE, &previousClearDepth);
    glGetBooleanv(GL_DEPTH_WRITEMASK, &previousDepthMask);
    glGetBooleanv(GL_COLOR_WRITEMASK, previousColorMask);
    const GLboolean previousDepth = glIsEnabled(GL_DEPTH_TEST);
    const GLboolean previousBlend = glIsEnabled(GL_BLEND);
    const GLboolean previousCull = glIsEnabled(GL_CULL_FACE);
    const GLboolean previousScissor = glIsEnabled(GL_SCISSOR_TEST);

    auto restoreState = [&]() {
        glBindFramebuffer(GL_FRAMEBUFFER, static_cast<GLuint>(previousFramebuffer));
        glBindRenderbuffer(GL_RENDERBUFFER, static_cast<GLuint>(previousRenderbuffer));
        glActiveTexture(static_cast<GLenum>(previousActiveTexture));
        glBindTexture(GL_TEXTURE_2D, static_cast<GLuint>(previousTexture));
        glViewport(previousViewport[0], previousViewport[1], previousViewport[2], previousViewport[3]);
        glPixelStorei(GL_PACK_ALIGNMENT, previousPackAlignment);
        glClearColor(previousClearColor[0], previousClearColor[1], previousClearColor[2], previousClearColor[3]);
        glClearDepthf(static_cast<GLfloat>(previousClearDepth));
        glDepthMask(previousDepthMask);
        glColorMask(previousColorMask[0], previousColorMask[1], previousColorMask[2], previousColorMask[3]);
        if (previousDepth) glEnable(GL_DEPTH_TEST); else glDisable(GL_DEPTH_TEST);
        if (previousBlend) glEnable(GL_BLEND); else glDisable(GL_BLEND);
        if (previousCull) glEnable(GL_CULL_FACE); else glDisable(GL_CULL_FACE);
        if (previousScissor) glEnable(GL_SCISSOR_TEST); else glDisable(GL_SCISSOR_TEST);
        currentView_ = savedView;
        currentProjection_ = savedProjection;
        currentCameraPosition_ = savedCameraPosition;
        shader_.use();
        shader_.setMat4("uView", currentView_.m);
        shader_.setMat4("uProj", currentProjection_.m);
        shader_.setVec3("uCameraPos", currentCameraPosition_.x,
                        currentCameraPosition_.y, currentCameraPosition_.z);
        glUniform1f(shader_.uniformLocation("uUseVertexColor"), 0.f);
    };

    if (!avatarThumbnailFramebuffer_ || avatarThumbnailWidth_ != width ||
            avatarThumbnailHeight_ != height) {
        if (avatarThumbnailFramebuffer_) glDeleteFramebuffers(1, &avatarThumbnailFramebuffer_);
        if (avatarThumbnailTexture_) glDeleteTextures(1, &avatarThumbnailTexture_);
        if (avatarThumbnailDepth_) glDeleteRenderbuffers(1, &avatarThumbnailDepth_);
        avatarThumbnailFramebuffer_ = avatarThumbnailTexture_ = avatarThumbnailDepth_ = 0;

        glGenTextures(1, &avatarThumbnailTexture_);
        glBindTexture(GL_TEXTURE_2D, avatarThumbnailTexture_);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
        glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, width, height, 0, GL_RGBA, GL_UNSIGNED_BYTE, nullptr);

        glGenRenderbuffers(1, &avatarThumbnailDepth_);
        glBindRenderbuffer(GL_RENDERBUFFER, avatarThumbnailDepth_);
        glRenderbufferStorage(GL_RENDERBUFFER, GL_DEPTH_COMPONENT16, width, height);

        glGenFramebuffers(1, &avatarThumbnailFramebuffer_);
        glBindFramebuffer(GL_FRAMEBUFFER, avatarThumbnailFramebuffer_);
        glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D,
                               avatarThumbnailTexture_, 0);
        glFramebufferRenderbuffer(GL_FRAMEBUFFER, GL_DEPTH_ATTACHMENT, GL_RENDERBUFFER,
                                  avatarThumbnailDepth_);
        const GLenum frameStatus = glCheckFramebufferStatus(GL_FRAMEBUFFER);
        restoreState();
        if (frameStatus != GL_FRAMEBUFFER_COMPLETE) {
            LOGE("Avatar thumbnail framebuffer incomplete: 0x%04x", frameStatus);
            if (avatarThumbnailFramebuffer_) glDeleteFramebuffers(1, &avatarThumbnailFramebuffer_);
            if (avatarThumbnailTexture_) glDeleteTextures(1, &avatarThumbnailTexture_);
            if (avatarThumbnailDepth_) glDeleteRenderbuffers(1, &avatarThumbnailDepth_);
            avatarThumbnailFramebuffer_ = avatarThumbnailTexture_ = avatarThumbnailDepth_ = 0;
            return false;
        }
        avatarThumbnailWidth_ = width;
        avatarThumbnailHeight_ = height;
    }

    // A portrait 3/4 view, slightly above eye level, matching the reference image.
    const Vec3 cameraPosition{1.18f, 2.20f, 3.72f};
    const Vec3 focus{0.f, 0.91f, 0.f};
    currentView_ = Mat4::lookAt(cameraPosition, focus, {0.f, 1.f, 0.f});
    currentProjection_ = Mat4::perspective(0.58f,
            static_cast<float>(width) / static_cast<float>(height), 0.1f, 24.f);
    currentCameraPosition_ = cameraPosition;

    glBindFramebuffer(GL_FRAMEBUFFER, avatarThumbnailFramebuffer_);
    glViewport(0, 0, width, height);
    glDisable(GL_SCISSOR_TEST);
    glDisable(GL_BLEND);
    glDisable(GL_CULL_FACE);
    glEnable(GL_DEPTH_TEST);
    glDepthMask(GL_TRUE);
    glColorMask(GL_TRUE, GL_TRUE, GL_TRUE, GL_TRUE);
    glClearColor(1.f, 1.f, 1.f, 1.f);
    glClearDepthf(1.f);
    glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);

    shader_.use();
    glUniform1i(materialStyleLoc_, 0);
    glUniform1i(cartoonStyleLoc_, 0);
    glUniform1f(cartoonTimeLoc_, 0.f);
    shader_.setMat4("uView", currentView_.m);
    shader_.setMat4("uProj", currentProjection_.m);
    shader_.setVec3("uCameraPos", cameraPosition.x, cameraPosition.y, cameraPosition.z);
    Character preview;
    preview.playerName = avatar.playerName;
    preview.resetToSpawn({0.f, 0.90f, 0.f});
    preview.facingYaw = 0.f;
    const Mat4 root = preview.worldMatrix();
    drawDefaultAvatar(root, preview, &shirtColor);
    drawFaceDecal(root, {0.f, 0.72f, 0.f}, 0.337f, {0.32f, 0.30f, 1.f});
    drawAvatarAccessory(root, {0.f, 0.85f, 0.f});

    rgba.resize(static_cast<size_t>(width) * static_cast<size_t>(height) * 4u);
    glPixelStorei(GL_PACK_ALIGNMENT, 1);
    glFinish();
    glReadPixels(0, 0, width, height, GL_RGBA, GL_UNSIGNED_BYTE, rgba.data());
    const GLenum readError = glGetError();
    restoreState();
    if (readError != GL_NO_ERROR) {
        LOGE("Avatar thumbnail glReadPixels failed: 0x%04x", readError);
        rgba.clear();
        return false;
    }
    return true;
}

void Renderer::renderFrame(const PhysicsWorld& world, const Character& character,
                           const std::vector<Character>& remotePlayers, const Camera& camera,
                           float stickX, float stickZ,
                           const Vec3* sheriffShotFrom, const Vec3* sheriffShotTo,
                           float sheriffShotTimer, bool shiftLockEnabled,
                           bool christmasEvent, int christmasGiftsCollected,
                           float christmasEventElapsed) {
    if (display_ == EGL_NO_DISPLAY || surface_ == EGL_NO_SURFACE) return;
    glViewport(0, 0, width_, height_);
    glClearColor(christmasEvent ? 0.58f : 0.48f,
                 christmasEvent ? 0.82f : 0.72f,
                 christmasEvent ? 0.99f : 0.94f, 1.0f);
    glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);

    shader_.use();
    glUniform1f(shader_.uniformLocation("uUseVertexColor"), 0.f);
    glUniform1i(cartoonStyleLoc_, christmasEvent ? 1 : 0);
    glUniform1f(cartoonTimeLoc_, christmasEvent ? christmasEventElapsed : 0.f);
    glUniform1i(materialTextureLoc_, 0);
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
        if (!block.visible) continue;
        Mat4 model = Mat4::multiply(Mat4::translation(block.center), scaleMatrix(block.halfExtents * 2.f));
        shader_.setMat4("uModel", model.m);
        if (block.crazyCollision) {
            shader_.setVec3("uColor", 1.0f, 0.30f, 0.08f);
        } else {
            shader_.setVec3("uColor", block.color.x, block.color.y, block.color.z);
        }
        const int materialIndex = static_cast<int>(block.material);
        if (block.shape == PrimitiveShape::Box && materialIndex > 0 &&
                materialIndex <= static_cast<int>(christmasMaterialTextures_.size()) &&
                christmasMaterialTextures_[static_cast<size_t>(materialIndex - 1)]) {
            glUniform1i(materialStyleLoc_, materialIndex);
            const float textureRepeat = std::clamp(
                    std::max(block.halfExtents.x, block.halfExtents.z) * 0.72f,
                    1.f, 20.f);
            glUniform1f(textureRepeatLoc_, textureRepeat);
            glActiveTexture(GL_TEXTURE0);
            glBindTexture(GL_TEXTURE_2D,
                    christmasMaterialTextures_[static_cast<size_t>(materialIndex - 1)]);
        } else {
            glUniform1i(materialStyleLoc_, 0);
        }
        switch (block.shape) {
            case PrimitiveShape::Sphere:
                sphereMesh_.draw();
                break;
            case PrimitiveShape::Cylinder:
                cylinderMesh_.draw();
                break;
            case PrimitiveShape::Cone:
                coneMesh_.draw();
                break;
            case PrimitiveShape::Box:
            default:
                boxMesh_.draw();
                break;
        }
    }

    glBindTexture(GL_TEXTURE_2D, 0);
    glUniform1i(materialStyleLoc_, 0);
    for (const Character& remote : remotePlayers) drawAvatar(remote, false);
    drawAvatar(character, true);
    if (sheriffShotFrom && sheriffShotTo && sheriffShotTimer > 0.f) {
        drawSheriffBeam(*sheriffShotFrom, *sheriffShotTo,
                        std::min(1.f, sheriffShotTimer / 0.18f));
    }

    christmasEventStyle_ = christmasEvent;
    drawTouchControls(stickX, stickZ, shiftLockEnabled);
    drawChatBubbles(character, remotePlayers);
    if (christmasEvent) drawChristmasEventHud(christmasGiftsCollected, christmasEventElapsed);
    if (!eglSwapBuffers(display_, surface_)) {
        const EGLint error = eglGetError();
        LOGE("eglSwapBuffers failed: 0x%04x", error);
    }
}

static std::array<uint8_t, 5> chatGlyph3x5(char value) {
    switch (value) {
        case 'A': return {2,5,7,5,5}; case 'B': return {6,5,6,5,6};
        case 'C': return {3,4,4,4,3}; case 'D': return {6,5,5,5,6};
        case 'E': return {7,4,6,4,7}; case 'F': return {7,4,6,4,4};
        case 'G': return {3,4,5,5,3}; case 'H': return {5,5,7,5,5};
        case 'I': return {7,2,2,2,7}; case 'J': return {1,1,1,5,2};
        case 'K': return {5,5,6,5,5}; case 'L': return {4,4,4,4,7};
        case 'M': return {5,7,7,5,5}; case 'N': return {5,7,7,7,5};
        case 'O': return {2,5,5,5,2}; case 'P': return {6,5,6,4,4};
        case 'Q': return {2,5,5,7,3}; case 'R': return {6,5,6,5,5};
        case 'S': return {3,4,2,1,6}; case 'T': return {7,2,2,2,2};
        case 'U': return {5,5,5,5,7}; case 'V': return {5,5,5,5,2};
        case 'W': return {5,5,7,7,5}; case 'X': return {5,5,2,5,5};
        case 'Y': return {5,5,2,2,2}; case 'Z': return {7,1,2,4,7};
        case '0': return {7,5,5,5,7}; case '1': return {2,6,2,2,7};
        case '2': return {6,1,2,4,7}; case '3': return {6,1,2,1,6};
        case '4': return {5,5,7,1,1}; case '5': return {7,4,6,1,6};
        case '6': return {3,4,7,5,7}; case '7': return {7,1,2,2,2};
        case '8': return {7,5,7,5,7}; case '9': return {7,5,7,1,6};
        case '.': return {0,0,0,0,2}; case ',': return {0,0,0,2,4};
        case '!': return {2,2,2,0,2}; case '?': return {6,1,2,0,2};
        case ':': return {0,2,0,2,0}; case '-': return {0,0,7,0,0};
        case 39: return {2,2,0,0,0}; case '/': return {1,1,2,4,4};
        case '+': return {0,2,7,2,0}; case '(': return {1,2,2,2,1};
        case ')': return {4,2,2,2,4}; case ' ': return {0,0,0,0,0};
        default: return {7,1,2,0,2};
    }
}

static std::string normalizeChatBubbleText(const std::string& source) {
    std::string result;
    result.reserve(source.size());
    for (size_t i = 0; i < source.size(); ++i) {
        const unsigned char value = static_cast<unsigned char>(source[i]);
        if (value < 0x80) {
            result.push_back(static_cast<char>(std::toupper(value)));
        } else if (value == 0xC3 && i + 1 < source.size()) {
            const unsigned char next = static_cast<unsigned char>(source[++i]);
            switch (next) {
                case 0x81: case 0xA1: result.push_back('A'); break;
                case 0x89: case 0xA9: result.push_back('E'); break;
                case 0x8D: case 0xAD: result.push_back('I'); break;
                case 0x93: case 0xB3: result.push_back('O'); break;
                case 0x9A: case 0xBA: case 0x9C: case 0xBC: result.push_back('U'); break;
                case 0x91: case 0xB1: result.push_back('N'); break;
                default: result.push_back('?'); break;
            }
        } else if (value == 0xC2 && i + 1 < source.size()) {
            const unsigned char next = static_cast<unsigned char>(source[++i]);
            if (next == 0xA1) result.push_back('!');
            else if (next == 0xBF) result.push_back('?');
        } else {
            result.push_back('?');
        }
    }
    return result;
}

static void wrapChatBubbleText(const std::string& source,
                               std::array<std::string, 2>& lines, int& lineCount) {
    const std::string text = normalizeChatBubbleText(source);
    size_t start = 0;
    lineCount = 0;
    while (start < text.size() && lineCount < 2) {
        size_t end = std::min(start + 22, text.size());
        if (end < text.size()) {
            const size_t space = text.rfind(' ', end);
            if (space != std::string::npos && space > start) end = space;
        }
        lines[static_cast<size_t>(lineCount++)] = text.substr(start, end - start);
        start = end;
        while (start < text.size() && text[start] == ' ') ++start;
    }
    if (start < text.size() && lineCount > 0) {
        std::string& last = lines[static_cast<size_t>(lineCount - 1)];
        if (last.size() > 19) last.resize(19);
        last += "...";
    }
}

void Renderer::drawChatBubbles(const Character& character,
                               const std::vector<Character>& remotePlayers) {
    if (uiProgram_ == 0 || uiVbo_ == 0 || width_ <= 0 || height_ <= 0) return;
    const Mat4 viewProjection = Mat4::multiply(currentProjection_, currentView_);
    const float ndcPerPixelX = 2.f / static_cast<float>(width_);
    const float ndcPerPixelY = 2.f / static_cast<float>(height_);
    std::vector<float> glyphVertices;
    glyphVertices.reserve(4096);

    glDisable(GL_DEPTH_TEST);
    glEnable(GL_BLEND);
    glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
    glUseProgram(uiProgram_);
    glBindBuffer(GL_ARRAY_BUFFER, uiVbo_);
    glEnableVertexAttribArray(0);
    glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, 2 * sizeof(float), nullptr);

    auto appendGlyphPixel = [&glyphVertices](float cx, float cy, float halfW, float halfH) {
        const float vertices[] = {
            cx-halfW, cy-halfH, cx+halfW, cy-halfH, cx+halfW, cy+halfH,
            cx-halfW, cy-halfH, cx+halfW, cy+halfH, cx-halfW, cy+halfH
        };
        glyphVertices.insert(glyphVertices.end(), std::begin(vertices), std::end(vertices));
    };
    auto drawForCharacter = [&](const Character& avatar) {
        if (avatar.chatBubbleTimer <= 0.f || avatar.chatBubbleText.empty()) return;
        const Vec3 anchor{avatar.body.position.x,
                          avatar.body.position.y + avatar.body.height * 0.5f + 0.42f,
                          avatar.body.position.z};
        const float clipX = viewProjection.m[0] * anchor.x + viewProjection.m[4] * anchor.y +
                            viewProjection.m[8] * anchor.z + viewProjection.m[12];
        const float clipY = viewProjection.m[1] * anchor.x + viewProjection.m[5] * anchor.y +
                            viewProjection.m[9] * anchor.z + viewProjection.m[13];
        const float clipW = viewProjection.m[3] * anchor.x + viewProjection.m[7] * anchor.y +
                            viewProjection.m[11] * anchor.z + viewProjection.m[15];
        if (clipW <= 0.001f) return;
        const float screenX = clipX / clipW;
        const float screenY = clipY / clipW;
        if (screenX < -1.25f || screenX > 1.25f || screenY < -1.25f || screenY > 1.25f) return;

        std::array<std::string, 2> lines{};
        int lineCount = 0;
        wrapChatBubbleText(avatar.chatBubbleText, lines, lineCount);
        if (lineCount == 0) return;
        size_t longest = 0;
        for (int line = 0; line < lineCount; ++line)
            longest = std::max(longest, lines[static_cast<size_t>(line)].size());

        constexpr float glyphScale = 2.f;
        constexpr float characterAdvance = 8.f;
        constexpr float paddingX = 6.f;
        constexpr float paddingY = 4.f;
        const float bubbleWidthPx = std::max(44.f, static_cast<float>(longest) * characterAdvance + paddingX * 2.f);
        const float bubbleHeightPx = static_cast<float>(lineCount) * 12.f + paddingY * 2.f;
        const float halfW = bubbleWidthPx * ndcPerPixelX * 0.5f;
        const float halfH = bubbleHeightPx * ndcPerPixelY * 0.5f;
        const float centerX = std::clamp(screenX, -1.f + halfW + 2.f * ndcPerPixelX,
                                                 1.f - halfW - 2.f * ndcPerPixelX);
        const float centerY = std::clamp(screenY + halfH + 8.f * ndcPerPixelY,
                                        -1.f + halfH, 1.f - halfH);
        const float opacity = std::clamp(avatar.chatBubbleTimer / 1.1f, 0.12f, 1.f);
        const float border[4] = {1.f, 0.67f, 0.18f, opacity};
        const float background[4] = {0.035f, 0.075f, 0.12f, 0.94f * opacity};
        drawRect(centerX, centerY, halfW + ndcPerPixelX, halfH + ndcPerPixelY, border);
        drawRect(centerX, centerY, halfW, halfH, background);
        drawRect(centerX, centerY - halfH - 2.5f * ndcPerPixelY,
                 2.1f * ndcPerPixelX, 2.8f * ndcPerPixelY, background);

        const float left = centerX - halfW + paddingX * ndcPerPixelX;
        const float top = centerY + halfH - paddingY * ndcPerPixelY;
        for (int line = 0; line < lineCount; ++line) {
            const std::string& value = lines[static_cast<size_t>(line)];
            for (size_t characterIndex = 0; characterIndex < value.size(); ++characterIndex) {
                const auto glyph = chatGlyph3x5(value[characterIndex]);
                const float charLeft = left + static_cast<float>(characterIndex) * characterAdvance * ndcPerPixelX;
                for (int row = 0; row < 5; ++row) {
                    for (int column = 0; column < 3; ++column) {
                        if ((glyph[static_cast<size_t>(row)] & (1u << (2 - column))) == 0) continue;
                        const float px = charLeft + (static_cast<float>(column) + 0.5f) * glyphScale * ndcPerPixelX;
                        const float py = top - (static_cast<float>(line) * 12.f +
                                                (static_cast<float>(row) + 0.5f) * glyphScale) * ndcPerPixelY;
                        appendGlyphPixel(px, py, glyphScale * ndcPerPixelX * 0.5f,
                                         glyphScale * ndcPerPixelY * 0.5f);
                    }
                }
            }
        }
    };

    for (const Character& remote : remotePlayers) drawForCharacter(remote);
    drawForCharacter(character);
    if (!glyphVertices.empty()) {
        const float textColor[4] = {1.f, 1.f, 1.f, 1.f};
        glUniform4fv(uiColorLoc_, 1, textColor);
        glBufferData(GL_ARRAY_BUFFER, glyphVertices.size() * sizeof(float),
                     glyphVertices.data(), GL_STREAM_DRAW);
        glDrawArrays(GL_TRIANGLES, 0, static_cast<GLsizei>(glyphVertices.size() / 2));
    }
    glDisableVertexAttribArray(0);
    glBindBuffer(GL_ARRAY_BUFFER, 0);
    glDisable(GL_BLEND);
    glEnable(GL_DEPTH_TEST);
    shader_.use();
}

void Renderer::drawChristmasEventHud(int giftsCollected, float elapsedSeconds) {
    if (uiProgram_ == 0 || uiVbo_ == 0 || width_ <= 0 || height_ <= 0) return;
    const float aspect = static_cast<float>(width_) / static_cast<float>(height_);
    const float deepBlue[4] = {0.025f, 0.095f, 0.20f, 0.94f};
    const float blueEdge[4] = {0.18f, 0.67f, 0.90f, 0.98f};
    const float coral[4] = {0.91f, 0.16f, 0.22f, 1.f};
    const float gold[4] = {1.f, 0.75f, 0.20f, 1.f};
    const float snowWhite[4] = {0.97f, 0.99f, 1.f, 1.f};
    const float aqua[4] = {0.24f, 0.82f, 1.f, 1.f};
    const float muted[4] = {0.32f, 0.48f, 0.63f, 1.f};
    const float progressTrack[4] = {0.11f, 0.23f, 0.38f, 1.f};
    const float progressFill[4] = {0.16f, 0.77f, 0.95f, 1.f};

    glDisable(GL_DEPTH_TEST);
    glEnable(GL_BLEND);
    glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
    glUseProgram(uiProgram_);
    glBindBuffer(GL_ARRAY_BUFFER, uiVbo_);
    glEnableVertexAttribArray(0);
    glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, 2 * sizeof(float), nullptr);

    auto roundedPanel = [&](float cx, float cy, float halfW, float halfH,
                            float radius, const float color[4]) {
        drawRect(cx, cy, halfW - radius, halfH, color);
        drawRect(cx, cy, halfW, halfH - radius, color);
        drawCircle(cx - halfW + radius, cy - halfH + radius, radius, radius * aspect, color);
        drawCircle(cx + halfW - radius, cy - halfH + radius, radius, radius * aspect, color);
        drawCircle(cx - halfW + radius, cy + halfH - radius, radius, radius * aspect, color);
        drawCircle(cx + halfW - radius, cy + halfH - radius, radius, radius * aspect, color);
    };

    // Compact floating event badge.
    roundedPanel(-0.62f, 0.84f, 0.32f, 0.085f, 0.055f, blueEdge);
    roundedPanel(-0.62f, 0.84f, 0.307f, 0.073f, 0.048f, deepBlue);
    roundedPanel(-0.62f, 0.902f, 0.305f, 0.018f, 0.014f, coral);
    drawCircle(-0.855f, 0.83f, 0.034f, 0.034f * aspect, gold);
    drawCircle(-0.855f, 0.83f, 0.015f, 0.015f * aspect, snowWhite);
    drawRect(-0.855f, 0.83f, 0.005f, 0.035f * aspect, coral);
    drawRect(-0.855f, 0.83f, 0.035f, 0.005f * aspect, coral);

    // Larger mission card, with a bright outline and rounded candy-red title strip.
    roundedPanel(0.56f, 0.71f, 0.405f, 0.25f, 0.052f, blueEdge);
    roundedPanel(0.56f, 0.71f, 0.392f, 0.238f, 0.046f, deepBlue);
    roundedPanel(0.56f, 0.905f, 0.382f, 0.047f, 0.034f, coral);
    drawRect(0.56f, 0.842f, 0.37f, 0.004f, aqua);

    // Small gift emblem on the header.
    roundedPanel(0.855f, 0.905f, 0.031f, 0.028f, 0.010f, gold);
    drawRect(0.855f, 0.905f, 0.006f, 0.028f, snowWhite);
    drawRect(0.855f, 0.905f, 0.031f, 0.005f, snowWhite);
    drawCircle(0.843f, 0.936f, 0.012f, 0.010f * aspect, gold);
    drawCircle(0.867f, 0.936f, 0.012f, 0.010f * aspect, gold);

    // Native pixel lettering, scaled up to remain clear on a phone display.
    std::vector<float> glyphVertices;
    glyphVertices.reserve(7000);
    const float pixelX = 2.f / static_cast<float>(width_);
    const float pixelY = 2.f / static_cast<float>(height_);
    auto addQuad = [&glyphVertices](float cx, float cy, float halfW, float halfH) {
        const float quad[] = {
            cx-halfW, cy-halfH, cx+halfW, cy-halfH, cx+halfW, cy+halfH,
            cx-halfW, cy-halfH, cx+halfW, cy+halfH, cx-halfW, cy+halfH
        };
        glyphVertices.insert(glyphVertices.end(), std::begin(quad), std::end(quad));
    };
    auto addText = [&](const std::string& source, float leftPx, float topPx, float scalePx) {
        const std::string value = normalizeChatBubbleText(source);
        for (size_t i = 0; i < value.size(); ++i) {
            const auto glyph = chatGlyph3x5(value[i]);
            const float charLeft = leftPx + static_cast<float>(i) * 8.f * scalePx;
            for (int row = 0; row < 5; ++row) {
                for (int column = 0; column < 3; ++column) {
                    if ((glyph[static_cast<size_t>(row)] & (1u << (2 - column))) == 0) continue;
                    const float px = -1.f + (charLeft + (static_cast<float>(column) + 0.5f) * scalePx) * pixelX;
                    const float py = 1.f - (topPx + (static_cast<float>(row) + 0.5f) * scalePx) * pixelY;
                    addQuad(px, py, scalePx * pixelX * 0.5f, scalePx * pixelY * 0.5f);
                }
            }
        }
    };
    addText("INVIERNO 2026", width_ * 0.105f, height_ * 0.112f, 1.30f);
    addText("MISIONES", width_ * 0.60f, height_ * 0.105f, 1.75f);
    addText("BUSCA 10 REGALOS", width_ * 0.60f, height_ * 0.175f, 1.0f);
    addText("REGALOS " + std::to_string(giftsCollected) + "/10",
            width_ * 0.60f, height_ * 0.235f, 1.20f);
    addText(giftsCollected >= 10 ? "COMPLETADO" : "EXPLORA EL MAPA",
            width_ * 0.60f, height_ * 0.295f, 0.95f);

    if (!glyphVertices.empty()) {
        glUniform4fv(uiColorLoc_, 1, snowWhite);
        glBufferData(GL_ARRAY_BUFFER, glyphVertices.size() * sizeof(float),
                     glyphVertices.data(), GL_STREAM_DRAW);
        glDrawArrays(GL_TRIANGLES, 0, static_cast<GLsizei>(glyphVertices.size() / 2u));
    }

    // A thick glossy meter and ten gift-shaped milestones.
    drawRect(0.56f, 0.535f, 0.315f, 0.013f * aspect, progressTrack);
    const float ratio = std::clamp(static_cast<float>(giftsCollected) / 10.f, 0.f, 1.f);
    const float filled = 0.315f * ratio;
    if (filled > 0.001f) {
        drawRect(0.245f + filled, 0.535f, filled, 0.009f * aspect, progressFill);
    }
    for (int i = 0; i < 10; ++i) {
        const float x = 0.265f + static_cast<float>(i) * 0.065f;
        const float* presentColor = i < giftsCollected ? gold : muted;
        roundedPanel(x, 0.477f, 0.018f, 0.020f * aspect, 0.009f, presentColor);
        drawRect(x, 0.477f, 0.0035f, 0.020f * aspect, snowWhite);
        drawRect(x, 0.477f, 0.018f, 0.0035f * aspect, snowWhite);
        const float twinkle = 0.5f + 0.5f * std::sin(elapsedSeconds * 3.2f + static_cast<float>(i) * 0.83f);
        const float sparkle[4] = {1.f, 0.88f, 0.52f, 0.20f + 0.62f * twinkle};
        drawCircle(x, 0.512f, 0.0045f, 0.0045f * aspect, sparkle);
    }

    // Animated snowflakes; the larger ones drift at a slower rate for depth.
    const float snow[4] = {0.92f, 0.98f, 1.f, 0.66f};
    for (int i = 0; i < 28; ++i) {
        const float seed = static_cast<float>(i);
        const float speed = i % 4 == 0 ? 0.035f : 0.075f;
        const float x = std::fmod(seed * 0.317f + elapsedSeconds * (0.012f + seed * 0.00015f), 1.95f) - 0.975f;
        const float y = 0.98f - std::fmod(seed * 0.173f + elapsedSeconds * speed, 1.92f);
        const float radius = i % 5 == 0 ? 0.0043f : 0.0025f;
        drawCircle(x, y, radius, radius * aspect, snow);
        if (i % 5 == 0) {
            drawRect(x, y, radius * 0.20f, radius * 1.8f * aspect, snow);
            drawRect(x, y, radius * 1.8f, radius * 0.20f * aspect, snow);
        }
    }

    glDisableVertexAttribArray(0);
    glBindBuffer(GL_ARRAY_BUFFER, 0);
    glDisable(GL_BLEND);
    glEnable(GL_DEPTH_TEST);
    shader_.use();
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
    const float winterBase[4] = {0.025f, 0.13f, 0.23f, 0.70f};
    const float winterRim[4] = {0.18f, 0.72f, 0.92f, 0.90f};
    const float winterKnob[4] = {0.96f, 0.76f, 0.29f, 0.98f};
    const float winterJump[4] = {0.70f, 0.12f, 0.18f, 0.82f};
    const float winterJumpInner[4] = {1.f, 0.68f, 0.22f, 1.f};
    const float* activeBase = christmasEventStyle_ ? winterBase : base;
    const float* activeRim = christmasEventStyle_ ? winterRim : rim;
    const float* activeKnob = christmasEventStyle_ ? winterKnob : knob;
    const float* activeJump = christmasEventStyle_ ? winterJump : jumpBase;
    const float* activeJumpInner = christmasEventStyle_ ? winterJumpInner : jumpInner;
    glDisable(GL_DEPTH_TEST);
    glEnable(GL_BLEND);
    glUseProgram(uiProgram_);
    glBindBuffer(GL_ARRAY_BUFFER, uiVbo_);
    glEnableVertexAttribArray(0);
    glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, 2 * sizeof(float), nullptr);

    drawCircle(leftX, centerY, joystickRx, joystickRy, activeBase);
    drawCircle(leftX, centerY, joystickRx * 0.88f, joystickRy * 0.88f, activeRim);
    const float knobX = leftX + std::max(-1.f, std::min(1.f, stickX)) * joystickRx * 0.52f;
    const float knobY = centerY - std::max(-1.f, std::min(1.f, stickZ)) * joystickRy * 0.52f;
    drawCircle(knobX, knobY, joystickRx * 0.43f, joystickRy * 0.43f, activeKnob);
    drawCircle(0.68f, centerY, jumpRx, jumpRy, activeJump);
    drawCircle(0.68f, centerY, jumpRx * 0.72f, jumpRy * 0.72f, activeJumpInner);

    // Top-right reset control. Its white cross is drawn as two simple HUD bars.
    drawCircle(0.84f, 0.80f, 0.075f, 0.075f * aspect, resetBase);
    drawRect(0.84f, 0.80f, 0.034f, 0.009f * aspect, resetMark);
    drawRect(0.84f, 0.80f, 0.009f, 0.034f * aspect, resetMark);

    // Shift Lock toggle below reset. The lock fills blue when camera-facing mode is on.
    const float shiftBase[4] = {0.035f, 0.075f, 0.12f, 0.82f};
    const float shiftOn[4] = {0.10f, 0.54f, 0.88f, 0.96f};
    const float shiftOff[4] = {0.72f, 0.82f, 0.90f, 0.94f};
    const float winterShiftBase[4] = {0.02f, 0.12f, 0.22f, 0.88f};
    const float winterShiftOn[4] = {0.12f, 0.75f, 0.96f, 1.f};
    const float winterShiftOff[4] = {0.70f, 0.88f, 0.98f, 0.96f};
    const float shiftMark[4] = {0.96f, 0.98f, 1.f, 1.f};
    const float shiftDark[4] = {0.04f, 0.10f, 0.16f, 1.f};
    const float* activeLockColor = shiftLockEnabled
            ? (christmasEventStyle_ ? winterShiftOn : shiftOn)
            : (christmasEventStyle_ ? winterShiftOff : shiftOff);
    drawCircle(0.84f, 0.36f, 0.075f, 0.075f * aspect,
               christmasEventStyle_ ? winterShiftBase : shiftBase);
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
        coneMesh_.destroy();
        shader_.destroy();
        if (defaultAvatarEbo_) glDeleteBuffers(1, &defaultAvatarEbo_);
        if (defaultAvatarVbo_) glDeleteBuffers(1, &defaultAvatarVbo_);
        if (defaultAvatarVao_) glDeleteVertexArrays(1, &defaultAvatarVao_);
        if (uiVbo_) glDeleteBuffers(1, &uiVbo_);
        if (uiProgram_) glDeleteProgram(uiProgram_);
        if (faceTexture_) glDeleteTextures(1, &faceTexture_);
        glDeleteTextures(static_cast<GLsizei>(christmasMaterialTextures_.size()),
                         christmasMaterialTextures_.data());
        if (avatarAccessoryEbo_) glDeleteBuffers(1, &avatarAccessoryEbo_);
        if (avatarAccessoryVbo_) glDeleteBuffers(1, &avatarAccessoryVbo_);
        if (avatarAccessoryVao_) glDeleteVertexArrays(1, &avatarAccessoryVao_);
        if (faceVbo_) glDeleteBuffers(1, &faceVbo_);
        if (faceVao_) glDeleteVertexArrays(1, &faceVao_);
        if (faceProgram_) glDeleteProgram(faceProgram_);
        if (avatarThumbnailFramebuffer_) glDeleteFramebuffers(1, &avatarThumbnailFramebuffer_);
        if (avatarThumbnailTexture_) glDeleteTextures(1, &avatarThumbnailTexture_);
        if (avatarThumbnailDepth_) glDeleteRenderbuffers(1, &avatarThumbnailDepth_);
        eglMakeCurrent(display_, EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT);
    } else {
        // Destroying the EGL context releases its GL resources. Clear stale C++
        // handles without issuing GL calls against a lost/non-current context.
        shader_.abandon();

    }

    defaultAvatarVao_ = defaultAvatarVbo_ = defaultAvatarEbo_ = 0;
    defaultAvatarIndexCount_ = 0;
    defaultAvatarPartRanges_ = {};
    defaultAvatarUploadAttempted_ = false;
    uiVbo_ = faceVbo_ = faceVao_ = 0;
    avatarAccessoryVao_ = avatarAccessoryVbo_ = avatarAccessoryEbo_ = 0;
    avatarAccessoryIndexCount_ = 0;
    avatarAccessoryPlacement_ = {};
    uiProgram_ = faceProgram_ = faceTexture_ = 0;
    christmasMaterialTextures_ = {};
    materialStyleLoc_ = materialTextureLoc_ = textureRepeatLoc_ = -1;
    cartoonStyleLoc_ = -1;
    cartoonTimeLoc_ = -1;
    uiColorLoc_ = faceModelLoc_ = faceViewLoc_ = faceProjLoc_ = faceSamplerLoc_ = -1;
    faceTexturePixels_.clear();
    faceTextureWidth_ = faceTextureHeight_ = 0;
    avatarThumbnailFramebuffer_ = avatarThumbnailTexture_ = avatarThumbnailDepth_ = 0;
    avatarThumbnailWidth_ = avatarThumbnailHeight_ = 0;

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

