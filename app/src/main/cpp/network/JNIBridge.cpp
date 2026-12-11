// Thread-safe bridge between Java UI callbacks and the native TCP client.
#include <jni.h>
#include <memory>
#include <mutex>
#include "NetClient.h"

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
