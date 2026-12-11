// Bridges Java (MainActivity's login + published-games screen) to the same
// NetClient/Protocol code the native game engine uses, so there's exactly one
// networking implementation, not a duplicated Java one.
#include <jni.h>
#include <memory>
#include "NetClient.h"

using namespace fling;

namespace {
std::unique_ptr<NetClient> g_bridgeClient;
}

extern "C" {

JNIEXPORT jboolean JNICALL
Java_com_flingengine_game_NetBridge_nativeConnect(JNIEnv* env, jobject, jstring jHost, jint port) {
    const char* hostChars = env->GetStringUTFChars(jHost, nullptr);
    std::string host(hostChars);
    env->ReleaseStringUTFChars(jHost, hostChars);

    g_bridgeClient = std::make_unique<NetClient>();
    std::string err;
    bool ok = g_bridgeClient->connectToServer(host, port, err);
    return ok ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT void JNICALL
Java_com_flingengine_game_NetBridge_nativeRegister(JNIEnv* env, jobject, jstring jUser, jstring jPass) {
    if (!g_bridgeClient) return;
    const char* u = env->GetStringUTFChars(jUser, nullptr);
    const char* p = env->GetStringUTFChars(jPass, nullptr);
    g_bridgeClient->send({proto::MsgType::Register, std::string(u) + "|" + p});
    env->ReleaseStringUTFChars(jUser, u);
    env->ReleaseStringUTFChars(jPass, p);
}

JNIEXPORT void JNICALL
Java_com_flingengine_game_NetBridge_nativeLogin(JNIEnv* env, jobject, jstring jUser, jstring jPass) {
    if (!g_bridgeClient) return;
    const char* u = env->GetStringUTFChars(jUser, nullptr);
    const char* p = env->GetStringUTFChars(jPass, nullptr);
    g_bridgeClient->send({proto::MsgType::Login, std::string(u) + "|" + p});
    env->ReleaseStringUTFChars(jUser, u);
    env->ReleaseStringUTFChars(jPass, p);
}

JNIEXPORT void JNICALL
Java_com_flingengine_game_NetBridge_nativeRequestGameList(JNIEnv*, jobject) {
    if (!g_bridgeClient) return;
    g_bridgeClient->send({proto::MsgType::GameListRequest, ""});
}

// Called from Java on a short timer (e.g. every 100ms) while on the login/menu
// screen. Returns "type|payload" for the oldest pending message, or null if
// there is none yet.
JNIEXPORT jstring JNICALL
Java_com_flingengine_game_NetBridge_nativePollEvent(JNIEnv* env, jobject) {
    if (!g_bridgeClient) return nullptr;
    proto::Message msg;
    if (!g_bridgeClient->popOne(msg)) return nullptr;
    std::string encoded = std::to_string(static_cast<int>(msg.type)) + "|" + msg.payload;
    return env->NewStringUTF(encoded.c_str());
}

JNIEXPORT void JNICALL
Java_com_flingengine_game_NetBridge_nativeDisconnect(JNIEnv*, jobject) {
    g_bridgeClient.reset();
}

} // extern "C"
