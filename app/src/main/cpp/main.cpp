#include <android_native_app_glue.h>
#include <android/log.h>
#include <jni.h>
#include <chrono>
#include <algorithm>
#include <cmath>
#include <cstddef>

#include "engine/Renderer.h"
#include "engine/Camera.h"
#include "physics/PhysicsWorld.h"
#include "physics/FlingSystem.h"
#include "character/Character.h"
#include "network/NetClient.h"

#define LOG_TAG "FlingMain"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)

using namespace fling;

namespace {

struct GameState {
    Renderer renderer;
    Camera camera;
    PhysicsWorld world;
    FlingSystem flingSystem;
    Character player;
    NetClient net;

    bool rendererReady = false;
    bool jumpQueued = false;
    float moveX = 0.f, moveZ = 0.f; // held virtual joystick input, [-1, 1]
};

struct IntentExtras {
    std::string gameId;
    std::string serverHost = "127.0.0.1";
    std::string playerName;
    int serverPort = 7777;
};

// MainActivity (the login/game-list screen) launches android.app.NativeActivity
// with these extras in its Intent. We read them here with plain JNI calls,
// since a NativeActivity has no onCreate() of its own to catch them in Java.
IntentExtras readIntentExtras(android_app* app) {
    IntentExtras extras;
    JavaVM* vm = app->activity->vm;
    JNIEnv* env = nullptr;
    if (vm->AttachCurrentThread(&env, nullptr) != JNI_OK || env == nullptr) {
        return extras; // fall back to defaults if something goes wrong
    }

    jobject activity = app->activity->clazz;
    jclass activityClass = env->GetObjectClass(activity);
    jmethodID getIntentMethod = env->GetMethodID(activityClass, "getIntent", "()Landroid/content/Intent;");
    jobject intent = env->CallObjectMethod(activity, getIntentMethod);
    jclass intentClass = env->GetObjectClass(intent);
    jmethodID getStringExtraMethod = env->GetMethodID(
        intentClass, "getStringExtra", "(Ljava/lang/String;)Ljava/lang/String;");
    jmethodID getIntExtraMethod = env->GetMethodID(intentClass, "getIntExtra", "(Ljava/lang/String;I)I");

    auto readString = [&](const char* key) -> std::string {
        jstring jkey = env->NewStringUTF(key);
        auto jvalue = static_cast<jstring>(env->CallObjectMethod(intent, getStringExtraMethod, jkey));
        env->DeleteLocalRef(jkey);
        if (!jvalue) return "";
        const char* chars = env->GetStringUTFChars(jvalue, nullptr);
        std::string result(chars);
        env->ReleaseStringUTFChars(jvalue, chars);
        env->DeleteLocalRef(jvalue);
        return result;
    };

    std::string gameId = readString("game_id");
    std::string host = readString("server_host");
    std::string playerName = readString("player_name");

    jstring jportKey = env->NewStringUTF("server_port");
    jint port = env->CallIntMethod(intent, getIntExtraMethod, jportKey, 7777);
    env->DeleteLocalRef(jportKey);

    if (!gameId.empty()) extras.gameId = gameId;
    if (!host.empty()) extras.serverHost = host;
    if (!playerName.empty()) extras.playerName = playerName;
    extras.serverPort = port;

    vm->DetachCurrentThread();
    return extras;
}

void setupWorld(PhysicsWorld& world) {
    Block ground; // thin floor slab purely for visual reference
    ground.id = "ground";
    ground.center = {0.f, -0.25f, 0.f};
    ground.halfExtents = {50.f, 0.25f, 50.f};
    world.addBlock(ground);

    Block flingPad;
    flingPad.id = "fling_pad_1";
    flingPad.center = {5.f, 0.5f, 0.f};
    flingPad.halfExtents = {0.5f, 0.5f, 0.5f};
    flingPad.crazyCollision = true;
    flingPad.flingForceMultiplier = 2.0f;
    world.addBlock(flingPad);
}

void handleNetMessages(GameState& gs) {
    gs.net.pollReceived([&gs](const proto::Message& msg) {
        switch (msg.type) {
            case proto::MsgType::GameListResponse:
                LOGI("game list from server: %s", msg.payload.c_str());
                break;
            case proto::MsgType::PositionBroadcast:
                // TODO: spawn/update a visual for the other player named in msg.payload.
                break;
            case proto::MsgType::FlingEvent:
                LOGI("another player got Flinged: %s", msg.payload.c_str());
                break;
            default:
                break;
        }
    });
}

int32_t onInput(struct android_app* app, AInputEvent* event) {
    auto* gs = static_cast<GameState*>(app->userData);
    if (AInputEvent_getType(event) != AINPUT_EVENT_TYPE_MOTION || app->window == nullptr) return 0;

    const int action = AMotionEvent_getAction(event);
    const int masked = action & AMOTION_EVENT_ACTION_MASK;
    const int actionIndex = (action & AMOTION_EVENT_ACTION_POINTER_INDEX_MASK) >>
                            AMOTION_EVENT_ACTION_POINTER_INDEX_SHIFT;
    const float screenW = static_cast<float>(ANativeWindow_getWidth(app->window));
    const float screenH = static_cast<float>(ANativeWindow_getHeight(app->window));

    if (masked == AMOTION_EVENT_ACTION_CANCEL) {
        gs->moveX = gs->moveZ = 0.f;
        return 1;
    }

    bool joystickActive = false;
    if (masked == AMOTION_EVENT_ACTION_DOWN || masked == AMOTION_EVENT_ACTION_POINTER_DOWN) {
        if (actionIndex < AMotionEvent_getPointerCount(event)) {
            const float x = AMotionEvent_getX(event, actionIndex);
            const float y = AMotionEvent_getY(event, actionIndex);
            // Right-bottom circular button is a one-shot jump action.
            if (x > screenW * 0.62f && y > screenH * 0.56f) gs->jumpQueued = true;
        }
    }

    // Recompute the joystick from all fingers still held. This keeps movement
    // active between motion events and allows a second finger to press Jump.
    const size_t pointerCount = AMotionEvent_getPointerCount(event);
    for (size_t i = 0; i < pointerCount; ++i) {
        if ((masked == AMOTION_EVENT_ACTION_UP || masked == AMOTION_EVENT_ACTION_POINTER_UP) &&
            static_cast<int>(i) == actionIndex) continue;

        const float x = AMotionEvent_getX(event, static_cast<size_t>(i));
        const float y = AMotionEvent_getY(event, static_cast<size_t>(i));
        // The virtual stick occupies the lower-left part of the screen.
        if (x < screenW * 0.46f && y > screenH * 0.45f) {
            const float centerX = screenW * 0.18f;
            const float centerY = screenH * 0.80f;
            const float radius = std::max(1.f, std::min(screenW, screenH) * 0.16f);
            float dx = (x - centerX) / radius;
            float dz = (y - centerY) / radius;
            const float length = std::sqrt(dx * dx + dz * dz);
            if (length > 1.f) { dx /= length; dz /= length; }
            gs->moveX = dx;
            gs->moveZ = dz;
            joystickActive = true;
            break;
        }
    }

    if (!joystickActive) gs->moveX = gs->moveZ = 0.f;
    return 1;
}

void onAppCmd(struct android_app* app, int32_t cmd) {
    auto* gs = static_cast<GameState*>(app->userData);
    switch (cmd) {
        case APP_CMD_INIT_WINDOW:
            if (app->window != nullptr) {
                gs->rendererReady = gs->renderer.init(app->window);
            }
            break;
        case APP_CMD_TERM_WINDOW:
            gs->renderer.shutdown();
            gs->rendererReady = false;
            break;
        case APP_CMD_WINDOW_RESIZED:
            gs->renderer.resize(app->window);
            break;
        default:
            break;
    }
}

} // namespace

void android_main(struct android_app* app) {
    GameState gs;
    app->userData = &gs;
    app->onAppCmd = onAppCmd;
    app->onInputEvent = onInput;

    setupWorld(gs.world);
    gs.player.body.position = {0.f, 0.85f, 0.f};

    IntentExtras extras = readIntentExtras(app);
    gs.player.playerName = extras.playerName;
    LOGI("starting game '%s' as '%s', server %s:%d",
         extras.gameId.c_str(), extras.playerName.c_str(),
         extras.serverHost.c_str(), extras.serverPort);

    std::string netErr;
    if (gs.net.connectToServer(extras.serverHost, extras.serverPort, netErr)) {
        gs.net.send({proto::MsgType::GameListRequest, ""});
    } else {
        LOGI("could not connect to server: %s", netErr.c_str());
    }

    auto lastTime = std::chrono::steady_clock::now();

    while (true) {
        int events;
        android_poll_source* source;
        while (ALooper_pollOnce(gs.rendererReady ? 0 : -1, nullptr, &events,
                                reinterpret_cast<void**>(&source)) >= 0) {
            if (source) source->process(app, source);
            if (app->destroyRequested) {
                gs.net.disconnect();
                return;
            }
        }

        auto now = std::chrono::steady_clock::now();
        float dt = std::chrono::duration<float>(now - lastTime).count();
        dt = std::min(dt, 1.f / 20.f); // clamp so a hitch doesn't blow up physics
        lastTime = now;

        handleNetMessages(gs);

        gs.player.applyMoveInput({gs.moveX, 0.f, gs.moveZ}, dt);
        if (gs.jumpQueued) {
            gs.player.tryJump(gs.world);
            gs.jumpQueued = false;
        }
        gs.player.update(gs.flingSystem, gs.world, dt);

        if (gs.net.isConnected()) {
            char buf[128];
            snprintf(buf, sizeof(buf), "%.3f,%.3f,%.3f,0.0",
                     gs.player.body.position.x, gs.player.body.position.y, gs.player.body.position.z);
            gs.net.send({proto::MsgType::PositionUpdate, buf});
        }

        if (gs.rendererReady) {
            gs.renderer.renderFrame(gs.world, gs.player, gs.camera, gs.moveX, gs.moveZ);
        }
    }
}
