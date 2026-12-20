// JNI bridge for native gameplay chat and the avatar face texture.
#include <jni.h>
#include <android/bitmap.h>
#include <vector>
#include <cstdint>
#include <cstring>
#include <mutex>
#include <algorithm>
#include <utility>
#include "NetClient.h"
#include "../engine/FaceTextureBridge.h"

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
std::mutex g_gameChatMutex;
NetClient* g_gameChatClient = nullptr;
}

void setActiveGameChatClient(NetClient* client) {
    std::lock_guard<std::mutex> lock(g_gameChatMutex);
    g_gameChatClient = client;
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
    if (fling::g_gameChatClient && fling::g_gameChatClient->isConnected()) {
        fling::g_gameChatClient->send({fling::proto::MsgType::MurderVote, mapId});
    }
}

extern "C" JNIEXPORT void JNICALL
Java_com_flingengine_game_GameNativeActivity_nativeMurderAction(JNIEnv*, jclass) {
    std::lock_guard<std::mutex> lock(fling::g_gameChatMutex);
    if (fling::g_gameChatClient && fling::g_gameChatClient->isConnected()) {
        fling::g_gameChatClient->send({fling::proto::MsgType::MurderAction, "tag"});
    }
}
