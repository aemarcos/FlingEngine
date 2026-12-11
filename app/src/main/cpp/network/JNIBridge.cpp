// Thread-safe bridge between Java UI callbacks and the native TCP client.
#include <jni.h>
#include <android/bitmap.h>
#include <vector>
#include <cstdint>
#include <cstring>
#include <memory>
#include <mutex>
#include <algorithm>
#include <utility>
#include "NetClient.h"
#include "../engine/FaceTextureBridge.h"

using namespace fling;

namespace {
std::unique_ptr<NetClient> g_bridgeClient;
std::mutex g_bridgeMutex;
}

extern "C" {

JNIEXPORT jboolean JNICALL
Java_com_flingengine_game_NetBridge_nativeConnect(JNIEnv* env, jobject, jstring jHost, jint port) {
    if (!jHost || port < 1 || port > 65535) return JNI_FALSE;
    const char* hostChars = env->GetStringUTFChars(jHost, nullptr);
    if (!hostChars) return JNI_FALSE;
    std::string host(hostChars);
    env->ReleaseStringUTFChars(jHost, hostChars);

    auto candidate = std::make_unique<NetClient>();
    std::string error;
    const bool ok = candidate->connectToServer(host, static_cast<int>(port), error);
    {
        std::lock_guard<std::mutex> lock(g_bridgeMutex);
        g_bridgeClient = ok ? std::move(candidate) : nullptr;
    }
    return ok ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT jboolean JNICALL
Java_com_flingengine_game_NetBridge_nativeIsConnected(JNIEnv*, jobject) {
    std::lock_guard<std::mutex> lock(g_bridgeMutex);
    return (g_bridgeClient && g_bridgeClient->isConnected()) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT void JNICALL
Java_com_flingengine_game_NetBridge_nativeRegister(JNIEnv* env, jobject, jstring jUser, jstring jPass) {
    if (!jUser || !jPass) return;
    const char* u = env->GetStringUTFChars(jUser, nullptr);
    const char* p = env->GetStringUTFChars(jPass, nullptr);
    if (!u || !p) {
        if (u) env->ReleaseStringUTFChars(jUser, u);
        if (p) env->ReleaseStringUTFChars(jPass, p);
        return;
    }
    std::string payload = std::string(u) + "|" + p;
    env->ReleaseStringUTFChars(jUser, u);
    env->ReleaseStringUTFChars(jPass, p);
    std::lock_guard<std::mutex> lock(g_bridgeMutex);
    if (g_bridgeClient) g_bridgeClient->send({proto::MsgType::Register, payload});
}

JNIEXPORT void JNICALL
Java_com_flingengine_game_NetBridge_nativeLogin(JNIEnv* env, jobject, jstring jUser, jstring jPass) {
    if (!jUser || !jPass) return;
    const char* u = env->GetStringUTFChars(jUser, nullptr);
    const char* p = env->GetStringUTFChars(jPass, nullptr);
    if (!u || !p) {
        if (u) env->ReleaseStringUTFChars(jUser, u);
        if (p) env->ReleaseStringUTFChars(jPass, p);
        return;
    }
    std::string payload = std::string(u) + "|" + p;
    env->ReleaseStringUTFChars(jUser, u);
    env->ReleaseStringUTFChars(jPass, p);
    std::lock_guard<std::mutex> lock(g_bridgeMutex);
    if (g_bridgeClient) g_bridgeClient->send({proto::MsgType::Login, payload});
}

JNIEXPORT void JNICALL
Java_com_flingengine_game_NetBridge_nativeRequestGameList(JNIEnv*, jobject) {
    std::lock_guard<std::mutex> lock(g_bridgeMutex);
    if (g_bridgeClient) g_bridgeClient->send({proto::MsgType::GameListRequest, ""});
}

JNIEXPORT jstring JNICALL
Java_com_flingengine_game_NetBridge_nativePollEvent(JNIEnv* env, jobject) {
    std::lock_guard<std::mutex> lock(g_bridgeMutex);
    if (!g_bridgeClient) return nullptr;
    proto::Message msg;
    if (!g_bridgeClient->popOne(msg)) return nullptr;
    std::string encoded = std::to_string(static_cast<int>(msg.type)) + "|" + msg.payload;
    return env->NewStringUTF(encoded.c_str());
}

JNIEXPORT void JNICALL
Java_com_flingengine_game_NetBridge_nativeDisconnect(JNIEnv*, jobject) {
    std::lock_guard<std::mutex> lock(g_bridgeMutex);
    g_bridgeClient.reset();
}

} // extern "C"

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
