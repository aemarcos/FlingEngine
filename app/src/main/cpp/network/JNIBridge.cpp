// JNI bridge for native gameplay chat and the avatar face texture.
#include <jni.h>
#include <android/log.h>
#include <android/bitmap.h>
#include <vector>
#include <cstdint>
#include <cstring>
#include <string>
#include <cctype>
#include <mutex>
#include <algorithm>
#include <cmath>
#include <utility>
#include <deque>
#include <unordered_set>
#include "NetClient.h"
#include "GameChatBridge.h"
#include "../engine/FaceTextureBridge.h"
#include "../engine/AvatarAccessoryBridge.h"

namespace fling {
namespace {
std::mutex g_faceTextureMutex;
std::vector<uint8_t> g_faceTextureRgba;
int g_faceTextureWidth = 0;
int g_faceTextureHeight = 0;
}

void publishNoobFaceTexture(std::vector<uint8_t> rgba, int width, int height) {
    std::lock_guard<std::mutex> lock(g_faceTextureMutex);
    g_faceTextureRgba = std::move(rgba);
    g_faceTextureWidth = width;
    g_faceTextureHeight = height;
}

bool consumeNoobFaceTexture(std::vector<uint8_t>& rgba, int& width, int& height) {
    std::lock_guard<std::mutex> lock(g_faceTextureMutex);
    if (g_faceTextureRgba.empty() || g_faceTextureWidth <= 0 || g_faceTextureHeight <= 0) return false;
    rgba.swap(g_faceTextureRgba);
    width = g_faceTextureWidth;
    height = g_faceTextureHeight;
    g_faceTextureWidth = g_faceTextureHeight = 0;
    return true;
}

namespace {
std::mutex g_avatarAccessoryMutex;
std::vector<float> g_avatarAccessoryVertices;
std::vector<uint32_t> g_avatarAccessoryIndices;
std::array<float, 8> g_avatarAccessoryPlacement{};
bool g_avatarAccessoryPending = false;
}

void publishAvatarAccessoryMesh(std::vector<float> vertices,
                                std::vector<uint32_t> indices,
                                const std::array<float, 8>& placement) {
    std::lock_guard<std::mutex> lock(g_avatarAccessoryMutex);
    g_avatarAccessoryVertices = std::move(vertices);
    g_avatarAccessoryIndices = std::move(indices);
    g_avatarAccessoryPlacement = placement;
    g_avatarAccessoryPending = true;
}

bool consumeAvatarAccessoryMesh(std::vector<float>& vertices,
                                std::vector<uint32_t>& indices,
                                std::array<float, 8>& placement) {
    std::lock_guard<std::mutex> lock(g_avatarAccessoryMutex);
    if (!g_avatarAccessoryPending) return false;
    vertices.swap(g_avatarAccessoryVertices);
    indices.swap(g_avatarAccessoryIndices);
    placement = g_avatarAccessoryPlacement;
    g_avatarAccessoryPlacement = {};
    g_avatarAccessoryPending = false;
    return true;
}

namespace {
std::mutex g_defaultAvatarMutex;
std::vector<float> g_defaultAvatarVertices;
std::vector<uint32_t> g_defaultAvatarIndices;
std::array<std::vector<float>, 7> g_defaultAvatarPartVertices;
std::array<std::vector<uint32_t>, 7> g_defaultAvatarPartIndices;
std::array<float, 50> g_defaultAvatarPartPivots{};
std::mutex g_defaultAvatarStatusMutex;
bool g_defaultAvatarGpuReady = false;
std::string g_defaultAvatarGpuError = "El motor 3D todavía no ha confirmado la carga de Bacon R6.";
}

void publishDefaultAvatarMesh(std::vector<float> vertices,
                              std::vector<uint32_t> indices) {
    {
        std::lock_guard<std::mutex> lock(g_defaultAvatarMutex);
        g_defaultAvatarVertices = std::move(vertices);
        g_defaultAvatarIndices = std::move(indices);
        g_defaultAvatarPartVertices = {};
        g_defaultAvatarPartIndices = {};
        g_defaultAvatarPartPivots = {};
    }
    setDefaultAvatarGpuStatus(false,
            "Bacon R6 está publicado; esperando que OpenGL termine la carga en la GPU.");
}

bool copyDefaultAvatarMesh(std::vector<float>& vertices,
                           std::vector<uint32_t>& indices) {
    std::lock_guard<std::mutex> lock(g_defaultAvatarMutex);
    if (g_defaultAvatarVertices.empty() || g_defaultAvatarIndices.empty()) return false;
    vertices = g_defaultAvatarVertices;
    indices = g_defaultAvatarIndices;
    return true;
}

void publishDefaultAvatarParts(std::array<std::vector<float>, 7> vertices,
                               std::array<std::vector<uint32_t>, 7> indices,
                               const std::array<float, 50>& pivots) {
    {
        std::lock_guard<std::mutex> lock(g_defaultAvatarMutex);
        g_defaultAvatarPartVertices = std::move(vertices);
        g_defaultAvatarPartIndices = std::move(indices);
        g_defaultAvatarPartPivots = pivots;
        g_defaultAvatarVertices.clear();
        g_defaultAvatarIndices.clear();
    }
    setDefaultAvatarGpuStatus(false, "Las siete piezas de Bacon R6 están publicadas; esperando la carga OpenGL.");
}

bool copyDefaultAvatarParts(std::array<std::vector<float>, 7>& vertices,
                            std::array<std::vector<uint32_t>, 7>& indices,
                            std::array<float, 50>& pivots) {
    std::lock_guard<std::mutex> lock(g_defaultAvatarMutex);
    for (size_t i = 0; i < 7; ++i)
        if (g_defaultAvatarPartVertices[i].empty() || g_defaultAvatarPartIndices[i].empty()) return false;
    vertices = g_defaultAvatarPartVertices;
    indices = g_defaultAvatarPartIndices;
    pivots = g_defaultAvatarPartPivots;
    return true;
}

void setDefaultAvatarGpuStatus(bool ready, const std::string& error) {
    std::lock_guard<std::mutex> lock(g_defaultAvatarStatusMutex);
    g_defaultAvatarGpuReady = ready;
    g_defaultAvatarGpuError = error;
}

bool isDefaultAvatarGpuReady() {
    std::lock_guard<std::mutex> lock(g_defaultAvatarStatusMutex);
    return g_defaultAvatarGpuReady;
}

std::string getDefaultAvatarGpuError() {
    std::lock_guard<std::mutex> lock(g_defaultAvatarStatusMutex);
    return g_defaultAvatarGpuError;
}

namespace {
std::mutex g_avatarThumbnailMutex;
std::deque<AvatarThumbnailRequest> g_avatarThumbnailQueue;
std::unordered_set<std::string> g_avatarThumbnailQueuedKeys;
}

void enqueueAvatarThumbnailRequest(const AvatarThumbnailRequest& request) {
    if (request.cacheKey.empty() || request.username.empty()) return;
    std::lock_guard<std::mutex> lock(g_avatarThumbnailMutex);
    if (!g_avatarThumbnailQueuedKeys.insert(request.cacheKey).second) return;
    if (g_avatarThumbnailQueue.size() >= 24) {
        g_avatarThumbnailQueuedKeys.erase(g_avatarThumbnailQueue.front().cacheKey);
        g_avatarThumbnailQueue.pop_front();
    }
    g_avatarThumbnailQueue.push_back(request);
}

bool popAvatarThumbnailRequest(AvatarThumbnailRequest& request) {
    std::lock_guard<std::mutex> lock(g_avatarThumbnailMutex);
    if (g_avatarThumbnailQueue.empty()) return false;
    request = std::move(g_avatarThumbnailQueue.front());
    g_avatarThumbnailQueue.pop_front();
    g_avatarThumbnailQueuedKeys.erase(request.cacheKey);
    return true;
}

namespace {
std::mutex g_gameChatMutex;
NetClient* g_gameChatClient = nullptr;
bool g_offlineGameChatMode = false;
std::deque<OfflineMurderCommand> g_offlineMurderCommands;
bool g_murderToolAttackQueued = false;
int g_pendingEmoteId = 0;
}

void setActiveGameChatClient(NetClient* client) {
    std::lock_guard<std::mutex> lock(g_gameChatMutex);
    g_gameChatClient = client;
}

void setOfflineGameChatMode(bool enabled) {
    std::lock_guard<std::mutex> lock(g_gameChatMutex);
    g_offlineGameChatMode = enabled;
    if (!enabled) {
        g_offlineMurderCommands.clear();
        g_murderToolAttackQueued = false;
    }
}

bool popOfflineMurderCommand(OfflineMurderCommand& command) {
    std::lock_guard<std::mutex> lock(g_gameChatMutex);
    if (g_offlineMurderCommands.empty()) return false;
    command = std::move(g_offlineMurderCommands.front());
    g_offlineMurderCommands.pop_front();
    return true;
}

bool popMurderToolAttack() {
    std::lock_guard<std::mutex> lock(g_gameChatMutex);
    const bool queued = g_murderToolAttackQueued;
    g_murderToolAttackQueued = false;
    return queued;
}

bool popEmoteCommand(int& emoteId) {
    std::lock_guard<std::mutex> lock(g_gameChatMutex);
    if (g_pendingEmoteId < 1 || g_pendingEmoteId > 5) return false;
    emoteId = g_pendingEmoteId;
    g_pendingEmoteId = 0;
    return true;
}
}

extern "C" JNIEXPORT void JNICALL
Java_com_flingengine_game_GameNativeActivity_nativeSetFaceBitmap(JNIEnv* env, jclass, jobject bitmap) {
    if (!bitmap) return;
    AndroidBitmapInfo info{};
    if (AndroidBitmap_getInfo(env, bitmap, &info) != ANDROID_BITMAP_RESULT_SUCCESS ||
        info.format != ANDROID_BITMAP_FORMAT_RGBA_8888 || info.width == 0 || info.height == 0) return;
    void* pixels = nullptr;
    if (AndroidBitmap_lockPixels(env, bitmap, &pixels) != ANDROID_BITMAP_RESULT_SUCCESS || !pixels) return;
    std::vector<uint8_t> rgba(static_cast<size_t>(info.width) * info.height * 4u);
    const auto* source = static_cast<const uint8_t*>(pixels);
    for (uint32_t y = 0; y < info.height; ++y) {
        const uint8_t* row = source + static_cast<size_t>(y) * info.stride;
        uint8_t* target = rgba.data() + static_cast<size_t>(y) * info.width * 4u;
        std::memcpy(target, row, static_cast<size_t>(info.width) * 4u);
    }
    AndroidBitmap_unlockPixels(env, bitmap);
    fling::publishNoobFaceTexture(std::move(rgba), static_cast<int>(info.width), static_cast<int>(info.height));
}

extern "C" JNIEXPORT void JNICALL
Java_com_flingengine_game_GameNativeActivity_nativeSetAvatarAccessory(
        JNIEnv* env, jclass, jfloatArray jVertices, jintArray jIndices, jfloatArray jPlacement) {
    constexpr jsize MAX_VERTICES = 120000;
    constexpr jsize MAX_INDICES = 360000;
    if (!jVertices || !jIndices || !jPlacement) return;
    const jsize vertexCount = env->GetArrayLength(jVertices);
    const jsize indexCount = env->GetArrayLength(jIndices);
    const jsize placementCount = env->GetArrayLength(jPlacement);
    if (vertexCount < 18 || vertexCount % 6 != 0 ||
        vertexCount > MAX_VERTICES * 6 || indexCount < 3 ||
        indexCount > MAX_INDICES || indexCount % 3 != 0 || placementCount != 8) return;

    std::vector<float> vertices(static_cast<size_t>(vertexCount));
    std::vector<jint> rawIndices(static_cast<size_t>(indexCount));
    std::array<float, 8> placement{};
    env->GetFloatArrayRegion(jVertices, 0, vertexCount, vertices.data());
    env->GetIntArrayRegion(jIndices, 0, indexCount, rawIndices.data());
    env->GetFloatArrayRegion(jPlacement, 0, placementCount, placement.data());
    if (env->ExceptionCheck()) { env->ExceptionClear(); return; }

    std::vector<uint32_t> indices;
    indices.reserve(rawIndices.size());
    const uint32_t vertexTotal = static_cast<uint32_t>(vertexCount / 6);
    for (jint index : rawIndices) {
        if (index < 0 || static_cast<uint32_t>(index) >= vertexTotal) return;
        indices.push_back(static_cast<uint32_t>(index));
    }
    for (float value : vertices) if (!std::isfinite(value)) return;
    for (float value : placement) if (!std::isfinite(value)) return;
    placement[0] = std::max(0.f, std::min(5.f, placement[0]));
    placement[1] = std::max(0.1f, std::min(2.5f, placement[1]));
    for (size_t i = 2; i < placement.size(); ++i) {
        const float bound = i < 5 ? 1.5f : 180.f;
        placement[i] = std::max(-bound, std::min(bound, placement[i]));
    }
    fling::publishAvatarAccessoryMesh(std::move(vertices), std::move(indices), placement);
}

extern "C" JNIEXPORT void JNICALL
Java_com_flingengine_game_GameNativeActivity_nativeClearAvatarAccessory(JNIEnv*, jclass) {
    fling::publishAvatarAccessoryMesh({}, {}, {});
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_flingengine_game_GameNativeActivity_nativeSetDefaultAvatar(
        JNIEnv* env, jclass, jfloatArray jVertices, jintArray jIndices) {
    constexpr jsize FLOATS_PER_VERTEX = 10;
    constexpr jsize MAX_VERTICES = 20000;
    constexpr jsize MAX_INDICES = 90000;
    auto reject = [](const char* reason) -> jboolean {
        __android_log_print(ANDROID_LOG_ERROR, "RobadAvatar",
                            "Bacon R6 rejected before GPU publication: %s", reason);
        return JNI_FALSE;
    };
    if (!jVertices || !jIndices) return reject("null vertex/index array");
    const jsize floatCount = env->GetArrayLength(jVertices);
    const jsize indexCount = env->GetArrayLength(jIndices);
    if (floatCount < FLOATS_PER_VERTEX * 3 || floatCount % FLOATS_PER_VERTEX != 0 ||
        floatCount > MAX_VERTICES * FLOATS_PER_VERTEX ||
        indexCount < 3 || indexCount > MAX_INDICES || indexCount % 3 != 0)
        return reject("invalid vertex/index counts");

    std::vector<float> vertices(static_cast<size_t>(floatCount));
    std::vector<jint> rawIndices(static_cast<size_t>(indexCount));
    env->GetFloatArrayRegion(jVertices, 0, floatCount, vertices.data());
    env->GetIntArrayRegion(jIndices, 0, indexCount, rawIndices.data());
    if (env->ExceptionCheck()) {
        env->ExceptionClear();
        return reject("JNI array copy failed");
    }

    for (size_t i = 0; i < vertices.size(); i += FLOATS_PER_VERTEX) {
        for (size_t c = 0; c < FLOATS_PER_VERTEX; ++c) {
            float& value = vertices[i + c];
            if (!std::isfinite(value)) return reject("non-finite vertex attribute");
            if (c >= 6) value = std::max(0.f, std::min(1.f, value));
        }
        // A single degenerate/isolated vertex must not discard the whole avatar.
        // Supply a stable up-normal; valid normals are normalized before upload.
        float& nx = vertices[i + 3];
        float& ny = vertices[i + 4];
        float& nz = vertices[i + 5];
        const float normalLength = std::sqrt(nx * nx + ny * ny + nz * nz);
        if (!std::isfinite(normalLength)) return reject("non-finite vertex normal");
        if (normalLength < 0.0001f) {
            nx = 0.f; ny = 1.f; nz = 0.f;
        } else {
            nx /= normalLength; ny /= normalLength; nz /= normalLength;
        }
    }

    const uint32_t vertexCount = static_cast<uint32_t>(floatCount / FLOATS_PER_VERTEX);
    std::vector<uint32_t> indices;
    indices.reserve(rawIndices.size());
    for (jint index : rawIndices) {
        if (index < 0 || static_cast<uint32_t>(index) >= vertexCount)
            return reject("index references a missing vertex");
        indices.push_back(static_cast<uint32_t>(index));
    }
    const size_t publishedVertices = vertices.size() / FLOATS_PER_VERTEX;
    const size_t publishedTriangles = indices.size() / 3;
    fling::publishDefaultAvatarMesh(std::move(vertices), std::move(indices));
    __android_log_print(ANDROID_LOG_INFO, "RobadAvatar",
                        "Bacon R6 published to renderer: %zu vertices, %zu triangles.",
                        publishedVertices, publishedTriangles);
    return JNI_TRUE;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_flingengine_game_GameNativeActivity_nativeSetDefaultAvatarParts(
        JNIEnv* env, jclass, jobjectArray jPartVertices, jobjectArray jPartIndices, jfloatArray jPivots) {
    constexpr jsize PART_COUNT = 7;
    constexpr jsize STRIDE = 10;
    constexpr jsize MAX_VERTICES = 20000, MAX_INDICES = 90000;
    auto reject = [](const char* reason) -> jboolean {
        __android_log_print(ANDROID_LOG_ERROR, "RobadAvatar", "Bacon R6 articulated mesh rejected: %s", reason);
        return JNI_FALSE;
    };
    if (!jPartVertices || !jPartIndices || !jPivots ||
        env->GetArrayLength(jPartVertices) != PART_COUNT ||
        env->GetArrayLength(jPartIndices) != PART_COUNT ||
        env->GetArrayLength(jPivots) != 50)
        return reject("expected seven part arrays, 21 joint positions, 28 joint frame values and one normalization scale");

    std::array<std::vector<float>, 7> vertices;
    std::array<std::vector<uint32_t>, 7> indices;
    std::array<float, 50> pivots{};
    env->GetFloatArrayRegion(jPivots, 0, 50, pivots.data());
    if (env->ExceptionCheck()) { env->ExceptionClear(); return reject("pivot array copy failed"); }
    for (float value : pivots) if (!std::isfinite(value)) return reject("non-finite joint pivot or scale");
    if (pivots[49] <= 0.0001f || pivots[49] >= 2.f) return reject("invalid Roblox R6 stud-to-avatar conversion scale");

    size_t totalVertices = 0, totalIndices = 0;
    for (jsize part = 0; part < PART_COUNT; ++part) {
        auto jV = static_cast<jfloatArray>(env->GetObjectArrayElement(jPartVertices, part));
        auto jI = static_cast<jintArray>(env->GetObjectArrayElement(jPartIndices, part));
        if (!jV || !jI) {
            if (jV) env->DeleteLocalRef(jV);
            if (jI) env->DeleteLocalRef(jI);
            return reject("null mesh part array");
        }
        const jsize floatCount = env->GetArrayLength(jV), indexCount = env->GetArrayLength(jI);
        if (floatCount < STRIDE * 3 || floatCount % STRIDE != 0 || indexCount < 3 ||
            indexCount % 3 != 0 || floatCount > MAX_VERTICES * STRIDE || indexCount > MAX_INDICES) {
            env->DeleteLocalRef(jV); env->DeleteLocalRef(jI);
            return reject("invalid articulated part vertex/index count");
        }
        const size_t count = static_cast<size_t>(floatCount / STRIDE);
        totalVertices += count; totalIndices += static_cast<size_t>(indexCount);
        if (totalVertices > MAX_VERTICES || totalIndices > MAX_INDICES) {
            env->DeleteLocalRef(jV); env->DeleteLocalRef(jI);
            return reject("combined Bacon mesh exceeds renderer limits");
        }
        vertices[part].resize(static_cast<size_t>(floatCount));
        std::vector<jint> raw(static_cast<size_t>(indexCount));
        env->GetFloatArrayRegion(jV, 0, floatCount, vertices[part].data());
        env->GetIntArrayRegion(jI, 0, indexCount, raw.data());
        env->DeleteLocalRef(jV); env->DeleteLocalRef(jI);
        if (env->ExceptionCheck()) { env->ExceptionClear(); return reject("part array copy failed"); }
        for (size_t i = 0; i < vertices[part].size(); i += STRIDE) {
            for (size_t c = 0; c < STRIDE; ++c) {
                float& v = vertices[part][i + c];
                if (!std::isfinite(v)) return reject("non-finite part vertex");
                if (c >= 6) v = std::max(0.f, std::min(1.f, v));
            }
            float& nx = vertices[part][i + 3];
            float& ny = vertices[part][i + 4];
            float& nz = vertices[part][i + 5];
            const float n = std::sqrt(nx * nx + ny * ny + nz * nz);
            if (!std::isfinite(n)) return reject("non-finite part normal");
            if (n < 0.0001f) { nx = 0.f; ny = 1.f; nz = 0.f; }
            else { nx /= n; ny /= n; nz /= n; }
        }
        indices[part].reserve(raw.size());
        for (jint index : raw) {
            if (index < 0 || static_cast<size_t>(index) >= count)
                return reject("part index references a missing vertex");
            indices[part].push_back(static_cast<uint32_t>(index));
        }
    }
    fling::publishDefaultAvatarParts(std::move(vertices), std::move(indices), pivots);
    __android_log_print(ANDROID_LOG_INFO, "RobadAvatar",
                        "Bacon R6 articulated parts published: %zu vertices, %zu triangles, 7 parts.",
                        totalVertices, totalIndices / 3);
    return JNI_TRUE;
}

extern "C" JNIEXPORT void JNICALL
Java_com_flingengine_game_GameNativeActivity_nativeClearDefaultAvatar(JNIEnv*, jclass) {
    fling::publishDefaultAvatarMesh({}, {});
}

extern "C" JNIEXPORT void JNICALL
Java_com_flingengine_game_GameNativeActivity_nativeRequestAvatarThumbnail(
        JNIEnv* env, jclass, jstring jUsername, jint shirtColorArgb, jstring jCacheKey) {
    if (!jUsername || !jCacheKey) return;
    const char* usernameChars = env->GetStringUTFChars(jUsername, nullptr);
    if (!usernameChars) return;
    std::string username(usernameChars);
    env->ReleaseStringUTFChars(jUsername, usernameChars);
    const char* cacheChars = env->GetStringUTFChars(jCacheKey, nullptr);
    if (!cacheChars) return;
    std::string cacheKey(cacheChars);
    env->ReleaseStringUTFChars(jCacheKey, cacheChars);

    if (username.size() < 3 || username.size() > 16 || cacheKey.empty() || cacheKey.size() > 220) return;
    for (unsigned char value : username) {
        if (!(std::isalnum(value) || value == '_')) return;
    }
    for (unsigned char value : cacheKey) {
        if (value < 0x20 || value == '|') return;
    }

    fling::AvatarThumbnailRequest request;
    request.username = std::move(username);
    request.cacheKey = std::move(cacheKey);
    request.shirtColorArgb = static_cast<uint32_t>(shirtColorArgb);
    fling::enqueueAvatarThumbnailRequest(request);
}

extern "C" JNIEXPORT void JNICALL
Java_com_flingengine_game_GameNativeActivity_nativeSendChat(JNIEnv* env, jclass, jstring jMessage) {
    if (!jMessage) return;
    const char* chars = env->GetStringUTFChars(jMessage, nullptr);
    if (!chars) return;
    std::string message(chars);
    env->ReleaseStringUTFChars(jMessage, chars);

    std::string clean;
    clean.reserve(std::min<size_t>(message.size(), 240));
    for (unsigned char c : message) {
        if (c == '|' || c == '\r' || c == '\n' || c < 0x20) continue;
        clean.push_back(static_cast<char>(c));
        if (clean.size() >= 240) break;
    }
    if (clean.empty()) return;

    std::lock_guard<std::mutex> lock(fling::g_gameChatMutex);
    if (fling::g_gameChatClient && fling::g_gameChatClient->isConnected()) {
        fling::g_gameChatClient->send({fling::proto::MsgType::ChatMessage, clean});
    }
}


extern "C" JNIEXPORT void JNICALL
Java_com_flingengine_game_GameNativeActivity_nativeMurderVote(JNIEnv* env, jclass, jstring jMapId) {
    if (!jMapId) return;
    const char* chars = env->GetStringUTFChars(jMapId, nullptr);
    if (!chars) return;
    const std::string mapId(chars);
    env->ReleaseStringUTFChars(jMapId, chars);
    if (mapId != "grand-hotel" && mapId != "moonlit-mansion" && mapId != "neon-plaza") return;

    std::lock_guard<std::mutex> lock(fling::g_gameChatMutex);
    if (fling::g_offlineGameChatMode) {
        if (fling::g_offlineMurderCommands.size() < 16) {
            fling::g_offlineMurderCommands.push_back(
                    {fling::OfflineMurderCommandType::VoteMap, mapId});
        }
    } else if (fling::g_gameChatClient && fling::g_gameChatClient->isConnected()) {
        fling::g_gameChatClient->send({fling::proto::MsgType::MurderVote, mapId});
    }
}

extern "C" JNIEXPORT void JNICALL
Java_com_flingengine_game_GameNativeActivity_nativePlayEmote(JNIEnv*, jclass, jint emoteId) {
    if (emoteId < 1 || emoteId > 5) return;
    std::lock_guard<std::mutex> lock(fling::g_gameChatMutex);
    fling::g_pendingEmoteId = static_cast<int>(emoteId);
}

extern "C" JNIEXPORT void JNICALL
Java_com_flingengine_game_GameNativeActivity_nativeMurderAction(JNIEnv*, jclass) {
    std::lock_guard<std::mutex> lock(fling::g_gameChatMutex);
    fling::g_murderToolAttackQueued = true;
    if (fling::g_offlineGameChatMode) {
        if (fling::g_offlineMurderCommands.size() < 16) {
            fling::g_offlineMurderCommands.push_back(
                    {fling::OfflineMurderCommandType::Action, ""});
        }
    } else if (fling::g_gameChatClient && fling::g_gameChatClient->isConnected()) {
        fling::g_gameChatClient->send({fling::proto::MsgType::MurderAction, "tag"});
    }
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_flingengine_game_GameNativeActivity_nativeIsDefaultAvatarReady(JNIEnv*, jclass) {
    return fling::isDefaultAvatarGpuReady() ? JNI_TRUE : JNI_FALSE;
}

extern "C" JNIEXPORT jstring JNICALL
Java_com_flingengine_game_GameNativeActivity_nativeGetDefaultAvatarError(JNIEnv* env, jclass) {
    const std::string error = fling::getDefaultAvatarGpuError();
    return env->NewStringUTF(error.c_str());
}

// Bind the readiness methods explicitly. NativeActivity's native loader alone does
// not reliably associate its dlopen handle with this Java Activity class loader.
extern "C" JNIEXPORT jint JNICALL JNI_OnLoad(JavaVM* vm, void*) {
    JNIEnv* env = nullptr;
    if (vm->GetEnv(reinterpret_cast<void**>(&env), JNI_VERSION_1_6) != JNI_OK || !env) {
        return JNI_ERR;
    }

    jclass activity = env->FindClass("com/flingengine/game/GameNativeActivity");
    if (!activity) {
        if (env->ExceptionCheck()) env->ExceptionClear();
        __android_log_print(ANDROID_LOG_ERROR, "RobadAvatar",
                            "JNI_OnLoad: no se encontró GameNativeActivity para registrar el estado de Bacon R6.");
        return JNI_ERR;
    }

    const JNINativeMethod methods[] = {
        {const_cast<char*>("nativeIsDefaultAvatarReady"),
         const_cast<char*>("()Z"),
         reinterpret_cast<void*>(Java_com_flingengine_game_GameNativeActivity_nativeIsDefaultAvatarReady)},
        {const_cast<char*>("nativeGetDefaultAvatarError"),
         const_cast<char*>("()Ljava/lang/String;"),
         reinterpret_cast<void*>(Java_com_flingengine_game_GameNativeActivity_nativeGetDefaultAvatarError)}
    };

    const jint result = env->RegisterNatives(
            activity, methods, static_cast<jint>(sizeof(methods) / sizeof(methods[0])));
    env->DeleteLocalRef(activity);
    if (result != JNI_OK) {
        if (env->ExceptionCheck()) env->ExceptionClear();
        __android_log_print(ANDROID_LOG_ERROR, "RobadAvatar",
                            "JNI_OnLoad: RegisterNatives falló para Bacon R6 (code=%d).", result);
        return JNI_ERR;
    }

    __android_log_print(ANDROID_LOG_INFO, "RobadAvatar",
                        "JNI_OnLoad: estado de Bacon R6 registrado correctamente.");
    return JNI_VERSION_1_6;
}
