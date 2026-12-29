#include <android_native_app_glue.h>
#include <android/log.h>
#include <jni.h>
#include <chrono>
#include <algorithm>
#include <atomic>
#include <array>
#include <thread>
#include <cmath>
#include <exception>
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <sstream>
#include <string>
#include <unordered_map>
#include <vector>

#include "engine/Renderer.h"
#include "engine/Camera.h"
#include "physics/PhysicsWorld.h"
#include "physics/FlingSystem.h"
#include "character/Character.h"
#include "physics/CharacterCollision.h"
#include "network/NetClient.h"
#include "network/GameChatBridge.h"
#include "engine/AvatarAccessoryBridge.h"

#define LOG_TAG "FlingMain"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)
#define LOGW(...) __android_log_print(ANDROID_LOG_WARN, LOG_TAG, __VA_ARGS__)

using namespace fling;

namespace {

constexpr float SERVER_RESPONSE_TIMEOUT_SECONDS = 50.0f;
std::atomic<bool> g_regenerateRequested{false};

enum class OfflineMurderPhase { None, Lobby, Vote, Playing, Results };
enum class OfflineMurderRole { Innocent, Sheriff, Killer };

struct OfflineMurderState {
    bool active = false;
    OfflineMurderPhase phase = OfflineMurderPhase::None;
    OfflineMurderRole playerRole = OfflineMurderRole::Innocent;
    bool playerAlive = true;
    bool killerIsPlayer = false;
    bool sheriffIsPlayer = false;
    int killerBotIndex = -1;
    int sheriffBotIndex = -1;
    int mapIndex = 0;
    int votes[3]{0, 0, 0};
    int playerVote = -1;
    float phaseTimer = 0.f;
    float playerActionCooldown = 0.f;
    float playerLobbyTeleportTimer = 0.f;
    float playerAimYaw = 0.f;
    float uiRefreshTimer = 0.f;
    uint32_t randomState = 0x4D595354u;
    std::string event = "Preparando la partida local.";
};

struct OfflineBot {
    size_t characterIndex = 0;
    FlingSystem physics;
    Vec3 moveDirection{};
    Vec3 wanderTarget{};
    float thinkTimer = 0.f;
    float chatTimer = 0.f;
    float actionCooldown = 0.f;
    float wanderTimer = 0.f;
    float aimSkill = 0.50f;
    uint32_t randomState = 1u;
    OfflineMurderRole role = OfflineMurderRole::Innocent;
    bool alive = true;
};

enum class ChristmasStoryStage {
    Inactive,
    SantaArrival,
    GiftsFalling,
    PlayerReaction,
    Collecting,
    Delivering,
    GiftReturn,
    SantaThanks,
    Complete
};

struct GameState {
    Renderer renderer;
    Camera camera;
    PhysicsWorld world;
    FlingSystem flingSystem;
    Character player;
    NetClient net;
    std::vector<Character> remotePlayers;
    std::unordered_map<std::string, size_t> remoteIndices;
    std::vector<OfflineBot> offlineBots;
    OfflineMurderState offlineMurder;
    std::array<bool, 10> christmasGiftFound{};
    int christmasGiftsCollected = 0;
    float christmasEventElapsed = 0.f;
    ChristmasStoryStage christmasStoryStage = ChristmasStoryStage::Inactive;
    float christmasStoryStageTimer = 0.f;
    Vec3 christmasCameraFocus{};
    bool christmasCameraFocusActive = false;
    Camera christmasSavedCamera;
    Vec3 christmasDeliveryStart{};
    int christmasHudLastPublished = -1;
    int flingFanCurrentClass = 0;
    int flingFanCheckpointClass = 0;
    int flingFanLastPublishedClass = -1;

    bool rendererReady = false;
    bool worldLoaded = false;
    bool offlineMode = false;
    bool lanMode = false;
    bool lanServerErrorReported = false;
    bool connectionHandled = false;
    int graphicsQuality = 0;
    std::atomic<bool> cancelConnection{false};
    std::atomic<bool> connectionFinished{false};
    std::atomic<bool> connectionSucceeded{false};
    std::thread connectionThread;
    std::string connectionError;
    bool nativeSocketConnected = false;
    bool walkingSoundPlaying = false;
    bool loginReceived = false;
    bool loginRequestPending = false;
    bool worldRequestPending = false;
    bool worldTransferStarted = false;
    bool worldLoadFailed = false;
    int loginRetryCount = 0;
    int worldRequestRetryCount = 0;
    float loginRetryTimer = 0.f;
    float worldRequestRetryTimer = 0.f;
    float serverResponseElapsedSeconds = 0.f;
    std::string loginPayload;
    bool jumpQueued = false;
    bool resetQueued = false;
    float moveX = 0.f, moveZ = 0.f;
    int32_t cameraPointerId = -1;
    float cameraLastX = 0.f, cameraLastY = 0.f;
    int32_t murderTouchPointerId = -1;
    float murderTouchStartX = 0.f, murderTouchStartY = 0.f;
    bool murderTouchMoved = false;
    bool murderTouchActionQueued = false;
    float murderTouchAimYaw = 0.f;
    float murderTouchAimPitch = 0.f;
    bool murderOnlineCanAct = false;
    bool murderOnlineSheriff = false;
    Vec3 sheriffShotFrom{};
    Vec3 sheriffShotTo{};
    float sheriffShotTimer = 0.f;
    int flingTutorialStep = -1;
    float networkSendTimer = 0.f;
    AnimState previousAnimState = AnimState::Normal;
    std::string gameId;
    std::string serverInstanceId = "default";
    Vec3 spawnPosition{0.f, 0.90f, 0.f};
};

void createOfflineBots(GameState& gs);
void updateOfflineBots(GameState& gs, float dt, android_app* app);
void initializeOfflineMurder(GameState& gs, android_app* app);
void processOfflineMurderCommands(GameState& gs, android_app* app);
void updateOfflineMurder(GameState& gs, float dt, android_app* app);

struct IntentExtras {
    std::string gameId;
    std::string serverHost = "127.0.0.1";
    std::string playerName;
    std::string playerPassword;
    std::string serverInstanceId = "default";
    int serverPort = 7777;
    int graphicsQuality = 0;
    bool offlineMode = false;
    bool lanMode = false;
};

class ScopedJniEnv {
public:
    explicit ScopedJniEnv(JavaVM* vm) : vm_(vm) {
        if (!vm_) return;
        const jint state = vm_->GetEnv(reinterpret_cast<void**>(&env_), JNI_VERSION_1_6);
        if (state == JNI_OK) return; // android_native_app_glue already attached this thread.
        if (state != JNI_EDETACHED) { env_ = nullptr; return; }
#if defined(__ANDROID__)
        const jint result = vm_->AttachCurrentThread(&env_, nullptr);
#else
        const jint result = vm_->AttachCurrentThread(reinterpret_cast<void**>(&env_), nullptr);
#endif
        if (result == JNI_OK && env_) attachedByUs_ = true;
        else env_ = nullptr;
    }

    ~ScopedJniEnv() {
        // Never detach the NativeActivity glue thread. Only detach threads that
        // this helper itself attached after GetEnv returned JNI_EDETACHED.
        if (attachedByUs_ && vm_) vm_->DetachCurrentThread();
    }

    JNIEnv* get() const { return env_; }

private:
    JavaVM* vm_ = nullptr;
    JNIEnv* env_ = nullptr;
    bool attachedByUs_ = false;
};

void clearJniException(JNIEnv* env) {
    if (env && env->ExceptionCheck()) env->ExceptionClear();
}

void callActivityVoid(android_app* app, const char* methodName) {
    if (!app || !app->activity || !app->activity->vm || !methodName) return;
    ScopedJniEnv scope(app->activity->vm);
    JNIEnv* env = scope.get();
    if (!env) return;

    jobject activity = app->activity->clazz;
    jclass cls = activity ? env->GetObjectClass(activity) : nullptr;
    if (!cls) { clearJniException(env); return; }
    jmethodID method = env->GetMethodID(cls, methodName, "()V");
    if (!method) {
        LOGW("JNI activity callback not found: %s", methodName);
        clearJniException(env);
        env->DeleteLocalRef(cls);
        return;
    }
    env->CallVoidMethod(activity, method);
    if (env->ExceptionCheck()) {
        LOGW("JNI activity callback threw an exception: %s", methodName);
        env->ExceptionDescribe();
        env->ExceptionClear();
    }
    env->DeleteLocalRef(cls);
}

void callActivityString(android_app* app, const char* methodName, const std::string& value) {
    if (!app || !app->activity || !app->activity->vm || !methodName) return;
    ScopedJniEnv scope(app->activity->vm);
    JNIEnv* env = scope.get();
    if (!env) return;

    jobject activity = app->activity->clazz;
    jclass cls = activity ? env->GetObjectClass(activity) : nullptr;
    if (!cls) { clearJniException(env); return; }
    jmethodID method = env->GetMethodID(cls, methodName, "(Ljava/lang/String;)V");
    if (method) {
        jstring text = env->NewStringUTF(value.c_str());
        if (text) {
            env->CallVoidMethod(activity, method, text);
            env->DeleteLocalRef(text);
        }
    }
    clearJniException(env);
    env->DeleteLocalRef(cls);
}

void callActivityAvatarThumbnail(android_app* app, const std::string& cacheKey,
                                  const std::string& username,
                                  const std::vector<uint8_t>& rgba, int width, int height) {
    if (!app || !app->activity || !app->activity->vm) return;
    ScopedJniEnv scope(app->activity->vm);
    JNIEnv* env = scope.get();
    if (!env) return;

    jobject activity = app->activity->clazz;
    jclass cls = activity ? env->GetObjectClass(activity) : nullptr;
    if (!cls) { clearJniException(env); return; }
    jmethodID method = env->GetMethodID(cls, "onAvatarThumbnailReady",
            "(Ljava/lang/String;Ljava/lang/String;[BII)V");
    if (!method) {
        LOGW("JNI activity callback not found: onAvatarThumbnailReady");
        clearJniException(env);
        env->DeleteLocalRef(cls);
        return;
    }

    jstring jCacheKey = env->NewStringUTF(cacheKey.c_str());
    jstring jUsername = env->NewStringUTF(username.c_str());
    const size_t maxBytes = 256u * 320u * 4u;
    const bool validPixels = !rgba.empty() && rgba.size() <= maxBytes &&
            width > 0 && height > 0 && rgba.size() == static_cast<size_t>(width) * height * 4u;
    jbyteArray pixels = env->NewByteArray(validPixels ? static_cast<jsize>(rgba.size()) : 0);
    if (pixels && validPixels) {
        env->SetByteArrayRegion(pixels, 0, static_cast<jsize>(rgba.size()),
                reinterpret_cast<const jbyte*>(rgba.data()));
    }
    if (jCacheKey && jUsername && pixels) {
        env->CallVoidMethod(activity, method, jCacheKey, jUsername, pixels,
                validPixels ? width : 0, validPixels ? height : 0);
    }
    clearJniException(env);
    if (jCacheKey) env->DeleteLocalRef(jCacheKey);
    if (jUsername) env->DeleteLocalRef(jUsername);
    if (pixels) env->DeleteLocalRef(pixels);
    env->DeleteLocalRef(cls);
}

void showJavaChatMessage(android_app* app, const std::string& message) {
    if (!app || !app->activity || !app->activity->vm || message.empty()) return;
    ScopedJniEnv scope(app->activity->vm);
    JNIEnv* env = scope.get();
    if (!env) return;

    jobject activity = app->activity->clazz;
    jclass cls = activity ? env->GetObjectClass(activity) : nullptr;
    if (!cls) { clearJniException(env); return; }
    jmethodID method = env->GetMethodID(cls, "showChatMessage", "(Ljava/lang/String;)V");
    if (method) {
        jstring text = env->NewStringUTF(message.c_str());
        if (text) {
            env->CallVoidMethod(activity, method, text);
            env->DeleteLocalRef(text);
        }
    }
    clearJniException(env);
    env->DeleteLocalRef(cls);
}

IntentExtras readIntentExtras(android_app* app) {
    IntentExtras extras;
    if (!app || !app->activity || !app->activity->vm || !app->activity->clazz) return extras;
    ScopedJniEnv scope(app->activity->vm);
    JNIEnv* env = scope.get();
    if (!env) return extras;

    jobject activity = app->activity->clazz;
    jclass activityClass = env->GetObjectClass(activity);
    if (!activityClass) { clearJniException(env); return extras; }
    jmethodID getIntentMethod = env->GetMethodID(activityClass, "getIntent", "()Landroid/content/Intent;");
    jobject intent = getIntentMethod ? env->CallObjectMethod(activity, getIntentMethod) : nullptr;
    if (env->ExceptionCheck()) { clearJniException(env); intent = nullptr; }
    if (intent) {
        jclass intentClass = env->GetObjectClass(intent);
        if (intentClass) {
            jmethodID getStringExtraMethod = env->GetMethodID(
                intentClass, "getStringExtra", "(Ljava/lang/String;)Ljava/lang/String;");
            jmethodID getIntExtraMethod = env->GetMethodID(intentClass, "getIntExtra", "(Ljava/lang/String;I)I");
            jmethodID getBooleanExtraMethod = env->GetMethodID(intentClass, "getBooleanExtra", "(Ljava/lang/String;Z)Z");
            clearJniException(env);
            auto readString = [&](const char* key) -> std::string {
                if (!getStringExtraMethod) return {};
                jstring jkey = env->NewStringUTF(key);
                if (!jkey) { clearJniException(env); return {}; }
                auto jvalue = static_cast<jstring>(env->CallObjectMethod(intent, getStringExtraMethod, jkey));
                env->DeleteLocalRef(jkey);
                if (env->ExceptionCheck()) { clearJniException(env); return {}; }
                if (!jvalue) return {};
                const char* chars = env->GetStringUTFChars(jvalue, nullptr);
                std::string result = chars ? chars : "";
                if (chars) env->ReleaseStringUTFChars(jvalue, chars);
                env->DeleteLocalRef(jvalue);
                clearJniException(env);
                return result;
            };
            const std::string gameId = readString("game_id");
            const std::string host = readString("server_host");
            const std::string playerName = readString("player_name");
            const std::string playerPassword = readString("player_password");
            const std::string serverInstanceId = readString("server_instance_id");
            if (!gameId.empty()) extras.gameId = gameId;
            if (!host.empty()) extras.serverHost = host;
            if (!playerName.empty()) extras.playerName = playerName;
            if (!playerPassword.empty()) extras.playerPassword = playerPassword;
            if (!serverInstanceId.empty() && serverInstanceId.size() <= 100) {
                extras.serverInstanceId = serverInstanceId;
            }
            if (getIntExtraMethod) {
                jstring key = env->NewStringUTF("server_port");
                if (key) {
                    extras.serverPort = env->CallIntMethod(intent, getIntExtraMethod, key, 7777);
                    env->DeleteLocalRef(key);
                    clearJniException(env);
                }
                key = env->NewStringUTF("graphics_quality");
                if (key) {
                    extras.graphicsQuality = env->CallIntMethod(intent, getIntExtraMethod, key, 0);
                    env->DeleteLocalRef(key);
                    clearJniException(env);
                }
            }
            if (getBooleanExtraMethod) {
                jstring key = env->NewStringUTF("offline_mode");
                if (key) {
                    extras.offlineMode = env->CallBooleanMethod(intent, getBooleanExtraMethod, key, JNI_FALSE) == JNI_TRUE;
                    env->DeleteLocalRef(key);
                    clearJniException(env);
                }
                key = env->NewStringUTF("lan_mode");
                if (key) {
                    extras.lanMode = env->CallBooleanMethod(intent, getBooleanExtraMethod, key, JNI_FALSE) == JNI_TRUE;
                    env->DeleteLocalRef(key);
                    clearJniException(env);
                }
            }
            extras.graphicsQuality = std::max(0, std::min(2, extras.graphicsQuality));
            env->DeleteLocalRef(intentClass);
        }
        env->DeleteLocalRef(intent);
    }
    env->DeleteLocalRef(activityClass);
    return extras;
}

void addBlock(PhysicsWorld& world, const char* id, const Vec3& center, const Vec3& half,
              const Vec3& color, bool collidable = true,
              PrimitiveShape shape = PrimitiveShape::Box,
              WorldMaterial material = WorldMaterial::Solid) {
    Block block;
    block.id = id;
    block.center = center;
    block.halfExtents = half;
    block.color = color;
    block.collidable = collidable;
    block.crazyCollision = false;
    block.flingForceMultiplier = 1.f;
    block.shape = shape;
    block.material = material;
    world.addBlock(block);
}

void setupWorld(PhysicsWorld& world) {
    // A broad green base gives the camera a real playground instead of an empty void.
    addBlock(world, "grass_base", {0.f, -0.25f, 0.f}, {42.f, 0.25f, 42.f},
             {0.23f, 0.58f, 0.22f});
    addBlock(world, "spawn_pad", {0.f, 0.025f, 0.f}, {2.4f, 0.025f, 2.4f},
             {0.36f, 0.66f, 0.30f}, false);

    // Classic obstacle course. Fling pads are intentionally absent: speed and
    // collision impulses, never a special block, trigger the Fling state.
    addBlock(world, "obby_step_1", {2.0f, 0.22f, -1.0f}, {0.65f, 0.22f, 0.65f}, {0.18f, 0.55f, 0.92f});
    addBlock(world, "obby_step_2", {3.5f, 0.36f, -1.0f}, {0.65f, 0.36f, 0.65f}, {0.95f, 0.72f, 0.16f});
    addBlock(world, "obby_step_3", {4.9f, 0.50f, -1.0f}, {0.65f, 0.50f, 0.65f}, {0.75f, 0.27f, 0.18f});
    addBlock(world, "obby_step_4", {6.2f, 0.50f, -1.0f}, {0.55f, 0.50f, 0.55f},
             {1.0f, 0.48f, 0.12f});

    addBlock(world, "blue_platform", {-5.f, 0.20f, -4.f}, {1.6f, 0.20f, 1.6f}, {0.14f, 0.42f, 0.88f});
    addBlock(world, "yellow_platform", {-8.f, 0.34f, -4.f}, {1.2f, 0.34f, 1.2f}, {0.96f, 0.73f, 0.12f});
    addBlock(world, "red_wall", {0.f, 1.0f, -8.f}, {3.2f, 1.0f, 0.22f}, {0.78f, 0.18f, 0.16f});

    // Decorative block trees are rendered but deliberately non-collidable.
    for (int i = 0; i < 4; ++i) {
        const float x = -11.f + static_cast<float>(i) * 7.f;
        addBlock(world, "tree_trunk", {x, 0.80f, 6.f}, {0.22f, 0.80f, 0.22f}, {0.39f, 0.22f, 0.08f}, false);
        addBlock(world, "tree_crown", {x, 2.05f, 6.f}, {0.90f, 0.72f, 0.90f}, {0.10f, 0.48f, 0.15f}, false);
    }
}

void addChristmasPresent(PhysicsWorld& world, int index, const Vec3& center) {
    const std::string prefix = "christmas_gift_" + std::to_string(index);
    const Vec3 bodyColors[] = {
        {0.82f, 0.10f, 0.13f}, {0.08f, 0.48f, 0.22f},
        {0.95f, 0.62f, 0.10f}, {0.12f, 0.36f, 0.78f}
    };
    const Vec3 color = bodyColors[index % 4];
    const std::string body = prefix + "_body";
    const std::string ribbonV = prefix + "_ribbon_vertical";
    const std::string ribbonH = prefix + "_ribbon_horizontal";
    const std::string bow = prefix + "_bow";
    addBlock(world, body.c_str(), center, {0.52f, 0.43f, 0.52f},
             color, false);
    addBlock(world, ribbonV.c_str(), {center.x, center.y + 0.025f, center.z},
             {0.11f, 0.46f, 0.54f}, {1.f, 1.f, 1.f}, false,
             PrimitiveShape::Box, WorldMaterial::Candy);
    addBlock(world, ribbonH.c_str(), {center.x, center.y + 0.025f, center.z},
             {0.54f, 0.46f, 0.11f}, {1.f, 1.f, 1.f}, false,
             PrimitiveShape::Box, WorldMaterial::Candy);
    addBlock(world, bow.c_str(), {center.x, center.y + 0.51f, center.z},
             {0.24f, 0.15f, 0.24f}, {1.f, 0.78f, 0.18f}, false,
             PrimitiveShape::Sphere);
}

Vec3 christmasGiftPosition(int index) {
    static const Vec3 positions[10] = {
        {-15.f, 0.48f, -14.f}, {-8.f, 0.48f, -19.f}, {8.f, 0.48f, -18.f},
        {15.f, 0.48f, -5.f}, {-29.f, 0.48f, -50.f}, {22.f, 0.48f, -64.f},
        {49.f, 0.48f, -34.f}, {-43.f, 0.48f, 59.f}, {-59.f, 0.48f, -7.f},
        {16.f, 0.48f, 69.f}
    };
    return positions[static_cast<size_t>(std::clamp(index, 0, 9))];
}

void moveChristmasPresent(PhysicsWorld& world, int index, const Vec3& center, bool visible) {
    const std::string prefix = "christmas_gift_" + std::to_string(index);
    world.setBlockPosition(prefix + "_body", center);
    world.setBlockPosition(prefix + "_ribbon_vertical", {center.x, center.y + 0.025f, center.z});
    world.setBlockPosition(prefix + "_ribbon_horizontal", {center.x, center.y + 0.025f, center.z});
    world.setBlockPosition(prefix + "_bow", {center.x, center.y + 0.51f, center.z});
    world.setBlockVisible(prefix + "_body", visible);
    world.setBlockVisible(prefix + "_ribbon_vertical", visible);
    world.setBlockVisible(prefix + "_ribbon_horizontal", visible);
    world.setBlockVisible(prefix + "_bow", visible);
}

void addSantaSleigh(PhysicsWorld& world, const Vec3& origin) {
    const Vec3 red{0.78f, 0.055f, 0.10f};
    const Vec3 gold{1.f, 0.72f, 0.16f};
    const Vec3 ivory{0.98f, 0.95f, 0.86f};
    const Vec3 dark{0.09f, 0.12f, 0.18f};
    auto addPart = [&](const char* id, const Vec3& offset, const Vec3& half,
                       const Vec3& color, PrimitiveShape shape = PrimitiveShape::Box) {
        addBlock(world, id, origin + offset, half, color, false, shape);
    };
    addPart("christmas_santa_sleigh_body", {0.f, 0.f, 0.f},
            {2.4f, 0.34f, 1.35f}, red);
    addPart("christmas_santa_sleigh_front", {0.f, 0.48f, 1.14f},
            {2.2f, 0.16f, 0.18f}, gold);
    addPart("christmas_santa_sleigh_back", {0.f, 0.48f, -1.12f},
            {2.2f, 0.16f, 0.18f}, gold);
    addPart("christmas_santa_sleigh_runner_left", {-1.78f, -0.47f, 0.f},
            {0.12f, 0.12f, 1.85f}, ivory);
    addPart("christmas_santa_sleigh_runner_right", {1.78f, -0.47f, 0.f},
            {0.12f, 0.12f, 1.85f}, ivory);
    addPart("christmas_santa_sleigh_curl_left", {-1.78f, -0.04f, 1.79f},
            {0.12f, 0.62f, 0.12f}, gold, PrimitiveShape::Cylinder);
    addPart("christmas_santa_sleigh_curl_right", {1.78f, -0.04f, 1.79f},
            {0.12f, 0.62f, 0.12f}, gold, PrimitiveShape::Cylinder);

    addPart("christmas_santa_torso", {0.f, 1.04f, -0.30f},
            {0.72f, 0.92f, 0.58f}, red);
    addPart("christmas_santa_belt", {0.f, 0.62f, 0.28f},
            {0.74f, 0.12f, 0.10f}, dark);
    addPart("christmas_santa_buckle", {0.f, 0.62f, 0.40f},
            {0.18f, 0.17f, 0.06f}, gold);
    addPart("christmas_santa_head", {0.f, 2.12f, -0.18f},
            {0.58f, 0.58f, 0.56f}, {0.95f, 0.68f, 0.48f}, PrimitiveShape::Sphere);
    addPart("christmas_santa_beard", {0.f, 1.72f, 0.30f},
            {0.55f, 0.42f, 0.30f}, ivory, PrimitiveShape::Sphere);
    addPart("christmas_santa_hat_brim", {0.f, 2.66f, -0.18f},
            {0.68f, 0.13f, 0.62f}, ivory);
    addPart("christmas_santa_hat", {0.f, 2.97f, -0.20f},
            {0.48f, 0.33f, 0.45f}, red);
    addPart("christmas_santa_hat_pom", {0.f, 3.34f, -0.19f},
            {0.17f, 0.17f, 0.17f}, ivory, PrimitiveShape::Sphere);
    addPart("christmas_santa_eye_left", {-0.20f, 2.18f, 0.33f},
            {0.055f, 0.065f, 0.035f}, dark, PrimitiveShape::Sphere);
    addPart("christmas_santa_eye_right", {0.20f, 2.18f, 0.33f},
            {0.055f, 0.065f, 0.035f}, dark, PrimitiveShape::Sphere);
    addPart("christmas_santa_sad_mouth", {0.f, 1.99f, 0.57f},
            {0.18f, 0.05f, 0.035f}, {0.34f, 0.10f, 0.12f});
    addPart("christmas_santa_happy_mouth", {0.f, 1.94f, 0.57f},
            {0.22f, 0.07f, 0.04f}, {0.28f, 0.075f, 0.09f}, PrimitiveShape::Sphere);
    addPart("christmas_santa_hand_left", {-0.92f, 0.92f, 0.08f},
            {0.20f, 0.20f, 0.20f}, ivory, PrimitiveShape::Sphere);
    addPart("christmas_santa_hand_right", {0.92f, 0.92f, 0.08f},
            {0.20f, 0.20f, 0.20f}, ivory, PrimitiveShape::Sphere);

    // Two friendly reindeer lead the sleigh with tiny antlers and glowing noses.
    const Vec3 deerBrown{0.43f, 0.22f, 0.09f};
    for (int side : {-1, 1}) {
        const std::string suffix = side < 0 ? "left" : "right";
        const float x = static_cast<float>(side) * 1.12f;
        const std::string bodyId = "christmas_santa_reindeer_" + suffix + "_body";
        const std::string headId = "christmas_santa_reindeer_" + suffix + "_head";
        const std::string noseId = "christmas_santa_reindeer_" + suffix + "_nose";
        const std::string antlerA = "christmas_santa_reindeer_" + suffix + "_antler_a";
        const std::string antlerB = "christmas_santa_reindeer_" + suffix + "_antler_b";
        addPart(bodyId.c_str(), {x, 0.40f, 2.25f}, {0.46f, 0.48f, 0.78f},
                deerBrown, PrimitiveShape::Sphere);
        addPart(headId.c_str(), {x, 0.95f, 2.90f}, {0.32f, 0.40f, 0.34f},
                deerBrown, PrimitiveShape::Sphere);
        addPart(noseId.c_str(), {x, 0.86f, 3.25f}, {0.13f, 0.13f, 0.13f},
                side < 0 ? Vec3{1.f, 0.20f, 0.18f} : gold, PrimitiveShape::Sphere);
        addPart(antlerA.c_str(), {x - 0.20f, 1.42f, 2.82f},
                {0.09f, 0.45f, 0.09f}, gold, PrimitiveShape::Cylinder);
        addPart(antlerB.c_str(), {x + 0.20f, 1.42f, 2.82f},
                {0.09f, 0.45f, 0.09f}, gold, PrimitiveShape::Cylinder);
        addPart(("christmas_santa_reindeer_" + suffix + "_harness").c_str(),
                {x, 0.40f, 1.70f}, {0.49f, 0.10f, 0.10f}, red);
    }
    world.setBlockVisible("christmas_santa_happy_mouth", false);
}

void moveSantaSleigh(PhysicsWorld& world, const Vec3& origin) {
    static const char* ids[] = {
        "christmas_santa_sleigh_body", "christmas_santa_sleigh_front",
        "christmas_santa_sleigh_back", "christmas_santa_sleigh_runner_left",
        "christmas_santa_sleigh_runner_right", "christmas_santa_sleigh_curl_left",
        "christmas_santa_sleigh_curl_right", "christmas_santa_torso",
        "christmas_santa_belt", "christmas_santa_buckle", "christmas_santa_head",
        "christmas_santa_beard", "christmas_santa_hat_brim", "christmas_santa_hat",
        "christmas_santa_hat_pom", "christmas_santa_eye_left", "christmas_santa_eye_right",
        "christmas_santa_sad_mouth", "christmas_santa_happy_mouth",
        "christmas_santa_hand_left", "christmas_santa_hand_right",
        "christmas_santa_reindeer_left_body", "christmas_santa_reindeer_left_head",
        "christmas_santa_reindeer_left_nose", "christmas_santa_reindeer_left_antler_a",
        "christmas_santa_reindeer_left_antler_b", "christmas_santa_reindeer_left_harness",
        "christmas_santa_reindeer_right_body", "christmas_santa_reindeer_right_head",
        "christmas_santa_reindeer_right_nose", "christmas_santa_reindeer_right_antler_a",
        "christmas_santa_reindeer_right_antler_b", "christmas_santa_reindeer_right_harness"
    };
    static const Vec3 offsets[] = {
        {0.f,0.f,0.f},{0.f,0.48f,1.14f},{0.f,0.48f,-1.12f},
        {-1.78f,-0.47f,0.f},{1.78f,-0.47f,0.f},
        {-1.78f,-0.04f,1.79f},{1.78f,-0.04f,1.79f},
        {0.f,1.04f,-0.30f},{0.f,0.62f,0.28f},{0.f,0.62f,0.40f},
        {0.f,2.12f,-0.18f},{0.f,1.72f,0.30f},{0.f,2.66f,-0.18f},
        {0.f,2.97f,-0.20f},{0.f,3.34f,-0.19f},
        {-0.20f,2.18f,0.33f},{0.20f,2.18f,0.33f},
        {0.f,1.99f,0.57f},{0.f,1.99f,0.57f},
        {-0.92f,0.92f,0.08f},{0.92f,0.92f,0.08f},
        {-1.12f,0.40f,2.25f},{-1.12f,0.95f,2.90f},{-1.12f,0.86f,3.25f},
        {-1.32f,1.42f,2.82f},{-0.92f,1.42f,2.82f},{-1.12f,0.40f,1.70f},
        {1.12f,0.40f,2.25f},{1.12f,0.95f,2.90f},{1.12f,0.86f,3.25f},
        {0.92f,1.42f,2.82f},{1.32f,1.42f,2.82f},{1.12f,0.40f,1.70f}
    };
    for (size_t i = 0; i < sizeof(ids) / sizeof(ids[0]); ++i) {
        world.setBlockPosition(ids[i], origin + offsets[i]);
    }
}

void setSantaHappy(PhysicsWorld& world, bool happy) {
    world.setBlockVisible("christmas_santa_sad_mouth", !happy);
    world.setBlockVisible("christmas_santa_happy_mouth", happy);
}

void addChristmasPlayerHouse(PhysicsWorld& world) {
    const Vec3 wood{0.56f, 0.31f, 0.17f};
    const Vec3 cream{0.90f, 0.84f, 0.67f};
    const Vec3 blue{0.16f, 0.48f, 0.72f};
    const Vec3 gold{1.f, 0.72f, 0.16f};
    // A walk-in house with a real open doorway, warm interior and a little yard.
    addBlock(world, "christmas_player_house_foundation", {36.f, 0.18f, 32.f},
             {6.2f, 0.18f, 5.6f}, {0.76f, 0.87f, 0.95f}, true,
             PrimitiveShape::Box, WorldMaterial::Stone);
    addBlock(world, "christmas_player_house_floor", {36.f, 0.40f, 32.f},
             {5.7f, 0.12f, 5.1f}, {0.72f, 0.46f, 0.25f}, true,
             PrimitiveShape::Box, WorldMaterial::WoodPlanks);
    addBlock(world, "christmas_player_house_back", {36.f, 2.48f, 36.85f},
             {5.7f, 2.0f, 0.18f}, cream, true, PrimitiveShape::Box, WorldMaterial::Brick);
    addBlock(world, "christmas_player_house_left", {30.45f, 2.48f, 32.f},
             {0.18f, 2.0f, 4.9f}, cream, true, PrimitiveShape::Box, WorldMaterial::Brick);
    addBlock(world, "christmas_player_house_right", {41.55f, 2.48f, 32.f},
             {0.18f, 2.0f, 4.9f}, cream, true, PrimitiveShape::Box, WorldMaterial::Brick);
    addBlock(world, "christmas_player_house_front_left", {33.1f, 2.48f, 27.15f},
             {2.65f, 2.0f, 0.18f}, cream, true, PrimitiveShape::Box, WorldMaterial::Brick);
    addBlock(world, "christmas_player_house_front_right", {39.4f, 2.48f, 27.15f},
             {2.15f, 2.0f, 0.18f}, cream, true, PrimitiveShape::Box, WorldMaterial::Brick);
    addBlock(world, "christmas_player_house_door", {36.f, 1.48f, 27.10f},
             {0.86f, 1.05f, 0.10f}, wood, false, PrimitiveShape::Box, WorldMaterial::WoodPlanks);
    addBlock(world, "christmas_player_house_door_handle", {36.60f, 1.52f, 26.94f},
             {0.07f, 0.07f, 0.04f}, gold, false, PrimitiveShape::Sphere);
    addBlock(world, "christmas_player_house_roof", {36.f, 4.55f, 32.f},
             {6.5f, 1.35f, 6.0f}, {0.60f, 0.12f, 0.13f}, false,
             PrimitiveShape::Cone, WorldMaterial::RoofShingle);
    addBlock(world, "christmas_player_house_roof_front_trim", {36.f, 3.65f, 26.15f},
             {5.65f, 0.16f, 0.14f}, {0.45f, 0.07f, 0.10f}, false,
             PrimitiveShape::Box, WorldMaterial::RoofShingle);
    addBlock(world, "christmas_player_house_roof_side_trim", {42.42f, 3.65f, 32.f},
             {0.14f, 0.16f, 5.25f}, {0.45f, 0.07f, 0.10f}, false,
             PrimitiveShape::Box, WorldMaterial::RoofShingle);
    addBlock(world, "christmas_player_house_roof_cap", {36.f, 5.80f, 32.f},
             {0.22f, 0.25f, 5.2f}, {0.96f, 0.98f, 1.f}, false,
             PrimitiveShape::Box, WorldMaterial::Snow);
    addBlock(world, "christmas_player_house_chimney", {40.0f, 5.20f, 34.8f},
             {0.55f, 1.2f, 0.55f}, {0.40f, 0.43f, 0.48f}, false,
             PrimitiveShape::Box, WorldMaterial::Stone);
    addBlock(world, "christmas_player_house_window_left", {32.0f, 2.55f, 26.92f},
             {0.9f, 0.68f, 0.07f}, {1.f, 0.73f, 0.34f}, false);
    addBlock(world, "christmas_player_house_window_right", {40.0f, 2.55f, 26.92f},
             {0.9f, 0.68f, 0.07f}, {1.f, 0.73f, 0.34f}, false);
    addBlock(world, "christmas_player_house_lamp", {36.f, 3.85f, 26.75f},
             {0.17f, 0.44f, 0.17f}, {1.f, 0.79f, 0.34f}, false,
             PrimitiveShape::Sphere);
    addBlock(world, "christmas_player_house_porch", {36.f, 0.22f, 25.4f},
             {3.2f, 0.18f, 1.9f}, wood, true, PrimitiveShape::Box, WorldMaterial::WoodPlanks);
    addBlock(world, "christmas_player_house_path", {25.f, 0.06f, 22.f},
             {9.5f, 0.035f, 1.6f}, {0.75f, 0.90f, 1.f}, false,
             PrimitiveShape::Box, WorldMaterial::Ice);
    addBlock(world, "christmas_player_house_rug", {36.f, 0.56f, 32.f},
             {2.0f, 0.025f, 1.45f}, {0.72f, 0.12f, 0.16f}, false);
    addBlock(world, "christmas_player_house_sofa", {32.5f, 1.08f, 33.9f},
             {1.55f, 0.52f, 0.68f}, {0.13f, 0.36f, 0.63f}, false);
    addBlock(world, "christmas_player_house_sofa_back", {32.5f, 1.75f, 34.45f},
             {1.55f, 0.30f, 0.18f}, blue, false);
    addBlock(world, "christmas_player_house_table", {39.2f, 0.98f, 33.6f},
             {1.2f, 0.12f, 0.82f}, wood, false, PrimitiveShape::Box, WorldMaterial::WoodPlanks);
    addBlock(world, "christmas_player_house_tree", {39.5f, 1.75f, 29.5f},
             {0.72f, 1.25f, 0.72f}, {0.06f, 0.45f, 0.18f}, false,
             PrimitiveShape::Cone);
    addBlock(world, "christmas_player_house_tree_star", {39.5f, 3.12f, 29.5f},
             {0.18f, 0.18f, 0.18f}, gold, false, PrimitiveShape::Sphere);
    addBlock(world, "christmas_player_house_mailbox", {42.8f, 1.25f, 26.f},
             {0.38f, 0.58f, 0.38f}, blue, false, PrimitiveShape::Box, WorldMaterial::Stone);
    addBlock(world, "christmas_player_house_mailbox_flag", {43.12f, 1.72f, 26.f},
             {0.38f, 0.06f, 0.06f}, {0.94f, 0.16f, 0.14f}, false);
}

void setupChristmasEventWorld(PhysicsWorld& world) {
    world.clearBlocks();

    // Snowfield foundation and a glossy frozen plaza with tiled inlays.
    addBlock(world, "christmas_snow_ground", {0.f, -0.30f, 0.f},
             {94.f, 0.30f, 94.f}, {1.f, 1.f, 1.f}, true,
             PrimitiveShape::Box, WorldMaterial::Snow);
    addBlock(world, "christmas_ice_plaza", {0.f, 0.025f, 0.f},
             {20.f, 0.025f, 20.f}, {0.82f, 0.94f, 1.f}, false,
             PrimitiveShape::Box, WorldMaterial::Ice);
    for (int i = -5; i <= 5; ++i) {
        const float lane = static_cast<float>(i) * 3.7f;
        addBlock(world, "christmas_tile_line_x", {lane, 0.054f, 0.f},
                 {0.026f, 0.006f, 19.f}, {0.68f, 0.86f, 0.98f}, false);
        addBlock(world, "christmas_tile_line_z", {0.f, 0.055f, lane},
                 {19.f, 0.006f, 0.026f}, {0.68f, 0.86f, 0.98f}, false);
    }
    addBlock(world, "christmas_welcome_pad", {0.f, 0.065f, 17.f},
             {4.2f, 0.018f, 3.f}, {0.20f, 0.63f, 0.88f}, false,
             PrimitiveShape::Box, WorldMaterial::Ice);

    // One custom-built fir tree: crisp conical tiers replace the old stack of spheres.
    addBlock(world, "christmas_tree_trunk", {0.f, 1.45f, -8.f},
             {0.46f, 1.45f, 0.46f}, {0.44f, 0.22f, 0.10f}, false,
             PrimitiveShape::Cylinder, WorldMaterial::Wood);
    addBlock(world, "christmas_tree_lower", {0.f, 2.10f, -8.f},
             {2.75f, 2.10f, 2.75f}, {0.025f, 0.34f, 0.13f}, false,
             PrimitiveShape::Cone);
    addBlock(world, "christmas_tree_middle", {0.f, 3.65f, -8.f},
             {2.12f, 1.88f, 2.12f}, {0.035f, 0.43f, 0.16f}, false,
             PrimitiveShape::Cone);
    addBlock(world, "christmas_tree_upper", {0.f, 5.05f, -8.f},
             {1.43f, 1.68f, 1.43f}, {0.055f, 0.50f, 0.20f}, false,
             PrimitiveShape::Cone);
    addBlock(world, "christmas_tree_star_core", {0.f, 6.85f, -8.f},
             {0.31f, 0.31f, 0.31f}, {1.f, 0.78f, 0.16f}, false,
             PrimitiveShape::Sphere);
    addBlock(world, "christmas_tree_star_vertical", {0.f, 6.85f, -8.f},
             {0.12f, 0.58f, 0.12f}, {1.f, 0.83f, 0.24f}, false);
    addBlock(world, "christmas_tree_star_horizontal", {0.f, 6.85f, -8.f},
             {0.50f, 0.12f, 0.12f}, {1.f, 0.83f, 0.24f}, false);
    for (int i = 0; i < 24; ++i) {
        const float t = static_cast<float>(i) / 23.f;
        const float angle = t * 25.1327412f;
        const float y = 1.25f + t * 4.75f;
        const float radius = 2.38f - t * 1.72f;
        const float x = std::cos(angle) * radius;
        const float z = -8.f + std::sin(angle) * radius;
        const Vec3 ornamentColor = i % 4 == 0 ? Vec3{1.f, 0.22f, 0.16f}
                                  : i % 4 == 1 ? Vec3{1.f, 0.76f, 0.16f}
                                  : i % 4 == 2 ? Vec3{0.16f, 0.70f, 1.f}
                                               : Vec3{0.98f, 0.96f, 0.82f};
        const std::string id = "christmas_tree_ornament_" + std::to_string(i);
        addBlock(world, id.c_str(), {x, y, z}, {0.16f, 0.16f, 0.16f},
                 ornamentColor, false, PrimitiveShape::Sphere);
    }

    // Gift portal with striped candy-cane pillars and a frozen blue doorway.
    addBlock(world, "christmas_portal_left", {6.f, 3.15f, -12.f},
             {0.48f, 3.15f, 0.48f}, {1.f, 1.f, 1.f}, false,
             PrimitiveShape::Box, WorldMaterial::Candy);
    addBlock(world, "christmas_portal_right", {14.f, 3.15f, -12.f},
             {0.48f, 3.15f, 0.48f}, {1.f, 1.f, 1.f}, false,
             PrimitiveShape::Box, WorldMaterial::Candy);
    addBlock(world, "christmas_portal_top", {10.f, 6.28f, -12.f},
             {4.48f, 0.48f, 0.48f}, {1.f, 1.f, 1.f}, false,
             PrimitiveShape::Box, WorldMaterial::Candy);
    addBlock(world, "christmas_portal_glow", {10.f, 3.12f, -12.42f},
             {3.05f, 2.66f, 0.07f}, {0.43f, 0.83f, 1.f}, false,
             PrimitiveShape::Box, WorldMaterial::Ice);
    addBlock(world, "christmas_portal_inner_left", {6.9f, 3.1f, -12.54f},
             {0.10f, 2.75f, 0.08f}, {0.94f, 0.98f, 1.f}, false);
    addBlock(world, "christmas_portal_inner_right", {13.1f, 3.1f, -12.54f},
             {0.10f, 2.75f, 0.08f}, {0.94f, 0.98f, 1.f}, false);
    addBlock(world, "christmas_portal_bow", {10.f, 6.95f, -12.f},
             {0.75f, 0.33f, 0.25f}, {0.88f, 0.08f, 0.14f}, false,
             PrimitiveShape::Sphere);
    addBlock(world, "christmas_portal_bow_left", {9.35f, 6.92f, -12.f},
             {0.52f, 0.20f, 0.18f}, {0.94f, 0.12f, 0.18f}, false,
             PrimitiveShape::Sphere);
    addBlock(world, "christmas_portal_bow_right", {10.65f, 6.92f, -12.f},
             {0.52f, 0.20f, 0.18f}, {0.94f, 0.12f, 0.18f}, false,
             PrimitiveShape::Sphere);

    // Snow-covered city facades, warm windows, benches and lanterns.
    for (int side : {-1, 1}) {
        const float x = static_cast<float>(side) * 26.f;
        const std::string building = side < 0 ? "christmas_building_left" : "christmas_building_right";
        const std::string roof = building + "_roof";
        addBlock(world, building.c_str(), {x, 3.5f, -9.f},
                 {4.2f, 3.5f, 5.2f}, {0.82f, 0.87f, 0.94f}, false,
                 PrimitiveShape::Box, WorldMaterial::Wood);
        addBlock(world, roof.c_str(), {x, 7.12f, -9.f},
                 {4.65f, 0.28f, 5.65f}, {1.f, 1.f, 1.f}, false,
                 PrimitiveShape::Box, WorldMaterial::Snow);
        for (int row = 0; row < 2; ++row) {
            for (int col = 0; col < 2; ++col) {
                const std::string window = building + "_window_" +
                        std::to_string(row) + "_" + std::to_string(col);
                addBlock(world, window.c_str(),
                         {x + (col == 0 ? -1.65f : 1.65f), 2.15f + row * 2.25f, -3.74f},
                         {0.82f, 0.62f, 0.08f},
                         row == 0 ? Vec3{1.f, 0.74f, 0.34f} : Vec3{0.35f, 0.78f, 1.f}, false);
            }
        }
    }
    addBlock(world, "christmas_market_stall", {-18.f, 1.25f, -12.f},
             {3.2f, 1.25f, 1.5f}, {0.79f, 0.26f, 0.17f}, false,
             PrimitiveShape::Box, WorldMaterial::Wood);
    addBlock(world, "christmas_market_snow_roof", {-18.f, 2.70f, -12.f},
             {3.55f, 0.28f, 1.82f}, {1.f, 1.f, 1.f}, false,
             PrimitiveShape::Box, WorldMaterial::Snow);
    addBlock(world, "christmas_market_trim", {-18.f, 1.95f, -10.44f},
             {3.22f, 0.12f, 0.10f}, {1.f, 1.f, 1.f}, false,
             PrimitiveShape::Box, WorldMaterial::Candy);

    // Friendly snowman landmark beside the winter market.
    addBlock(world, "christmas_snowman_body", {-12.5f, 0.92f, -7.f},
             {0.90f, 0.92f, 0.90f}, {0.94f, 0.98f, 1.f}, false,
             PrimitiveShape::Sphere);
    addBlock(world, "christmas_snowman_head", {-12.5f, 2.12f, -7.f},
             {0.62f, 0.62f, 0.62f}, {0.98f, 0.99f, 1.f}, false,
             PrimitiveShape::Sphere);
    addBlock(world, "christmas_snowman_hat_brim", {-12.5f, 2.72f, -7.f},
             {0.72f, 0.12f, 0.66f}, {0.035f, 0.075f, 0.13f}, false);
    addBlock(world, "christmas_snowman_hat_top", {-12.5f, 3.06f, -7.f},
             {0.43f, 0.34f, 0.43f}, {0.035f, 0.075f, 0.13f}, false);
    addBlock(world, "christmas_snowman_scarf", {-12.5f, 1.73f, -7.f},
             {0.67f, 0.15f, 0.67f}, {0.83f, 0.075f, 0.13f}, false,
             PrimitiveShape::Box, WorldMaterial::Candy);
    addBlock(world, "christmas_snowman_nose", {-12.5f, 2.08f, -6.36f},
             {0.27f, 0.12f, 0.12f}, {1.f, 0.43f, 0.08f}, false);
    for (int i = 0; i < 3; ++i) {
        const std::string button = "christmas_snowman_button_" + std::to_string(i);
        addBlock(world, button.c_str(), {-12.5f, 1.25f - i * 0.30f, -6.19f},
                 {0.10f, 0.10f, 0.08f}, {0.04f, 0.09f, 0.15f}, false,
                 PrimitiveShape::Sphere);
    }
    addBlock(world, "christmas_snowman_left_arm", {-13.45f, 1.52f, -7.f},
             {0.16f, 0.78f, 0.16f}, {0.36f, 0.19f, 0.08f}, false,
             PrimitiveShape::Cylinder);
    addBlock(world, "christmas_snowman_right_arm", {-11.55f, 1.52f, -7.f},
             {0.16f, 0.78f, 0.16f}, {0.36f, 0.19f, 0.08f}, false,
             PrimitiveShape::Cylinder);

    // The duplicate mini-firs are removed; distant districts use architecture and terrain landmarks instead.

    // Decorated candy-cane markers frame the frozen walkway.
    for (int side : {-1, 1}) {
        for (int i = 0; i < 4; ++i) {
            const float x = static_cast<float>(side) * 8.8f;
            const float z = 12.f - static_cast<float>(i) * 7.f;
            const std::string cane = "christmas_candy_cane_" + std::to_string(side) + "_" + std::to_string(i);
            addBlock(world, cane.c_str(), {x, 1.25f, z}, {0.22f, 1.25f, 0.22f},
                     {1.f, 1.f, 1.f}, false, PrimitiveShape::Box, WorldMaterial::Candy);
            const std::string caneTop = cane + "_top";
            addBlock(world, caneTop.c_str(), {x + static_cast<float>(side) * 0.28f, 2.45f, z},
                     {0.38f, 0.18f, 0.18f}, {1.f, 1.f, 1.f}, false,
                     PrimitiveShape::Box, WorldMaterial::Candy);
        }
    }

    // NORTH DISTRICT: a broad frozen lake, a wooden dock and one alpine cabin.
    addBlock(world, "christmas_north_path", {0.f, 0.045f, -30.f},
             {4.8f, 0.025f, 14.f}, {0.74f, 0.91f, 1.f}, false,
             PrimitiveShape::Box, WorldMaterial::Ice);
    addBlock(world, "christmas_lake_ice", {0.f, 0.065f, -55.f},
             {25.f, 0.045f, 15.f}, {0.80f, 0.94f, 1.f}, true,
             PrimitiveShape::Box, WorldMaterial::Ice);
    addBlock(world, "christmas_lake_shore_snow", {0.f, 0.12f, -71.f},
             {29.f, 0.16f, 2.6f}, {0.96f, 0.99f, 1.f}, false,
             PrimitiveShape::Box, WorldMaterial::Snow);
    addBlock(world, "christmas_lake_rink_marking", {0.f, 0.116f, -55.f},
             {0.08f, 0.008f, 12.f}, {0.92f, 0.98f, 1.f}, false);
    addBlock(world, "christmas_lake_goal_left", {-16.f, 0.42f, -55.f},
             {0.18f, 0.42f, 1.25f}, {0.92f, 0.16f, 0.20f}, false);
    addBlock(world, "christmas_lake_goal_right", {16.f, 0.42f, -55.f},
             {0.18f, 0.42f, 1.25f}, {0.92f, 0.16f, 0.20f}, false);
    addBlock(world, "christmas_dock_walkway", {-9.f, 0.22f, -43.f},
             {2.3f, 0.20f, 8.2f}, {0.78f, 0.43f, 0.22f}, true,
             PrimitiveShape::Box, WorldMaterial::Wood);
    addBlock(world, "christmas_dock_end", {-9.f, 0.24f, -51.f},
             {4.6f, 0.18f, 2.0f}, {0.82f, 0.50f, 0.25f}, true,
             PrimitiveShape::Box, WorldMaterial::Wood);
    addBlock(world, "christmas_dock_lamp", {-9.f, 2.0f, -50.f},
             {0.12f, 1.65f, 0.12f}, {0.26f, 0.17f, 0.10f}, false,
             PrimitiveShape::Cylinder, WorldMaterial::Wood);
    addBlock(world, "christmas_dock_lantern", {-9.f, 3.72f, -50.f},
             {0.42f, 0.45f, 0.42f}, {1.f, 0.75f, 0.32f}, false,
             PrimitiveShape::Sphere);

    addBlock(world, "christmas_lakeside_cabin", {-35.f, 2.0f, -55.f},
             {5.6f, 2.0f, 4.7f}, {0.80f, 0.43f, 0.23f}, false,
             PrimitiveShape::Box, WorldMaterial::Wood);
    addBlock(world, "christmas_lakeside_roof", {-35.f, 4.45f, -55.f},
             {6.25f, 1.85f, 5.3f}, {0.76f, 0.12f, 0.17f}, false,
             PrimitiveShape::Cone);
    addBlock(world, "christmas_lakeside_roof_snow", {-35.f, 5.32f, -55.f},
             {1.85f, 0.16f, 1.55f}, {0.97f, 0.99f, 1.f}, false);
    addBlock(world, "christmas_lakeside_door", {-35.f, 1.05f, -50.22f},
             {0.85f, 1.05f, 0.10f}, {0.22f, 0.09f, 0.065f}, false);
    addBlock(world, "christmas_lakeside_window_left", {-38.55f, 2.35f, -50.19f},
             {1.10f, 0.78f, 0.09f}, {1.f, 0.74f, 0.34f}, false);
    addBlock(world, "christmas_lakeside_window_right", {-31.45f, 2.35f, -50.19f},
             {1.10f, 0.78f, 0.09f}, {0.55f, 0.84f, 1.f}, false);
    addBlock(world, "christmas_lakeside_chimney", {-31.f, 5.8f, -57.f},
             {0.75f, 1.5f, 0.75f}, {0.36f, 0.43f, 0.52f}, false,
             PrimitiveShape::Box, WorldMaterial::Stone);
    addBlock(world, "christmas_lakeside_sign", {-42.f, 1.6f, -49.f},
             {1.6f, 0.65f, 0.16f}, {0.16f, 0.43f, 0.70f}, false,
             PrimitiveShape::Box, WorldMaterial::Wood);

    // EAST DISTRICT: a distinct observatory tower and a raised sky-viewing deck.
    addBlock(world, "christmas_observatory_deck", {49.f, 0.20f, -38.f},
             {11.f, 0.20f, 10.f}, {0.45f, 0.63f, 0.76f}, true,
             PrimitiveShape::Box, WorldMaterial::Stone);
    addBlock(world, "christmas_observatory_floor_inlay", {49.f, 0.42f, -38.f},
             {8.6f, 0.025f, 7.6f}, {0.29f, 0.72f, 0.91f}, false,
             PrimitiveShape::Box, WorldMaterial::Ice);
    addBlock(world, "christmas_observatory_tower", {49.f, 3.4f, -38.f},
             {3.2f, 3.0f, 3.2f}, {0.38f, 0.57f, 0.72f}, false,
             PrimitiveShape::Box, WorldMaterial::Stone);
    addBlock(world, "christmas_observatory_roof", {49.f, 6.65f, -38.f},
             {4.0f, 1.2f, 4.0f}, {0.17f, 0.24f, 0.55f}, false,
             PrimitiveShape::Cone);
    addBlock(world, "christmas_observatory_dome", {49.f, 8.15f, -38.f},
             {1.05f, 1.05f, 1.05f}, {0.28f, 0.83f, 1.f}, false,
             PrimitiveShape::Sphere);
    addBlock(world, "christmas_observatory_spire", {49.f, 9.75f, -38.f},
             {0.20f, 1.15f, 0.20f}, {1.f, 0.78f, 0.20f}, false,
             PrimitiveShape::Cone);
    addBlock(world, "christmas_observatory_sign", {49.f, 1.45f, -27.75f},
             {3.2f, 0.65f, 0.14f}, {0.12f, 0.36f, 0.62f}, false,
             PrimitiveShape::Box, WorldMaterial::Stone);
    addBlock(world, "christmas_observatory_path", {27.f, 0.045f, -25.f},
             {13.f, 0.025f, 3.2f}, {0.75f, 0.91f, 1.f}, false,
             PrimitiveShape::Box, WorldMaterial::Ice);

    // SOUTH DISTRICT: one larger toy workshop, with a chimney and colorful windows.
    addBlock(world, "christmas_toy_workshop", {-43.f, 2.2f, 48.f},
             {7.5f, 2.2f, 5.7f}, {0.75f, 0.28f, 0.18f}, false,
             PrimitiveShape::Box, WorldMaterial::Wood);
    addBlock(world, "christmas_toy_workshop_roof", {-43.f, 4.85f, 48.f},
             {8.4f, 2.0f, 6.5f}, {0.10f, 0.38f, 0.29f}, false,
             PrimitiveShape::Cone);
    addBlock(world, "christmas_toy_workshop_roof_snow", {-43.f, 5.82f, 48.f},
             {2.05f, 0.16f, 1.72f}, {0.98f, 0.99f, 1.f}, false);
    addBlock(world, "christmas_toy_workshop_door", {-43.f, 1.1f, 53.74f},
             {1.05f, 1.1f, 0.10f}, {0.10f, 0.20f, 0.37f}, false);
    addBlock(world, "christmas_toy_workshop_window_left", {-47.5f, 2.65f, 53.76f},
             {1.5f, 0.85f, 0.08f}, {1.f, 0.67f, 0.29f}, false);
    addBlock(world, "christmas_toy_workshop_window_right", {-38.5f, 2.65f, 53.76f},
             {1.5f, 0.85f, 0.08f}, {0.35f, 0.78f, 1.f}, false);
    addBlock(world, "christmas_toy_workshop_chimney", {-48.2f, 6.35f, 46.f},
             {0.65f, 1.4f, 0.65f}, {0.41f, 0.46f, 0.56f}, false,
             PrimitiveShape::Box, WorldMaterial::Stone);
    addBlock(world, "christmas_toy_workshop_sign", {-43.f, 4.0f, 54.0f},
             {3.0f, 0.35f, 0.12f}, {1.f, 0.77f, 0.22f}, false,
             PrimitiveShape::Box, WorldMaterial::Candy);
    addBlock(world, "christmas_workshop_path", {-25.f, 0.045f, 43.f},
             {16.f, 0.025f, 3.7f}, {0.74f, 0.90f, 1.f}, false,
             PrimitiveShape::Box, WorldMaterial::Ice);

    // WEST DISTRICT: a crystal quarry with three differently sized ice formations.
    addBlock(world, "christmas_crystal_quarry_floor", {-61.f, 0.16f, -7.f},
             {12.f, 0.16f, 13.f}, {0.38f, 0.54f, 0.67f}, true,
             PrimitiveShape::Box, WorldMaterial::Stone);
    addBlock(world, "christmas_crystal_blue", {-64.f, 3.2f, -8.f},
             {1.9f, 3.0f, 1.9f}, {0.15f, 0.72f, 1.f}, false,
             PrimitiveShape::Cone);
    addBlock(world, "christmas_crystal_violet", {-58.f, 2.4f, -12.f},
             {1.35f, 2.2f, 1.35f}, {0.56f, 0.37f, 1.f}, false,
             PrimitiveShape::Cone);
    addBlock(world, "christmas_crystal_mint", {-57.f, 1.75f, -3.f},
             {1.05f, 1.55f, 1.05f}, {0.18f, 0.94f, 0.82f}, false,
             PrimitiveShape::Cone);
    addBlock(world, "christmas_crystal_bridge", {-42.f, 0.24f, -7.f},
             {8.5f, 0.18f, 2.2f}, {0.62f, 0.42f, 0.25f}, true,
             PrimitiveShape::Box, WorldMaterial::Wood);
    addBlock(world, "christmas_crystal_quarry_sign", {-61.f, 2.1f, 7.f},
             {4.0f, 0.7f, 0.15f}, {0.12f, 0.38f, 0.63f}, false,
             PrimitiveShape::Box, WorldMaterial::Stone);

    // FAR SOUTH: a handmade sleigh display and a long snow runway.
    addBlock(world, "christmas_sleigh_runway", {10.f, 0.04f, 62.f},
             {5.2f, 0.02f, 22.f}, {0.78f, 0.91f, 1.f}, false,
             PrimitiveShape::Box, WorldMaterial::Ice);
    addBlock(world, "christmas_sleigh_seat", {10.f, 1.05f, 65.f},
             {2.6f, 0.38f, 1.5f}, {0.74f, 0.10f, 0.16f}, false,
             PrimitiveShape::Box, WorldMaterial::Wood);
    addBlock(world, "christmas_sleigh_back", {10.f, 2.0f, 66.1f},
             {2.5f, 1.0f, 0.22f}, {0.82f, 0.12f, 0.17f}, false,
             PrimitiveShape::Box, WorldMaterial::Candy);
    addBlock(world, "christmas_sleigh_runner_left", {7.9f, 0.35f, 65.f},
             {0.13f, 0.25f, 2.7f}, {0.82f, 0.87f, 0.93f}, false,
             PrimitiveShape::Box, WorldMaterial::Stone);
    addBlock(world, "christmas_sleigh_runner_right", {12.1f, 0.35f, 65.f},
             {0.13f, 0.25f, 2.7f}, {0.82f, 0.87f, 0.93f}, false,
             PrimitiveShape::Box, WorldMaterial::Stone);
    addBlock(world, "christmas_sleigh_gift", {10.f, 2.35f, 64.7f},
             {0.78f, 0.62f, 0.78f}, {0.96f, 0.72f, 0.18f}, false,
             PrimitiveShape::Box, WorldMaterial::Candy);
    addBlock(world, "christmas_sleigh_path", {5.f, 0.045f, 43.f},
             {3.7f, 0.025f, 16.f}, {0.75f, 0.91f, 1.f}, false,
             PrimitiveShape::Box, WorldMaterial::Ice);

    // Snow dunes and low ridges define the new outer horizon without cloning trees.
    addBlock(world, "christmas_outer_snow_ridge_north", {0.f, 1.3f, -86.f},
             {52.f, 1.3f, 3.2f}, {0.91f, 0.97f, 1.f}, false,
             PrimitiveShape::Sphere);
    addBlock(world, "christmas_outer_snow_ridge_east", {86.f, 1.0f, 6.f},
             {3.0f, 1.0f, 48.f}, {0.87f, 0.94f, 1.f}, false,
             PrimitiveShape::Sphere);
    addBlock(world, "christmas_outer_snow_ridge_south", {-2.f, 1.15f, 86.f},
             {48.f, 1.15f, 3.0f}, {0.90f, 0.97f, 1.f}, false,
             PrimitiveShape::Sphere);

    // Ten collectible presents are spread across the different districts.
    const Vec3 giftPositions[10] = {
        {-15.f, 0.48f, -14.f}, {-8.f, 0.48f, -19.f}, {8.f, 0.48f, -18.f},
        {15.f, 0.48f, -5.f}, {-29.f, 0.48f, -50.f}, {22.f, 0.48f, -64.f},
        {49.f, 0.48f, -34.f}, {-43.f, 0.48f, 59.f}, {-59.f, 0.48f, -7.f},
        {16.f, 0.48f, 69.f}
    };
    for (int i = 0; i < 10; ++i) addChristmasPresent(world, i, giftPositions[i]);

    // Santa's sleigh starts high above the plaza; the story moves it on rails.
    addSantaSleigh(world, {0.f, 12.5f, -36.f});
    addChristmasPlayerHouse(world);

    // Small snow mounds and ice ornaments finish the ground-level scenery.
    for (int i = 0; i < 12; ++i) {
        const float angle = static_cast<float>(i) * 0.5235988f;
        const float x = std::cos(angle) * 29.f;
        const float z = std::sin(angle) * 29.f;
        const std::string id = "christmas_snow_mound_" + std::to_string(i);
        addBlock(world, id.c_str(), {x, 0.36f, z}, {1.5f, 0.38f, 1.5f},
                 {0.91f, 0.97f, 1.f}, false, PrimitiveShape::Sphere);
    }
}

Vec3 offlineMurderLobbySpawn() {
    return {-48.f, 0.90f, -9.f};
}

void addOfflineMurderLobby(PhysicsWorld& world, float centerX) {
    addBlock(world, "murder_lobby_floor", {centerX, -0.25f, 0.f},
             {16.f, 0.25f, 15.f}, {0.24f, 0.36f, 0.43f});
    addBlock(world, "murder_lobby_walkway", {centerX, 0.015f, 0.f},
             {12.f, 0.015f, 10.f}, {0.42f, 0.57f, 0.64f}, false);
    addBlock(world, "murder_lobby_fountain_base", {centerX, 0.22f, 6.f},
             {2.4f, 0.22f, 1.5f}, {0.19f, 0.39f, 0.49f});
    addBlock(world, "murder_lobby_fountain_water", {centerX, 0.50f, 6.f},
             {1.7f, 0.06f, 0.95f}, {0.18f, 0.72f, 0.88f}, false);
    addBlock(world, "murder_lobby_sign_left", {centerX - 13.5f, 2.4f, -2.f},
             {0.35f, 2.4f, 0.35f}, {0.76f, 0.84f, 0.91f}, false);
    addBlock(world, "murder_lobby_sign_right", {centerX + 13.5f, 2.4f, -2.f},
             {0.35f, 2.4f, 0.35f}, {0.76f, 0.84f, 0.91f}, false);

    const Vec3 colors[] = {
        {0.72f, 0.43f, 0.20f},
        {0.42f, 0.56f, 0.78f},
        {0.65f, 0.25f, 0.72f}
    };
    for (int i = 0; i < 3; ++i) {
        const float x = centerX + (static_cast<float>(i) - 1.f) * 8.f;
        const std::string podium = "murder_vote_podium_" + std::to_string(i);
        const std::string column = "murder_vote_column_" + std::to_string(i);
        const std::string canopy = "murder_vote_canopy_" + std::to_string(i);
        addBlock(world, podium.c_str(), {x, 0.22f, -1.f},
                 {2.7f, 0.22f, 2.1f}, colors[i]);
        addBlock(world, column.c_str(), {x, 1.30f, -1.f},
                 {1.75f, 0.88f, 1.05f}, colors[i], false);
        addBlock(world, canopy.c_str(), {x, 2.28f, -1.f},
                 {2.15f, 0.16f, 1.35f},
                 i == 0 ? Vec3{0.96f, 0.73f, 0.40f}
                        : (i == 1 ? Vec3{0.60f, 0.80f, 0.98f}
                                  : Vec3{0.92f, 0.52f, 0.94f}), false);
    }
}

void setupOfflineMurderLobbyWorld(PhysicsWorld& world) {
    world.clearBlocks();
    addOfflineMurderLobby(world, offlineMurderLobbySpawn().x);
}

void setupOfflineMurderMap(PhysicsWorld& world, int mapIndex) {
    world.clearBlocks();
    addBlock(world, "murder_map_floor", {0.f, -0.25f, 0.f},
             {15.f, 0.25f, 15.f}, {0.18f, 0.34f, 0.39f});

    const Vec3 wall = mapIndex == 0 ? Vec3{0.55f, 0.60f, 0.66f}
                   : mapIndex == 1 ? Vec3{0.39f, 0.34f, 0.31f}
                                   : Vec3{0.25f, 0.20f, 0.46f};
    addBlock(world, "murder_outer_north", {0.f, 1.4f, -14.7f}, {15.f, 1.4f, 0.3f}, wall);
    addBlock(world, "murder_outer_south", {0.f, 1.4f, 14.7f}, {15.f, 1.4f, 0.3f}, wall);
    addBlock(world, "murder_outer_east", {14.7f, 1.4f, 0.f}, {0.3f, 1.4f, 15.f}, wall);
    addBlock(world, "murder_outer_west", {-14.7f, 1.4f, 0.f}, {0.3f, 1.4f, 15.f}, wall);

    if (mapIndex == 0) {
        // Grand Hotel: reception desk, lounge dividers and two side corridors.
        addBlock(world, "hotel_reception", {0.f, 0.55f, -3.3f}, {3.0f, 0.55f, 0.45f}, {0.43f, 0.22f, 0.10f});
        addBlock(world, "hotel_lounge_left", {-5.2f, 0.6f, 1.2f}, {2.2f, 0.6f, 0.42f}, {0.54f, 0.39f, 0.27f});
        addBlock(world, "hotel_lounge_right", {5.2f, 0.6f, 1.2f}, {2.2f, 0.6f, 0.42f}, {0.54f, 0.39f, 0.27f});
        addBlock(world, "hotel_column_a", {-8.f, 1.3f, -6.f}, {0.45f, 1.3f, 0.45f}, {0.80f, 0.72f, 0.52f});
        addBlock(world, "hotel_column_b", {8.f, 1.3f, -6.f}, {0.45f, 1.3f, 0.45f}, {0.80f, 0.72f, 0.52f});
        addBlock(world, "hotel_room_divider", {0.f, 0.9f, 6.1f}, {5.8f, 0.9f, 0.32f}, {0.48f, 0.38f, 0.28f});
        addBlock(world, "hotel_rug", {0.f, 0.025f, 9.2f}, {4.6f, 0.025f, 2.2f}, {0.54f, 0.16f, 0.19f}, false);
        addBlock(world, "hotel_table", {0.f, 0.55f, 8.7f}, {1.0f, 0.10f, 0.58f}, {0.57f, 0.36f, 0.19f});
        addBlock(world, "hotel_lamp_pole", {-11.f, 1.1f, 8.5f}, {0.10f, 1.1f, 0.10f}, {0.28f, 0.20f, 0.12f}, false, PrimitiveShape::Cylinder);
        addBlock(world, "hotel_lamp_globe", {-11.f, 2.28f, 8.5f}, {0.42f, 0.22f, 0.42f}, {0.95f, 0.78f, 0.48f}, false, PrimitiveShape::Sphere);
        addBlock(world, "hotel_plant_pot", {11.f, 0.35f, -10.f}, {0.42f, 0.35f, 0.42f}, {0.35f, 0.22f, 0.14f}, true, PrimitiveShape::Cylinder);
        addBlock(world, "hotel_plant_crown", {11.f, 1.2f, -10.f}, {0.66f, 0.72f, 0.66f}, {0.12f, 0.43f, 0.19f}, false, PrimitiveShape::Sphere);
        addBlock(world, "hotel_window_trim", {-14.25f, 2.05f, -5.4f}, {0.08f, 1.05f, 3.1f}, {0.78f, 0.69f, 0.49f}, false);
    } else if (mapIndex == 1) {
        // Moonlit Mansion: central hall, library shelves and garden planters.
        addBlock(world, "mansion_hall", {0.f, 0.7f, 0.f}, {1.0f, 0.7f, 4.6f}, {0.35f, 0.28f, 0.25f});
        addBlock(world, "mansion_library_left", {-6.f, 0.8f, -5.f}, {2.0f, 0.8f, 0.42f}, {0.30f, 0.20f, 0.17f});
        addBlock(world, "mansion_library_right", {6.f, 0.8f, 5.f}, {2.0f, 0.8f, 0.42f}, {0.30f, 0.20f, 0.17f});
        addBlock(world, "mansion_planter_left", {-8.f, 0.45f, 5.f}, {1.2f, 0.45f, 1.2f}, {0.16f, 0.40f, 0.20f});
        addBlock(world, "mansion_planter_right", {8.f, 0.45f, -5.f}, {1.2f, 0.45f, 1.2f}, {0.16f, 0.40f, 0.20f});
        addBlock(world, "mansion_salon", {0.f, 0.45f, 9.f}, {3.4f, 0.45f, 0.65f}, {0.42f, 0.28f, 0.24f});
        addBlock(world, "mansion_pillar_left", {-11.5f, 1.65f, 0.f}, {0.38f, 1.65f, 0.38f}, {0.68f, 0.58f, 0.44f}, true, PrimitiveShape::Cylinder);
        addBlock(world, "mansion_pillar_right", {11.5f, 1.65f, 0.f}, {0.38f, 1.65f, 0.38f}, {0.68f, 0.58f, 0.44f}, true, PrimitiveShape::Cylinder);
        addBlock(world, "mansion_chandelier", {0.f, 3.1f, 0.f}, {0.82f, 0.18f, 0.82f}, {0.88f, 0.72f, 0.38f}, false, PrimitiveShape::Sphere);
        addBlock(world, "mansion_fireplace", {0.f, 0.92f, -11.8f}, {2.25f, 0.92f, 0.34f}, {0.25f, 0.21f, 0.19f});
        addBlock(world, "mansion_fire_glow", {0.f, 0.72f, -11.42f}, {0.75f, 0.54f, 0.06f}, {0.92f, 0.31f, 0.12f}, false);
        addBlock(world, "mansion_rug", {0.f, 0.03f, 2.f}, {3.4f, 0.03f, 4.6f}, {0.48f, 0.15f, 0.18f}, false);
    } else {
        // Neon Plaza: kiosks, arcade counters and low cover around an open plaza.
        addBlock(world, "neon_kiosk_a", {-7.f, 0.65f, -5.f}, {2.2f, 0.65f, 0.75f}, {0.23f, 0.16f, 0.55f});
        addBlock(world, "neon_kiosk_b", {7.f, 0.65f, 5.f}, {2.2f, 0.65f, 0.75f}, {0.55f, 0.16f, 0.39f});
        addBlock(world, "neon_arcade_left", {-8.f, 0.9f, 5.f}, {0.6f, 0.9f, 2.5f}, {0.13f, 0.54f, 0.62f});
        addBlock(world, "neon_arcade_right", {8.f, 0.9f, -5.f}, {0.6f, 0.9f, 2.5f}, {0.13f, 0.54f, 0.62f});
        addBlock(world, "neon_stage", {0.f, 0.4f, -9.f}, {3.5f, 0.4f, 1.1f}, {0.57f, 0.19f, 0.66f});
        addBlock(world, "neon_center_cover", {0.f, 0.55f, 3.f}, {2.6f, 0.55f, 0.55f}, {0.16f, 0.36f, 0.62f});
        addBlock(world, "neon_lamp_left", {-12.f, 1.8f, -2.f}, {0.12f, 1.8f, 0.12f}, {0.12f, 0.18f, 0.27f}, false, PrimitiveShape::Cylinder);
        addBlock(world, "neon_lamp_glow_left", {-12.f, 3.65f, -2.f}, {0.42f, 0.12f, 0.42f}, {0.18f, 0.83f, 0.98f}, false, PrimitiveShape::Sphere);
        addBlock(world, "neon_lamp_right", {12.f, 1.8f, 2.f}, {0.12f, 1.8f, 0.12f}, {0.12f, 0.18f, 0.27f}, false, PrimitiveShape::Cylinder);
        addBlock(world, "neon_lamp_glow_right", {12.f, 3.65f, 2.f}, {0.42f, 0.12f, 0.42f}, {0.98f, 0.28f, 0.76f}, false, PrimitiveShape::Sphere);
        addBlock(world, "neon_arcade_top", {-8.f, 2.f, 6.8f}, {1.15f, 0.10f, 0.65f}, {0.15f, 0.82f, 0.94f}, false);
        addBlock(world, "neon_bench", {7.f, 0.48f, 9.f}, {1.6f, 0.12f, 0.45f}, {0.12f, 0.20f, 0.31f});
        addBlock(world, "neon_bench_back", {7.f, 1.02f, 9.42f}, {1.6f, 0.42f, 0.12f}, {0.18f, 0.32f, 0.46f});
    }
    // Keep the distinct Robad lounge and voting kiosks beside every arena so
    // eliminated players can return to the lobby without interrupting the round.
    addOfflineMurderLobby(world, offlineMurderLobbySpawn().x);
}

Vec3 flingFanPlatformCenter(int index) {
    static const float laneOffsets[6] = {-1.45f, 1.45f, 0.0f, -1.65f, 1.65f, 0.0f};
    const int safeIndex = std::max(0, std::min(23, index));
    return {laneOffsets[safeIndex % 6], 0.34f + static_cast<float>(safeIndex) * 0.27f,
            -0.30f + static_cast<float>(safeIndex) * 2.25f};
}

void setupFlingFanGameWorld(PhysicsWorld& world) {
    const Vec3 palette[8] = {
        {0.20f, 0.78f, 0.98f}, {0.27f, 0.94f, 0.62f},
        {0.98f, 0.84f, 0.22f}, {0.98f, 0.47f, 0.16f},
        {0.95f, 0.28f, 0.43f}, {0.76f, 0.34f, 0.96f},
        {0.35f, 0.42f, 0.98f}, {0.22f, 0.85f, 0.91f}
    };
    addBlock(world, "fling_fan_start_platform", {0.f, -0.12f, -5.1f},
             {3.4f, 0.12f, 3.1f}, {0.18f, 0.56f, 0.98f});
    addBlock(world, "fling_fan_bottom_recovery_floor", {0.f, -20.2f, 24.f},
             {6.2f, 0.25f, 36.f}, {0.19f, 0.24f, 0.34f});
    addBlock(world, "fling_fan_left_tower_wall", {-5.15f, 8.2f, 24.5f},
             {0.18f, 8.5f, 33.f}, {0.13f, 0.19f, 0.29f}, false);
    addBlock(world, "fling_fan_right_tower_wall", {5.15f, 8.2f, 24.5f},
             {0.18f, 8.5f, 33.f}, {0.13f, 0.19f, 0.29f}, false);
    addBlock(world, "fling_fan_back_wall", {0.f, 8.2f, 58.f},
             {5.3f, 8.5f, 0.22f}, {0.10f, 0.16f, 0.25f}, false);
    for (int i = 0; i < 24; ++i) {
        const Vec3 platform = flingFanPlatformCenter(i);
        const std::string id = "fling_fan_class_platform_" + std::to_string(i + 1);
        const std::string trim = "fling_fan_class_trim_" + std::to_string(i + 1);
        const std::string marker = "fling_fan_class_marker_" + std::to_string(i + 1);
        addBlock(world, id.c_str(), platform, {0.88f, 0.14f, 0.96f},
                 palette[i % 8], true, PrimitiveShape::Box, WorldMaterial::Solid);
        addBlock(world, trim.c_str(), {platform.x, platform.y - 0.17f, platform.z},
                 {0.93f, 0.035f, 1.01f}, {0.92f, 0.96f, 1.0f}, false);
        addBlock(world, marker.c_str(),
                 {platform.x < 0.f ? -3.95f : 3.95f, platform.y + 0.38f, platform.z},
                 {0.10f, 0.38f, 0.10f}, palette[(i / 3) % 8], false,
                 PrimitiveShape::Cylinder);
        if ((i + 1) % 4 == 0) {
            const std::string checkpoint = "fling_fan_checkpoint_" + std::to_string(i + 1);
            addBlock(world, checkpoint.c_str(), {platform.x, platform.y - 0.24f, platform.z},
                     {0.62f, 0.045f, 0.70f}, {0.98f, 0.88f, 0.30f}, false);
        }
        if (i == 4 || i == 10 || i == 16 || i == 22) {
            const std::string pusher = "fling_fan_moving_fling_bar_" + std::to_string(i + 1);
            addBlock(world, pusher.c_str(), {0.f, platform.y + 1.25f, platform.z + 0.10f},
                     {1.55f, 0.34f, 0.20f}, {1.f, 0.30f, 0.14f});
            world.setBlockMotion(pusher, {7.5f, 0.f, 0.f});
        }
    }
    const Vec3 finalPlatform = flingFanPlatformCenter(23);
    addBlock(world, "fling_fan_finish_platform",
             {finalPlatform.x, finalPlatform.y + 0.45f, finalPlatform.z + 2.6f},
             {2.5f, 0.16f, 2.5f}, {0.16f, 0.82f, 0.39f});
    addBlock(world, "fling_fan_finish_beacon",
             {finalPlatform.x, finalPlatform.y + 2.0f, finalPlatform.z + 2.6f},
             {0.22f, 1.4f, 0.22f}, {0.20f, 0.92f, 0.98f}, false,
             PrimitiveShape::Cylinder);
}

void setupOfflineWorld(GameState& gs) {
    gs.world.clearBlocks();
    gs.remotePlayers.clear();
    gs.remoteIndices.clear();
    gs.offlineBots.clear();
    gs.offlineMurder = OfflineMurderState{};
    gs.flingSystem.reset();
    gs.flingTutorialStep = -1;
    gs.christmasGiftFound.fill(false);
    gs.christmasGiftsCollected = 0;
    gs.christmasEventElapsed = 0.f;
    gs.christmasStoryStage = ChristmasStoryStage::Inactive;
    gs.christmasStoryStageTimer = 0.f;
    gs.christmasCameraFocusActive = false;
    gs.christmasCameraFocus = {};
    gs.christmasHudLastPublished = -1;
    gs.flingFanCurrentClass = 0;
    gs.flingFanCheckpointClass = 0;
    gs.flingFanLastPublishedClass = -1;

    if (gs.gameId == "fling-fan-game") {
        setupFlingFanGameWorld(gs.world);
    } else if (gs.gameId == "christmas-event-2026") {
        setupChristmasEventWorld(gs.world);
    } else if (gs.gameId == "murder-mystery") {
        setupOfflineMurderLobbyWorld(gs.world);
    } else if (gs.gameId == "classic-obby") {
        setupWorld(gs.world);
    } else if (gs.gameId == "fling-control-training") {
        addBlock(gs.world, "fling_training_ground", {0.f, -0.30f, 60.f},
                 {40.f, 0.30f, 100.f}, {0.22f, 0.55f, 0.27f});
        addBlock(gs.world, "fling_training_start", {0.f, 0.05f, 0.f},
                 {5.f, 0.05f, 7.f}, {0.12f, 0.47f, 0.92f});
        addBlock(gs.world, "fling_training_pusher", {0.f, 1.20f, -7.f},
                 {1.75f, 1.15f, 0.55f}, {0.98f, 0.47f, 0.12f});
        gs.world.setBlockMotion("fling_training_pusher", {0.f, 0.f, 14.5f});
        for (int i = 0; i < 6; ++i) {
            const float z = 13.f + static_cast<float>(i) * 10.f;
            const std::string marker = "fling_training_lane_" + std::to_string(i);
            addBlock(gs.world, marker.c_str(), {0.f, 0.015f, z},
                     {0.22f, 0.015f, 2.2f}, {0.15f, 0.68f, 0.92f}, false);
        }
        addBlock(gs.world, "fling_training_landing_pad", {0.f, 0.09f, 108.f},
                 {12.f, 0.09f, 42.f}, {0.16f, 0.77f, 0.39f});
        addBlock(gs.world, "fling_training_beacon_left", {-12.f, 2.8f, 69.f},
                 {0.28f, 2.8f, 0.28f}, {0.12f, 0.78f, 0.55f}, false,
                 PrimitiveShape::Cylinder);
        addBlock(gs.world, "fling_training_beacon_right", {12.f, 2.8f, 147.f},
                 {0.28f, 2.8f, 0.28f}, {0.12f, 0.78f, 0.55f}, false,
                 PrimitiveShape::Cylinder);
        addBlock(gs.world, "fling_training_beacon_top", {0.f, 5.7f, 108.f},
                 {0.28f, 0.18f, 39.f}, {0.12f, 0.78f, 0.55f}, false);
    } else if (gs.gameId == "obby-tower") {
        addBlock(gs.world, "tower_start", {0.f, -0.02f, -5.f}, {2.0f, 0.08f, 2.0f}, {0.18f, 0.56f, 0.94f});
        for (int i = 0; i < 24; ++i) {
            const float side = (i % 2 == 0) ? -1.25f : 1.25f;
            const float z = -1.5f + static_cast<float>(i) * 1.65f;
            const float y = 0.30f + static_cast<float>(i) * 0.31f;
            const std::string id = "tower_precision_" + std::to_string(i);
            addBlock(gs.world, id.c_str(), {side, y, z}, {1.05f, 0.14f, 1.0f},
                     i % 3 == 0 ? Vec3{0.95f, 0.68f, 0.12f} : Vec3{0.18f, 0.50f, 0.92f});
            if (i % 4 == 3) {
                const std::string hazard = "tower_gate_" + std::to_string(i);
                addBlock(gs.world, hazard.c_str(), {0.f, y + 0.8f, z + 0.65f},
                         {0.10f, 0.72f, 0.65f}, {0.90f, 0.20f, 0.17f}, false);
            }
        }
        addBlock(gs.world, "tower_finish", {0.f, 8.2f, 38.2f}, {2.2f, 0.20f, 2.2f}, {0.15f, 0.78f, 0.36f});
    } else if (gs.gameId == "obby-lava") {
        addBlock(gs.world, "lava_start", {0.f, -0.02f, -5.f}, {2.0f, 0.08f, 2.0f}, {0.20f, 0.55f, 0.94f});
        for (int i = 0; i < 18; ++i) {
            const float x = std::sin(static_cast<float>(i) * 0.72f) * 2.1f;
            const float z = -1.8f + static_cast<float>(i) * 2.05f;
            const float y = 0.22f + static_cast<float>(i) * 0.16f;
            const std::string island = "lava_island_" + std::to_string(i);
            addBlock(gs.world, island.c_str(), {x, y, z}, {1.15f, 0.16f, 1.15f},
                     i % 2 == 0 ? Vec3{0.96f, 0.66f, 0.12f} : Vec3{0.16f, 0.48f, 0.92f});
            const std::string lava = "lava_rail_" + std::to_string(i);
            addBlock(gs.world, lava.c_str(), {x + 0.95f, y - 0.02f, z},
                     {0.16f, 0.22f, 1.3f}, {0.95f, 0.12f, 0.06f}, false);
        }
        addBlock(gs.world, "lava_finish", {0.f, 3.35f, 36.5f}, {2.3f, 0.2f, 2.3f}, {0.20f, 0.78f, 0.33f});
    } else if (gs.gameId == "obby-precision") {
        addBlock(gs.world, "precision_start", {0.f, -0.02f, -5.f}, {1.8f, 0.08f, 1.8f}, {0.18f, 0.56f, 0.94f});
        for (int i = 0; i < 30; ++i) {
            const float x = std::sin(static_cast<float>(i) * 0.48f) * 2.8f;
            const float z = -2.f + static_cast<float>(i) * 1.45f;
            const float y = 0.18f + static_cast<float>(i) * 0.13f;
            const std::string id = "precision_tile_" + std::to_string(i);
            addBlock(gs.world, id.c_str(), {x, y, z}, {0.72f, 0.12f, 0.72f},
                     i % 2 == 0 ? Vec3{0.18f, 0.55f, 0.94f} : Vec3{0.96f, 0.68f, 0.12f});
        }
        addBlock(gs.world, "precision_finish", {0.f, 4.1f, 42.f}, {2.0f, 0.18f, 2.0f}, {0.18f, 0.76f, 0.34f});
    } else if (gs.gameId == "avatar-house") {
        addBlock(gs.world, "avatar_house_floor", {0.f, -0.25f, 0.f}, {9.f, 0.25f, 9.f}, {0.24f, 0.56f, 0.38f});
        addBlock(gs.world, "avatar_house_back_wall", {0.f, 2.4f, 8.7f}, {9.f, 2.4f, 0.18f}, {0.34f, 0.72f, 0.88f}, false);
        addBlock(gs.world, "avatar_house_left_wall", {-8.7f, 2.4f, 0.f}, {0.18f, 2.4f, 9.f}, {0.34f, 0.72f, 0.88f}, false);
        addBlock(gs.world, "avatar_house_right_wall", {8.7f, 2.4f, 0.f}, {0.18f, 2.4f, 9.f}, {0.34f, 0.72f, 0.88f}, false);
        addBlock(gs.world, "avatar_house_sofa", {-4.5f, 0.48f, 2.2f}, {2.2f, 0.48f, 1.0f}, {0.82f, 0.38f, 0.18f}, false);
        addBlock(gs.world, "avatar_house_table", {3.8f, 0.38f, 1.8f}, {1.8f, 0.12f, 1.2f}, {0.46f, 0.27f, 0.14f}, false);
        addBlock(gs.world, "avatar_house_mirror", {0.f, 1.9f, 8.45f}, {2.1f, 1.5f, 0.05f}, {0.35f, 0.86f, 0.98f}, false);
        addBlock(gs.world, "avatar_house_plinth", {0.f, 0.15f, -3.5f}, {2.2f, 0.15f, 2.2f}, {0.12f, 0.38f, 0.82f});
    } else if (gs.gameId == "classic-stairs") {
        addBlock(gs.world, "offline_stairs_ground", {0.f, -0.25f, 0.f},
                 {42.f, 0.25f, 42.f}, {0.22f, 0.57f, 0.24f});
        addBlock(gs.world, "offline_stairs_spawn", {0.f, 0.02f, -4.f},
                 {2.1f, 0.02f, 2.1f}, {0.33f, 0.68f, 0.32f}, false);
        for (int i = 0; i < 12; ++i) {
            const std::string id = "offline_stair_" + std::to_string(i);
            const float z = 3.f + static_cast<float>(i) * 2.2f;
            const float y = 0.24f + static_cast<float>(i) * 0.42f;
            addBlock(gs.world, id.c_str(), {0.f, y, z},
                     {2.5f, 0.24f, 1.05f},
                     i % 2 == 0 ? Vec3{0.16f, 0.48f, 0.88f} : Vec3{0.92f, 0.67f, 0.13f});
        }
        addBlock(gs.world, "offline_stairs_finish", {0.f, 5.55f, 30.f},
                 {5.f, 0.35f, 3.f}, {0.18f, 0.68f, 0.34f});
    } else {
        addBlock(gs.world, "offline_baseplate_ground", {0.f, -0.25f, 0.f},
                 {42.f, 0.25f, 42.f}, {0.23f, 0.58f, 0.22f});
        addBlock(gs.world, "offline_baseplate_spawn", {0.f, 0.02f, -5.f},
                 {2.2f, 0.02f, 2.2f}, {0.36f, 0.66f, 0.30f}, false);
        for (int i = 0; i < 3; ++i) {
            const std::string id = "offline_classic_block_" + std::to_string(i);
            addBlock(gs.world, id.c_str(), {-5.f, 0.5f + static_cast<float>(i), 2.f},
                     {1.f, 0.5f, 1.f}, {0.72f - 0.07f * i, 0.72f - 0.07f * i, 0.68f - 0.07f * i});
        }
        for (int i = 0; i < 4; ++i) {
            const std::string trunk = "offline_tree_trunk_" + std::to_string(i);
            const std::string crown = "offline_tree_crown_" + std::to_string(i);
            const float x = -12.f + static_cast<float>(i) * 8.f;
            addBlock(gs.world, trunk.c_str(), {x, 0.8f, 7.f},
                     {0.23f, 0.8f, 0.23f}, {0.39f, 0.22f, 0.08f}, false);
            addBlock(gs.world, crown.c_str(), {x, 2.0f, 7.f},
                     {0.9f, 0.7f, 0.9f}, {0.10f, 0.48f, 0.15f}, false);
        }
    }

    gs.spawnPosition = gs.gameId == "murder-mystery"
            ? offlineMurderLobbySpawn()
            : (gs.gameId == "fling-fan-game"
                    ? Vec3{0.f, 0.90f, -5.1f}
                    : (gs.gameId == "christmas-event-2026"
                    ? Vec3{0.f, 0.90f, 20.f}
                    : (gs.gameId == "fling-control-training"
                    ? Vec3{0.f, 0.90f, 0.f}
                    : Vec3{0.f, 0.90f, gs.gameId == "classic-stairs" ? -4.f : -5.f})));
    gs.player.resetToSpawn(gs.spawnPosition);
    if (gs.gameId == "christmas-event-2026") {
        gs.christmasStoryStage = ChristmasStoryStage::SantaArrival;
        gs.christmasStoryStageTimer = 0.f;
        gs.christmasSavedCamera = gs.camera;
        gs.camera.setCinematicPose(-0.92f, 0.37f, 15.5f);
        gs.christmasCameraFocus = {0.f, 15.0f, -36.f};
        gs.christmasCameraFocusActive = true;
        setSantaHappy(gs.world, false);
        moveSantaSleigh(gs.world, {0.f, 12.5f, -36.f});
        for (int i = 0; i < 10; ++i) {
            const Vec3 startGift{(static_cast<float>(i) - 4.5f) * 0.34f,
                                 16.1f, -35.9f};
            moveChristmasPresent(gs.world, i, startGift, false);
        }
    }
    gs.worldLoaded = true;
    gs.worldLoadFailed = false;
    gs.worldRequestPending = false;
    gs.worldTransferStarted = false;
    gs.nativeSocketConnected = false;
    if (gs.gameId == "murder-mystery") createOfflineBots(gs);
    else gs.offlineBots.clear();
}

void publishFlingControlTutorialStep(GameState& gs, android_app* app, int step) {
    if (gs.gameId != "fling-control-training") return;
    step = std::max(0, std::min(4, step));
    if (gs.flingTutorialStep == step) return;
    gs.flingTutorialStep = step;

    static const char* titles[] = {
        "PASO 1/4 · PREPÁRATE",
        "PASO 2/4 · DIRIGE EL FLING",
        "PASO 3/4 · CORRIGE EL RUMBO",
        "PASO 4/4 · RECUPERACIÓN",
        "¡ENTRENAMIENTO COMPLETADO!"
    };
    static const char* instructions[] = {
        "Quédate en la plataforma azul. El impulsor naranja se acerca y su choque real iniciará el Fling. El joystick izquierdo controla tu movimiento.",
        "¡Ya estás en el aire! Mantén el joystick izquierdo hacia delante, en dirección a la pista verde. Izquierda y derecha corrigen el lado; adelante y atrás ajustan la profundidad respecto a la cámara.",
        "Haz correcciones pequeñas mientras vuelas. La pista verde queda justo delante de la plataforma azul. Guía el avatar hacia ella sin borrar el impulso del choque.",
        "Al aterrizar empieza la recuperación de 0,8 segundos. Puedes volver a moverte durante ella; después podrás repetir la práctica.",
        "Has practicado el control del Fling. Pulsa RESET para reiniciar el impulsor y volver a intentarlo."
    };
    const std::string payload = std::to_string(step) + "|" + titles[step] + "|" + instructions[step];
    callActivityString(app, "onFlingTutorialStep", payload);
}

void resetFlingControlTraining(GameState& gs, android_app* app) {
    if (gs.gameId != "fling-control-training") return;
    gs.player.resetToSpawn(gs.spawnPosition);
    gs.flingSystem.reset();
    gs.world.setBlockPosition("fling_training_pusher", {0.f, 1.20f, -7.f});
    gs.world.setBlockMotion("fling_training_pusher", {0.f, 0.f, 14.5f});
    gs.jumpQueued = false;
    gs.previousAnimState = AnimState::Normal;
    gs.flingTutorialStep = -1;
    publishFlingControlTutorialStep(gs, app, 0);
}

void updateFlingFanGame(GameState& gs, android_app* app) {
    if (!gs.offlineMode || gs.gameId != "fling-fan-game") return;
    const float playerFeetY = gs.player.body.position.y - gs.player.body.height * 0.5f;
    if (gs.player.anim.state() == AnimState::Normal) {
        for (int i = gs.flingFanCurrentClass; i < 24; ++i) {
            const Vec3 platform = flingFanPlatformCenter(i);
            const float platformTop = platform.y + 0.14f;
            const bool overPlatform = std::fabs(gs.player.body.position.x - platform.x) <= 1.22f &&
                    std::fabs(gs.player.body.position.z - platform.z) <= 1.30f;
            const bool groundedOnPlatform = std::fabs(playerFeetY - platformTop) <= 0.20f &&
                    std::fabs(gs.player.body.velocity.y) < 0.45f;
            if (!overPlatform || !groundedOnPlatform) continue;
            gs.flingFanCurrentClass = i + 1;
            if (gs.flingFanCurrentClass % 4 == 0 || gs.flingFanCurrentClass == 24) {
                gs.flingFanCheckpointClass = gs.flingFanCurrentClass;
                gs.spawnPosition = {platform.x, platformTop + gs.player.body.height * 0.5f + 0.02f,
                                    platform.z};
            }
            break;
        }
    }
    if (gs.player.body.position.y < -18.f) {
        gs.player.resetToSpawn(gs.spawnPosition);
        gs.flingSystem.reset();
        gs.flingFanCurrentClass = gs.flingFanCheckpointClass;
        showJavaChatMessage(app, gs.flingFanCheckpointClass > 0
                ? "Caíste. Vuelves al último checkpoint de la torre."
                : "Caíste. Vuelve a intentar el primer salto.");
    }
    if (gs.flingFanLastPublishedClass != gs.flingFanCurrentClass) {
        gs.flingFanLastPublishedClass = gs.flingFanCurrentClass;
        const std::string progress = std::to_string(std::max(1, gs.flingFanCurrentClass)) + "|" +
                std::to_string(gs.flingFanCheckpointClass);
        callActivityString(app, "onFlingFanClassUpdate", progress);
        if (gs.flingFanCurrentClass == 24)
            showJavaChatMessage(app, "¡Completaste las 24 clases de Fling Fan Game!");
    }
}

void updateFlingControlTraining(GameState& gs, android_app* app) {
    if (!gs.offlineMode || gs.gameId != "fling-control-training") return;
    const AnimState state = gs.player.anim.state();
    if (state == AnimState::Flinging) {
        if (gs.flingTutorialStep < 1) {
            publishFlingControlTutorialStep(gs, app, 1);
        } else if (gs.flingTutorialStep < 2 && gs.player.anim.stateTime() >= 0.95f) {
            publishFlingControlTutorialStep(gs, app, 2);
        }
    } else if (state == AnimState::GettingUp && gs.flingTutorialStep < 3) {
        publishFlingControlTutorialStep(gs, app, 3);
    } else if (state == AnimState::Normal && gs.flingTutorialStep == 3) {
        publishFlingControlTutorialStep(gs, app, 4);
    }
}

Character makeRemoteCharacter(const std::string& name) {
    Character remote;
    remote.playerName = name;
    const size_t hash = std::hash<std::string>{}(name);
    const Vec3 shirts[] = {
        {0.08f, 0.34f, 0.86f}, {0.78f, 0.15f, 0.16f},
        {0.48f, 0.20f, 0.78f}, {0.06f, 0.55f, 0.62f},
        {0.90f, 0.42f, 0.08f}
    };
    remote.torsoColor = shirts[hash % (sizeof(shirts) / sizeof(shirts[0]))];
    remote.legColor = (hash & 1) ? Vec3{0.16f, 0.48f, 0.18f} : Vec3{0.12f, 0.25f, 0.62f};
    return remote;
}

uint32_t nextBotRandom(OfflineBot& bot) {
    bot.randomState = bot.randomState * 1664525u + 1013904223u;
    return bot.randomState;
}

float horizontalDistance(const Vec3& a, const Vec3& b) {
    const float dx = a.x - b.x;
    const float dz = a.z - b.z;
    return std::sqrt(dx * dx + dz * dz);
}

bool offlineMurderHasLineOfSight(const PhysicsWorld& world,
                                 const Vec3& from, const Vec3& to) {
    return !world.raycast({from.x, from.y + 0.56f, from.z},
                          {to.x, to.y + 0.56f, to.z}, 0.045f);
}

bool offlineMurderCanSeeTarget(const PhysicsWorld& world, const Vec3& origin,
                               float facingYaw, const Vec3& target,
                               float maxRange = 24.f) {
    const Vec3 eye{origin.x, origin.y + 0.56f, origin.z};
    const Vec3 targetEye{target.x, target.y + 0.56f, target.z};
    const Vec3 delta{targetEye.x - eye.x, 0.f, targetEye.z - eye.z};
    const float distance = delta.length();
    if (distance < 0.15f || distance > maxRange) return false;
    const Vec3 forward{std::sin(facingYaw), 0.f, std::cos(facingYaw)};
    if (Vec3::dot(forward, delta.normalized()) < 0.50f) return false;
    return offlineMurderHasLineOfSight(world, eye, targetEye);
}

bool offlineMurderKillerPosition(const GameState& gs, Vec3& outPosition) {
    const OfflineMurderState& murder = gs.offlineMurder;
    if (!murder.active || murder.phase != OfflineMurderPhase::Playing) return false;
    if (murder.killerIsPlayer) {
        if (!murder.playerAlive) return false;
        outPosition = gs.player.body.position;
        return true;
    }
    if (murder.killerBotIndex < 0 ||
            static_cast<size_t>(murder.killerBotIndex) >= gs.offlineBots.size()) return false;
    const OfflineBot& killer = gs.offlineBots[static_cast<size_t>(murder.killerBotIndex)];
    if (!killer.alive || killer.characterIndex >= gs.remotePlayers.size()) return false;
    outPosition = gs.remotePlayers[killer.characterIndex].body.position;
    return true;
}

bool offlineMurderTargetForBot(const GameState& gs, size_t botIndex,
                               const Character& npc, Vec3& outTarget) {
    const OfflineMurderState& murder = gs.offlineMurder;
    if (!murder.active || murder.phase != OfflineMurderPhase::Playing ||
            botIndex >= gs.offlineBots.size()) return false;
    const OfflineBot& bot = gs.offlineBots[botIndex];
    if (!bot.alive) return false;

    if (bot.role == OfflineMurderRole::Killer) {
        // The sheriff's blaster is the primary threat: chase that visible role
        // before switching to innocents, even when an innocent is closer.
        if (murder.playerAlive && murder.playerRole == OfflineMurderRole::Sheriff &&
                offlineMurderCanSeeTarget(gs.world, npc.body.position, npc.yaw(),
                                           gs.player.body.position)) {
            outTarget = gs.player.body.position;
            return true;
        }
        for (size_t other = 0; other < gs.offlineBots.size(); ++other) {
            if (other == botIndex || !gs.offlineBots[other].alive ||
                    gs.offlineBots[other].role != OfflineMurderRole::Sheriff ||
                    gs.offlineBots[other].characterIndex >= gs.remotePlayers.size()) continue;
            const Vec3 sheriff = gs.remotePlayers[gs.offlineBots[other].characterIndex].body.position;
            if (offlineMurderCanSeeTarget(gs.world, npc.body.position, npc.yaw(), sheriff)) {
                outTarget = sheriff;
                return true;
            }
        }

        float nearestDistance = 100000.f;
        bool found = false;
        if (murder.playerAlive && murder.playerRole != OfflineMurderRole::Killer &&
                offlineMurderCanSeeTarget(gs.world, npc.body.position, npc.yaw(),
                                           gs.player.body.position)) {
            nearestDistance = horizontalDistance(npc.body.position, gs.player.body.position);
            outTarget = gs.player.body.position;
            found = true;
        }
        for (size_t other = 0; other < gs.offlineBots.size(); ++other) {
            if (other == botIndex || !gs.offlineBots[other].alive ||
                    gs.offlineBots[other].role == OfflineMurderRole::Killer ||
                    gs.offlineBots[other].characterIndex >= gs.remotePlayers.size()) continue;
            const Vec3 candidate = gs.remotePlayers[gs.offlineBots[other].characterIndex].body.position;
            if (!offlineMurderCanSeeTarget(gs.world, npc.body.position, npc.yaw(), candidate)) continue;
            const float distance = horizontalDistance(npc.body.position, candidate);
            if (distance < nearestDistance) {
                nearestDistance = distance;
                outTarget = candidate;
                found = true;
            }
        }
        return found;
    }

    Vec3 killerPosition{};
    if (!offlineMurderKillerPosition(gs, killerPosition) ||
            !offlineMurderCanSeeTarget(gs.world, npc.body.position, npc.yaw(), killerPosition)) {
        return false;
    }
    if (bot.role == OfflineMurderRole::Sheriff) {
        outTarget = killerPosition;
        return true;
    }

    Vec3 away{npc.body.position.x - killerPosition.x, 0.f,
              npc.body.position.z - killerPosition.z};
    if (away.length() < 0.15f) {
        const float angle = static_cast<float>(botIndex) * 2.39996323f;
        away = {std::cos(angle), 0.f, std::sin(angle)};
    }
    outTarget = npc.body.position + away.normalized() * 7.5f;
    return true;
}


void createOfflineBots(GameState& gs) {
    gs.offlineBots.clear();
    gs.remotePlayers.clear();
    gs.remoteIndices.clear();

    constexpr int BOT_COUNT = 10;
    const Vec3 playerPosition = gs.player.body.position;
    const float yaw = gs.player.yaw();
    const Vec3 right{std::cos(yaw), 0.f, -std::sin(yaw)};
    const Vec3 backward{-std::sin(yaw), 0.f, -std::cos(yaw)};

    gs.remotePlayers.reserve(BOT_COUNT);
    gs.offlineBots.reserve(BOT_COUNT);

    for (int i = 0; i < BOT_COUNT; ++i) {
        const int column = (i % 5) - 2;
        const int row = i / 5;
        Vec3 spawn = playerPosition + right * (static_cast<float>(column) * 0.86f)
                   + backward * (2.05f + static_cast<float>(row) * 1.05f);
        float supportTop = 0.f;
        bool supported = gs.world.findSupportHeight(spawn.x, spawn.z, 0.30f, supportTop);

        // Narrow maps such as the offline stairs need a compact fallback
        // formation. Every spawn is checked against an actual support surface.
        for (int attempt = 0; !supported && attempt < 16; ++attempt) {
            const float angle = static_cast<float>(i) * 2.39996323f
                              + static_cast<float>(attempt) * 0.78539816f;
            const float radius = 0.55f + static_cast<float>(attempt / 8) * 0.35f;
            spawn = playerPosition + Vec3{std::cos(angle) * radius, 0.f,
                                          std::sin(angle) * radius};
            supported = gs.world.findSupportHeight(spawn.x, spawn.z, 0.30f, supportTop);
        }
        if (!supported) {
            spawn = playerPosition;
            gs.world.findSupportHeight(spawn.x, spawn.z, 0.30f, supportTop);
        }

        const std::string name = "Bot " + (i + 1 < 10 ? std::string("0") : std::string(""))
                               + std::to_string(i + 1);
        Character character = makeRemoteCharacter(name);
        character.resetToSpawn({spawn.x, supportTop + character.body.height * 0.5f, spawn.z});
        character.walkSpeed = 2.75f;
        const size_t characterIndex = gs.remotePlayers.size();
        gs.remotePlayers.push_back(std::move(character));

        OfflineBot bot;
        bot.characterIndex = characterIndex;
        bot.randomState = 0x9E3779B9u ^ static_cast<uint32_t>((i + 1) * 7919);
        bot.alive = true;
        bot.role = OfflineMurderRole::Innocent;
        bot.thinkTimer = static_cast<float>(i % 4) * 0.035f;
        bot.chatTimer = 3.5f + static_cast<float>(i) * 1.15f;
        gs.offlineBots.push_back(bot);
    }

    LOGI("offline companion AI ready: %d bots", BOT_COUNT);
}

void updateChristmasEvent(GameState& gs, android_app* app, float dt) {
    if (!gs.offlineMode || gs.gameId != "christmas-event-2026") return;
    const float safeDt = std::max(0.f, std::min(dt, 0.05f));
    gs.christmasEventElapsed += safeDt;
    gs.christmasStoryStageTimer += safeDt;

    const Vec3 santaStart{0.f, 12.5f, -36.f};
    const Vec3 santaCruise{0.f, 12.5f, -12.f};
    const Vec3 santaMeeting{0.f, 8.5f, -8.f};
    auto smooth = [](float t) {
        t = std::clamp(t, 0.f, 1.f);
        return t * t * (3.f - 2.f * t);
    };
    auto lerp = [](float a, float b, float t) { return a + (b - a) * t; };
    auto notifyMessage = [&](const std::string& message) {
        callActivityString(app, "onChristmasCutsceneMessage", message);
    };
    auto setHud = [&](int count) {
        if (gs.christmasHudLastPublished == count) return;
        gs.christmasHudLastPublished = count;
        callActivityString(app, "onChristmasGiftHudProgress", std::to_string(count));
    };
    auto keepPlayerStill = [&]() {
        const Vec3 heldPosition = gs.player.body.position;
        gs.player.applyMoveInput({}, safeDt);
        gs.player.update(gs.flingSystem, gs.world, safeDt, true);
        gs.player.body.position = heldPosition;
        gs.player.body.velocity = {};
        gs.player.applyMoveInput({}, safeDt);
    };

    switch (gs.christmasStoryStage) {
        case ChristmasStoryStage::SantaArrival: {
            const float t = smooth(gs.christmasStoryStageTimer / 4.25f);
            const Vec3 sleigh{
                lerp(santaStart.x, santaCruise.x, t),
                santaStart.y + std::sin(t * 3.14159265f) * 1.15f,
                lerp(santaStart.z, santaCruise.z, t)
            };
            moveSantaSleigh(gs.world, sleigh);
            gs.christmasCameraFocus = sleigh + Vec3{0.f, 2.0f, 0.f};
            gs.camera.setCinematicPose(-0.93f, 0.35f, 15.5f);
            if (gs.christmasStoryStageTimer >= 4.25f) {
                gs.christmasStoryStage = ChristmasStoryStage::GiftsFalling;
                gs.christmasStoryStageTimer = 0.f;
                notifyMessage("¡Oh, no! ¡Se me cayeron los regalos!");
                moveSantaSleigh(gs.world, santaCruise);
            }
            break;
        }
        case ChristmasStoryStage::GiftsFalling: {
            constexpr float fallDuration = 3.25f;
            const float t = smooth(gs.christmasStoryStageTimer / fallDuration);
            Vec3 cameraCenter{};
            for (int i = 0; i < 10; ++i) {
                const Vec3 target = christmasGiftPosition(i);
                const float spread = static_cast<float>(i) - 4.5f;
                const Vec3 startGift{santaCruise.x + spread * 0.28f,
                                     15.2f + (i % 3) * 0.55f,
                                     santaCruise.z + ((i % 2) ? 0.7f : -0.7f)};
                const Vec3 position{
                    lerp(startGift.x, target.x, t),
                    lerp(startGift.y, target.y, t) + std::sin(t * 3.14159265f) * (3.4f + (i % 3) * 0.45f),
                    lerp(startGift.z, target.z, t)
                };
                moveChristmasPresent(gs.world, i, position, true);
                cameraCenter += position;
            }
            cameraCenter = cameraCenter * 0.1f;
            gs.christmasCameraFocus = cameraCenter + Vec3{0.f, 1.5f, 0.f};
            gs.camera.setCinematicPose(-0.55f, 0.52f, 34.f);
            if (gs.christmasStoryStageTimer >= fallDuration) {
                for (int i = 0; i < 10; ++i) {
                    moveChristmasPresent(gs.world, i, christmasGiftPosition(i), true);
                }
                gs.christmasStoryStage = ChristmasStoryStage::PlayerReaction;
                gs.christmasStoryStageTimer = 0.f;
                gs.christmasCameraFocus = gs.player.body.position;
                gs.camera.setCinematicPose(-0.68f, 0.30f, 8.8f);
                setHud(0);
                notifyMessage("¡Ay, no! ¡Tenemos que conseguir los regalos para Santa!");
            }
            break;
        }
        case ChristmasStoryStage::PlayerReaction:
            keepPlayerStill();
            gs.christmasCameraFocus = gs.player.body.position;
            if (gs.christmasStoryStageTimer >= 2.8f) {
                gs.christmasStoryStage = ChristmasStoryStage::Collecting;
                gs.christmasStoryStageTimer = 0.f;
                gs.camera = gs.christmasSavedCamera;
                gs.christmasCameraFocusActive = false;
                notifyMessage("");
                setHud(0);
            }
            break;

        case ChristmasStoryStage::Collecting: {
            static const Vec3 giftPositions[10] = {
                {-15.f, 0.48f, -14.f}, {-8.f, 0.48f, -19.f}, {8.f, 0.48f, -18.f},
                {15.f, 0.48f, -5.f}, {-29.f, 0.48f, -50.f}, {22.f, 0.48f, -64.f},
                {49.f, 0.48f, -34.f}, {-43.f, 0.48f, 59.f}, {-59.f, 0.48f, -7.f},
                {16.f, 0.48f, 69.f}
            };
            for (int i = 0; i < 10; ++i) {
                if (gs.christmasGiftFound[static_cast<size_t>(i)]) continue;
                const Vec3 delta = giftPositions[i] - gs.player.body.position;
                if (delta.x * delta.x + delta.z * delta.z > 2.25f || std::fabs(delta.y) > 2.0f) continue;
                gs.christmasGiftFound[static_cast<size_t>(i)] = true;
                ++gs.christmasGiftsCollected;
                const std::string prefix = "christmas_gift_" + std::to_string(i);
                gs.world.setBlockVisible(prefix + "_body", false);
                gs.world.setBlockVisible(prefix + "_ribbon_vertical", false);
                gs.world.setBlockVisible(prefix + "_ribbon_horizontal", false);
                gs.world.setBlockVisible(prefix + "_bow", false);
                setHud(gs.christmasGiftsCollected);
                showJavaChatMessage(app, "¡Regalo recogido! " +
                        std::to_string(gs.christmasGiftsCollected) + "/10");
            }
            if (gs.christmasGiftsCollected >= 10) {
                gs.christmasStoryStage = ChristmasStoryStage::Delivering;
                gs.christmasStoryStageTimer = 0.f;
                gs.christmasSavedCamera = gs.camera; // Save the player's latest orbit before the final cutscene.
                gs.christmasDeliveryStart = gs.player.body.position;
                gs.christmasCameraFocus = gs.player.body.position;
                gs.christmasCameraFocusActive = true;
                gs.camera.setCinematicPose(-0.78f, 0.30f, 11.5f);
                moveSantaSleigh(gs.world, santaMeeting);
                notifyMessage("¡Los tenemos todos! ¡Vamos a devolvérselos a Santa!");
            }
            break;
        }

        case ChristmasStoryStage::Delivering: {
            constexpr float walkDuration = 6.2f;
            const float t = smooth(gs.christmasStoryStageTimer / walkDuration);
            const Vec3 meetingPoint{0.f, 0.90f, -1.8f};
            const Vec3 desiredPosition{
                lerp(gs.christmasDeliveryStart.x, meetingPoint.x, t),
                0.90f,
                lerp(gs.christmasDeliveryStart.z, meetingPoint.z, t)
            };
            Vec3 walkDirection = desiredPosition - gs.player.body.position;
            walkDirection.y = 0.f;
            if (walkDirection.length() > 0.01f) {
                const float walkLength = walkDirection.length();
                walkDirection = walkDirection * (1.f / walkLength);
                gs.player.applyMoveInput(walkDirection, safeDt);
                // Advance the normal gait animation, then pin the body to the
                // cinematic path so the walk cannot collide or drift.
                gs.player.update(gs.flingSystem, gs.world, safeDt, true);
            }
            gs.player.body.position = desiredPosition;
            gs.player.body.velocity = {};
            gs.player.applyMoveInput({}, safeDt);
            gs.player.facingYaw = std::atan2(0.f - gs.player.body.position.x,
                                             -8.f - gs.player.body.position.z);
            const float descent = smooth(gs.christmasStoryStageTimer / 4.0f);
            moveSantaSleigh(gs.world, {
                lerp(santaCruise.x, santaMeeting.x, descent),
                lerp(santaCruise.y, santaMeeting.y, descent),
                lerp(santaCruise.z, santaMeeting.z, descent)
            });
            gs.christmasCameraFocus = gs.player.body.position + Vec3{0.f, 0.6f, 0.f};
            gs.camera.setCinematicPose(-0.74f, 0.34f, 11.5f);
            if (gs.christmasStoryStageTimer >= walkDuration) {
                gs.christmasStoryStage = ChristmasStoryStage::GiftReturn;
                gs.christmasStoryStageTimer = 0.f;
                gs.player.body.position = meetingPoint;
                gs.player.body.velocity = {};
                gs.player.facingYaw = 3.14159265f;
                gs.christmasCameraFocus = {0.f, 4.5f, -5.0f};
                gs.camera.setCinematicPose(-0.78f, 0.38f, 14.f);
                notifyMessage("¡Santa! ¡Aquí están tus regalos!");
            }
            break;
        }

        case ChristmasStoryStage::GiftReturn: {
            keepPlayerStill();
            constexpr float returnDuration = 2.85f;
            const float t = smooth(gs.christmasStoryStageTimer / returnDuration);
            Vec3 groupCenter{};
            for (int i = 0; i < 10; ++i) {
                const Vec3 startGift = christmasGiftPosition(i);
                const Vec3 position{
                    lerp(startGift.x, santaMeeting.x, t),
                    lerp(startGift.y, santaMeeting.y + 3.4f, t) + std::sin(t * 3.14159265f) * 3.8f,
                    lerp(startGift.z, santaMeeting.z, t)
                };
                moveChristmasPresent(gs.world, i, position, true);
                groupCenter += position;
            }
            gs.christmasCameraFocus = groupCenter * 0.1f;
            gs.camera.setCinematicPose(-0.70f, 0.45f, 18.f);
            if (gs.christmasStoryStageTimer >= returnDuration) {
                for (int i = 0; i < 10; ++i) {
                    moveChristmasPresent(gs.world, i, santaMeeting + Vec3{
                            (static_cast<float>(i % 5) - 2.f) * 0.55f,
                            0.52f + (i / 5) * 0.52f,
                            -0.62f
                    }, true);
                }
                setSantaHappy(gs.world, true);
                gs.christmasStoryStage = ChristmasStoryStage::SantaThanks;
                gs.christmasStoryStageTimer = 0.f;
                gs.christmasCameraFocus = {0.f, 11.f, -8.f};
                gs.camera.setCinematicPose(-0.72f, 0.32f, 14.f);
                notifyMessage("¡Gracias! ¡Has salvado la Navidad!");
            }
            break;
        }

        case ChristmasStoryStage::SantaThanks:
            keepPlayerStill();
            gs.christmasCameraFocus = {0.f, 10.8f, -8.f};
            if (gs.christmasStoryStageTimer >= 3.2f) {
                gs.christmasStoryStage = ChristmasStoryStage::Complete;
                gs.christmasStoryStageTimer = 0.f;
                gs.camera = gs.christmasSavedCamera;
                gs.christmasCameraFocusActive = false;
                notifyMessage("");
                setHud(10);
            }
            break;

        case ChristmasStoryStage::Inactive:
        case ChristmasStoryStage::Complete:
        default:
            break;
    }
}
void updateOfflineBots(GameState& gs, float dt, android_app* app) {
    if (!gs.offlineMode || gs.offlineBots.empty()) return;

    static const Vec3 directions[8] = {
        {0.f, 0.f, 1.f}, {0.7071f, 0.f, 0.7071f},
        {1.f, 0.f, 0.f}, {0.7071f, 0.f, -0.7071f},
        {0.f, 0.f, -1.f}, {-0.7071f, 0.f, -0.7071f},
        {-1.f, 0.f, 0.f}, {-0.7071f, 0.f, 0.7071f}
    };
    static const char* chatLines[] = {
        "¡Te sigo!", "Vamos a explorar el mapa.", "Ese camino parece seguro.",
        "¡Esperame, voy contigo!", "¿Probamos por las escaleras?",
        "Cuidado con el borde.", "Estoy buscando otro camino.",
        "¡Este mapa está divertido!", "Vamos juntos.", "Voy detrás de ti."
    };
    static const char* murderChatLines[] = {
        "¿Has visto a los demás?", "Este mapa tiene muchos rincones.",
        "No me alejaré demasiado del grupo.", "Voy a revisar ese pasillo.",
        "¿Ya votaste por el mapa?", "Mantengámonos atentos.",
        "Creo que alguien pasó por aquí.", "Nos vemos en el vestíbulo."
    };
    constexpr size_t CHAT_COUNT = sizeof(chatLines) / sizeof(chatLines[0]);
    constexpr size_t MURDER_CHAT_COUNT = sizeof(murderChatLines) / sizeof(murderChatLines[0]);

    const Vec3 playerPosition = gs.player.body.position;
    const float playerYaw = gs.player.yaw();
    const Vec3 right{std::cos(playerYaw), 0.f, -std::sin(playerYaw)};
    const Vec3 backward{-std::sin(playerYaw), 0.f, -std::cos(playerYaw)};

    for (size_t i = 0; i < gs.offlineBots.size(); ++i) {
        OfflineBot& bot = gs.offlineBots[i];
        if (bot.characterIndex >= gs.remotePlayers.size()) continue;
        Character& npc = gs.remotePlayers[bot.characterIndex];
        if (gs.offlineMurder.active && !bot.alive) {
            npc.applyMoveInput({}, dt);
            npc.update(bot.physics, gs.world, dt);
            continue;
        }

        bot.chatTimer -= dt;
        if (bot.chatTimer <= 0.f) {
            const bool murderChat = gs.offlineMurder.active;
            const size_t line = murderChat
                    ? static_cast<size_t>(nextBotRandom(bot) % MURDER_CHAT_COUNT)
                    : static_cast<size_t>(nextBotRandom(bot) % CHAT_COUNT);
            showJavaChatMessage(app, npc.playerName + ": " +
                    (murderChat ? murderChatLines[line] : chatLines[line]));
            bot.chatTimer = murderChat
                    ? 14.f + static_cast<float>(nextBotRandom(bot) % 9000u) / 1000.f
                    : 18.f + static_cast<float>(nextBotRandom(bot) % 13000u) / 1000.f;
        }

        if (npc.body.position.y < -12.f) {
            float support = 0.f;
            Vec3 recovery = playerPosition + backward * 1.5f;
            if (!gs.world.findSupportHeight(recovery.x, recovery.z, npc.body.radius, support)) {
                recovery = gs.spawnPosition;
                gs.world.findSupportHeight(recovery.x, recovery.z, npc.body.radius, support);
            }
            npc.resetToSpawn({recovery.x, support + npc.body.height * 0.5f, recovery.z});
            bot.physics.reset();
            bot.moveDirection = {};
            bot.thinkTimer = 0.f;
        }

        bot.wanderTimer = std::max(0.f, bot.wanderTimer - dt);
        bot.thinkTimer -= dt;
        if (bot.thinkTimer <= 0.f && !npc.anim.isPhysicsDriven()
                && npc.anim.state() == AnimState::Normal) {
            bot.thinkTimer = 0.16f + static_cast<float>(i % 3) * 0.025f;

            const int column = static_cast<int>(i % 5) - 2;
            const int row = static_cast<int>(i / 5);
            Vec3 target = playerPosition
                        + right * (static_cast<float>(column) * 0.92f)
                        + backward * (2.05f + static_cast<float>(row) * 1.05f);
            const bool murderMode = gs.offlineMurder.active &&
                    gs.offlineMurder.phase == OfflineMurderPhase::Playing;
            const bool murderTarget = offlineMurderTargetForBot(gs, i, npc, target);
            if (murderMode && !murderTarget) {
                const Vec3 currentPosition = npc.body.position;
                if (bot.wanderTimer <= 0.f ||
                        horizontalDistance(currentPosition, bot.wanderTarget) < 0.85f) {
                    const size_t directionIndex = nextBotRandom(bot) % 8u;
                    const float distance = 2.6f +
                            static_cast<float>(nextBotRandom(bot) % 4600u) / 1000.f;
                    bot.wanderTarget = currentPosition + directions[directionIndex] * distance;
                    bot.wanderTimer = 1.8f +
                            static_cast<float>(nextBotRandom(bot) % 2200u) / 1000.f;
                }
                target = bot.wanderTarget;
            } else if (murderTarget) {
                bot.wanderTarget = target;
                bot.wanderTimer = 0.65f;
            }
            float targetSupport = 0.f;
            if (!gs.world.findSupportHeight(target.x, target.z, npc.body.radius * 0.75f,
                                            targetSupport)) {
                bool foundSafeTarget = false;
                for (int attempt = 0; attempt < 12; ++attempt) {
                    const float angle = static_cast<float>(i) * 2.39996323f
                                      + static_cast<float>(attempt) * 0.52359878f;
                    const float radius = 0.9f + static_cast<float>(attempt / 6) * 0.45f;
                    const Vec3 fallbackCenter = murderMode ? npc.body.position : playerPosition;
                    Vec3 candidate = fallbackCenter
                                   + Vec3{std::cos(angle) * radius, 0.f, std::sin(angle) * radius};
                    if (gs.world.findSupportHeight(candidate.x, candidate.z,
                                                   npc.body.radius * 0.75f, targetSupport)) {
                        target = candidate;
                        foundSafeTarget = true;
                        break;
                    }
                }
                if (!foundSafeTarget) {
                    target = murderMode ? npc.body.position : playerPosition;
                }
            }

            const Vec3 current = npc.body.position;
            const float currentDistance = horizontalDistance(current, target);
            float currentSupport = 0.f;
            const bool standingOnWorld = gs.world.findSupportHeight(
                    current.x, current.z, npc.body.radius, currentSupport);
            Vec3 bestDirection{};
            float bestScore = -1000.f;

            if (standingOnWorld && currentDistance > 0.72f) {
                const Vec3 desired = Vec3{target.x - current.x, 0.f, target.z - current.z}.normalized();
                constexpr float SENSOR_STEP = 0.68f;
                constexpr float SENSOR_LOOKAHEAD = 1.12f;

                for (const Vec3& direction : directions) {
                    const Vec3 end = current + direction * SENSOR_STEP;
                    const Vec3 lookAhead = current + direction * SENSOR_LOOKAHEAD;
                    float endSupport = 0.f;
                    float lookSupport = 0.f;

                    // Floor sensors reject a step if there is no real support,
                    // or if the surface ahead drops away too sharply.
                    if (!gs.world.findSupportHeight(end.x, end.z, npc.body.radius * 0.72f, endSupport)
                            || !gs.world.findSupportHeight(lookAhead.x, lookAhead.z,
                                                           npc.body.radius * 0.48f, lookSupport)) {
                        continue;
                    }
                    if (endSupport < currentSupport - 0.62f
                            || lookSupport < currentSupport - 0.88f
                            || endSupport > currentSupport + 0.82f) {
                        continue;
                    }

                    // Wall sensor sweeps the full R6 capsule, not just its feet.
                    if (gs.world.testCharacterSweep(current, end, npc.body.radius, npc.body.height).hit) {
                        continue;
                    }

                    bool crowded = false;
                    for (size_t other = 0; other < gs.offlineBots.size(); ++other) {
                        if (other == i || gs.offlineBots[other].characterIndex >= gs.remotePlayers.size()) continue;
                        const Character& neighbour = gs.remotePlayers[gs.offlineBots[other].characterIndex];
                        if (horizontalDistance(end, neighbour.body.position) < 0.72f) {
                            crowded = true;
                            break;
                        }
                    }

                    const float afterDistance = horizontalDistance(end, target);
                    const float progress = currentDistance - afterDistance;
                    const float alignment = Vec3::dot(direction, desired);
                    const float score = progress + alignment * 0.12f - (crowded ? 0.18f : 0.f);
                    if (score > bestScore) {
                        bestScore = score;
                        bestDirection = direction;
                    }
                }
            }

            bot.moveDirection = bestScore > 0.015f ? bestDirection : Vec3{};
        }

        npc.walkSpeed = gs.offlineMurder.active ? 3.15f : 2.75f;
        npc.applyMoveInput(bot.moveDirection, dt);
        npc.update(bot.physics, gs.world, dt);
    }
}

void resolveCharacterContacts(GameState& gs, float dt) {
    if (gs.offlineMode) {
        for (size_t i = 0; i < gs.offlineBots.size(); ++i) {
            OfflineBot& firstBot = gs.offlineBots[i];
            if ((gs.offlineMurder.active && !firstBot.alive) ||
                    firstBot.characterIndex >= gs.remotePlayers.size()) continue;
            Character& first = gs.remotePlayers[firstBot.characterIndex];

            // The player is a full collider in offline worlds, not a ghost.
            resolveCharacterContact(gs.player, first,
                                    gs.flingSystem, firstBot.physics, dt);

            for (size_t j = i + 1; j < gs.offlineBots.size(); ++j) {
                OfflineBot& secondBot = gs.offlineBots[j];
                if ((gs.offlineMurder.active && !secondBot.alive) ||
                        secondBot.characterIndex >= gs.remotePlayers.size()) continue;
                Character& second = gs.remotePlayers[secondBot.characterIndex];
                resolveCharacterContact(first, second,
                                        firstBot.physics, secondBot.physics, dt);
            }
        }
        return;
    }

    // Online clients solve local avatar contacts against smoothed remote
    // avatars. The local player's Fling transition is then replicated through
    // the existing FlingEvent message.
    for (size_t i = 0; i < gs.remotePlayers.size(); ++i) {
        Character& remote = gs.remotePlayers[i];
        resolveCharacterContact(gs.player, remote,
                                gs.flingSystem, remote.remoteFlingPhysics(), dt);
        for (size_t j = i + 1; j < gs.remotePlayers.size(); ++j) {
            Character& otherRemote = gs.remotePlayers[j];
            resolveCharacterContact(remote, otherRemote,
                                    remote.remoteFlingPhysics(),
                                    otherRemote.remoteFlingPhysics(), dt);
        }
    }
}


const char* offlineMurderMapId(int index) {
    static const char* maps[] = {"grand-hotel", "moonlit-mansion", "neon-plaza"};
    return maps[std::max(0, std::min(2, index))];
}

const char* offlineMurderMapName(int index) {
    static const char* maps[] = {"Grand Hotel", "Moonlit Mansion", "Neon Plaza"};
    return maps[std::max(0, std::min(2, index))];
}

const char* offlineMurderPhaseName(OfflineMurderPhase phase) {
    switch (phase) {
        case OfflineMurderPhase::Lobby: return "LOBBY";
        case OfflineMurderPhase::Vote: return "VOTE";
        case OfflineMurderPhase::Playing: return "PLAYING";
        case OfflineMurderPhase::Results: return "RESULTS";
        default: return "LOBBY";
    }
}

const char* offlineMurderRoleName(OfflineMurderRole role) {
    switch (role) {
        case OfflineMurderRole::Killer: return "Asesino";
        case OfflineMurderRole::Sheriff: return "Sheriff";
        default: return "Inocente";
    }
}

uint32_t nextMurderRandom(GameState& gs) {
    gs.offlineMurder.randomState = gs.offlineMurder.randomState * 1664525u + 1013904223u;
    return gs.offlineMurder.randomState;
}

int offlineMurderAliveCount(const GameState& gs) {
    int alive = gs.offlineMurder.playerAlive ? 1 : 0;
    for (const OfflineBot& bot : gs.offlineBots) if (bot.alive) ++alive;
    return alive;
}

void publishOfflineMurderState(GameState& gs, android_app* app) {
    if (!gs.offlineMurder.active) return;
    const OfflineMurderState& murder = gs.offlineMurder;
    const std::string role = murder.playerAlive
            ? offlineMurderRoleName(murder.playerRole) : "Espectador";
    std::ostringstream encoded;
    const int seconds = std::max(0, static_cast<int>(std::ceil(murder.phaseTimer)));
    encoded << offlineMurderPhaseName(murder.phase) << '|'
            << seconds << '|'
            << offlineMurderMapId(murder.mapIndex) << '|'
            << role << '|'
            << offlineMurderAliveCount(gs) << "|11|"
            << murder.event << '|'
            << murder.votes[0] << ',' << murder.votes[1] << ',' << murder.votes[2] << '|'
            << (murder.playerAlive ? '1' : '0');
    callActivityString(app, "onMurderMysteryState", encoded.str());
}

void setOfflineMurderEvent(GameState& gs, android_app* app,
                           const std::string& event, bool sendToChat = true) {
    gs.offlineMurder.event = event;
    if (sendToChat) showJavaChatMessage(app, "Murder Mystery: " + event);
    publishOfflineMurderState(gs, app);
    gs.offlineMurder.uiRefreshTimer = 0.45f;
}

void resetOfflineMurderCharacters(GameState& gs, bool toLobby = false) {
    const Vec3 center = toLobby ? offlineMurderLobbySpawn() : Vec3{0.f, 0.90f, 0.f};
    gs.spawnPosition = center;
    gs.player.resetToSpawn(gs.spawnPosition);
    gs.flingSystem.reset();
    gs.previousAnimState = AnimState::Normal;
    gs.jumpQueued = false;

    constexpr float TAU = 6.28318530718f;
    for (size_t i = 0; i < gs.offlineBots.size(); ++i) {
        OfflineBot& bot = gs.offlineBots[i];
        if (bot.characterIndex >= gs.remotePlayers.size()) continue;
        Character& npc = gs.remotePlayers[bot.characterIndex];
        const float angle = TAU * (static_cast<float>(i) + 0.5f) /
                            static_cast<float>(std::max<size_t>(1, gs.offlineBots.size()));
        const float radius = toLobby ? 6.6f : 8.2f;
        const float x = center.x + std::cos(angle) * radius;
        const float z = center.z + std::sin(angle) * radius;
        float support = 0.f;
        gs.world.findSupportHeight(x, z, npc.body.radius, support);
        npc.resetToSpawn({x, support + npc.body.height * 0.5f, z});
        Character appearance = makeRemoteCharacter(npc.playerName);
        npc.headColor = appearance.headColor;
        npc.armColor = appearance.armColor;
        npc.torsoColor = appearance.torsoColor;
        npc.legColor = appearance.legColor;
        bot.physics.reset();
        bot.moveDirection = {};
        bot.wanderTarget = {};
        bot.wanderTimer = 0.f;
        bot.thinkTimer = 0.f;
        bot.actionCooldown = 0.f;
        bot.alive = true;
        bot.role = OfflineMurderRole::Innocent;
    }
}

void assignOfflineMurderRoles(GameState& gs) {
    OfflineMurderState& murder = gs.offlineMurder;
    for (OfflineBot& bot : gs.offlineBots) {
        bot.role = OfflineMurderRole::Innocent;
        bot.alive = true;
        bot.actionCooldown = 0.f;
    }

    const int participantCount = static_cast<int>(gs.offlineBots.size()) + 1;
    const int killerSlot = static_cast<int>(nextMurderRandom(gs) %
                                            static_cast<uint32_t>(participantCount));
    int sheriffSlot = static_cast<int>(nextMurderRandom(gs) %
                                      static_cast<uint32_t>(participantCount - 1));
    if (sheriffSlot >= killerSlot) ++sheriffSlot;

    murder.playerRole = OfflineMurderRole::Innocent;
    murder.killerIsPlayer = killerSlot == 0;
    murder.sheriffIsPlayer = sheriffSlot == 0;
    murder.killerBotIndex = killerSlot == 0 ? -1 : killerSlot - 1;
    murder.sheriffBotIndex = sheriffSlot == 0 ? -1 : sheriffSlot - 1;
    if (murder.killerIsPlayer) murder.playerRole = OfflineMurderRole::Killer;
    else if (murder.killerBotIndex >= 0 &&
            static_cast<size_t>(murder.killerBotIndex) < gs.offlineBots.size()) {
        gs.offlineBots[static_cast<size_t>(murder.killerBotIndex)].role = OfflineMurderRole::Killer;
    }
    if (murder.sheriffIsPlayer) murder.playerRole = OfflineMurderRole::Sheriff;
    else if (murder.sheriffBotIndex >= 0 &&
            static_cast<size_t>(murder.sheriffBotIndex) < gs.offlineBots.size()) {
        gs.offlineBots[static_cast<size_t>(murder.sheriffBotIndex)].role = OfflineMurderRole::Sheriff;
    }
    murder.playerAlive = true;
    murder.playerActionCooldown = 0.f;
    gs.player.equippedTool = murder.playerRole == OfflineMurderRole::Killer
            ? CharacterTool::Knife
            : (murder.playerRole == OfflineMurderRole::Sheriff
                    ? CharacterTool::SheriffBlaster : CharacterTool::None);
    for (OfflineBot& bot : gs.offlineBots) {
        if (bot.characterIndex >= gs.remotePlayers.size()) continue;
        Character& npc = gs.remotePlayers[bot.characterIndex];
        npc.equippedTool = bot.role == OfflineMurderRole::Killer
                ? CharacterTool::Knife
                : (bot.role == OfflineMurderRole::Sheriff
                        ? CharacterTool::SheriffBlaster : CharacterTool::None);
        bot.wanderTarget = {};
        bot.wanderTimer = 0.f;
    }

}

void beginOfflineMurderVote(GameState& gs, android_app* app) {
    OfflineMurderState& murder = gs.offlineMurder;
    murder.phase = OfflineMurderPhase::Vote;
    murder.phaseTimer = 12.f;
    murder.playerVote = -1;
    murder.votes[0] = murder.votes[1] = murder.votes[2] = 0;
    for (size_t i = 0; i < gs.offlineBots.size(); ++i) {
        const int choice = static_cast<int>(nextMurderRandom(gs) % 3u);
        ++murder.votes[choice];
    }
    setOfflineMurderEvent(gs, app, "Vota por el siguiente mapa. Los bots también están votando.");
}

void beginOfflineMurderRound(GameState& gs, android_app* app) {
    OfflineMurderState& murder = gs.offlineMurder;
    const int highest = std::max(murder.votes[0], std::max(murder.votes[1], murder.votes[2]));
    int tied[3]{};
    int tiedCount = 0;
    for (int i = 0; i < 3; ++i) if (murder.votes[i] == highest) tied[tiedCount++] = i;
    murder.mapIndex = tiedCount > 0
            ? tied[nextMurderRandom(gs) % static_cast<uint32_t>(tiedCount)] : 0;

    setupOfflineMurderMap(gs.world, murder.mapIndex);
    resetOfflineMurderCharacters(gs, false);
    assignOfflineMurderRoles(gs);
    murder.phase = OfflineMurderPhase::Playing;
    murder.phaseTimer = 180.f;
    murder.uiRefreshTimer = 0.f;
    murder.event = std::string("¡Ronda iniciada en ") + offlineMurderMapName(murder.mapIndex) + "!";
    showJavaChatMessage(app, "Murder Mystery: ¡Ronda iniciada! 11 participantes, roles secretos.");
    showJavaChatMessage(app, "Murder Mystery: Tu rol es " + std::string(offlineMurderRoleName(murder.playerRole)) + ".");
    publishOfflineMurderState(gs, app);
}

void initializeOfflineMurder(GameState& gs, android_app* app) {
    if (!gs.offlineMode || gs.gameId != "murder-mystery") return;
    gs.offlineMurder = OfflineMurderState{};
    gs.offlineMurder.active = true;
    gs.offlineMurder.phase = OfflineMurderPhase::Lobby;
    gs.offlineMurder.mapIndex = 0;
    gs.offlineMurder.phaseTimer = 7.f;
    gs.offlineMurder.randomState ^=
            static_cast<uint32_t>(std::chrono::steady_clock::now().time_since_epoch().count());
    setupOfflineMurderLobbyWorld(gs.world);
    resetOfflineMurderCharacters(gs, true);
    setOfflineMurderEvent(gs, app,
            "Lobby Robad: vota en los tres puestos iluminados. 10 bots participan.");
    LOGI("offline Murder Mystery initialized locally with %zu bots", gs.offlineBots.size());
}

void eliminateOfflineBot(GameState& gs, size_t botIndex, android_app* app,
                         const std::string& reason) {
    if (botIndex >= gs.offlineBots.size()) return;
    OfflineBot& bot = gs.offlineBots[botIndex];
    if (!bot.alive || bot.characterIndex >= gs.remotePlayers.size()) return;
    bot.alive = false;
    bot.moveDirection = {};
    bot.actionCooldown = 999.f;
    bot.wanderTimer = 0.f;
    Character& npc = gs.remotePlayers[bot.characterIndex];
    npc.equippedTool = CharacterTool::None;
    npc.anim.triggerRagdoll();
    npc.body.velocity = {0.35f, 1.7f, -0.25f};
    npc.body.angularVelocity = {3.2f, 4.6f, -2.8f};
    npc.headColor = {0.32f, 0.34f, 0.38f};
    npc.armColor = {0.30f, 0.32f, 0.36f};
    npc.torsoColor = {0.25f, 0.27f, 0.31f};
    npc.legColor = {0.22f, 0.24f, 0.28f};
    setOfflineMurderEvent(gs, app, reason);
}

void eliminateOfflinePlayer(GameState& gs, android_app* app, const std::string& reason) {
    if (!gs.offlineMurder.playerAlive) return;
    gs.offlineMurder.playerAlive = false;
    gs.offlineMurder.playerLobbyTeleportTimer = 1.65f;
    gs.player.equippedTool = CharacterTool::None;
    callActivityVoid(app, "playDeathSound");
    gs.player.anim.triggerRagdoll();
    gs.player.body.velocity = {-0.35f, 1.65f, 0.25f};
    gs.player.body.angularVelocity = {3.1f, -4.2f, 2.6f};
    gs.flingSystem.reset();
    setOfflineMurderEvent(gs, app, reason);
}

void handleOfflineMurderPlayerAction(GameState& gs, android_app* app,
                                     float aimYaw, float aimPitch) {
    OfflineMurderState& murder = gs.offlineMurder;
    if (murder.phase != OfflineMurderPhase::Playing || !murder.playerAlive ||
            murder.playerActionCooldown > 0.f) return;
    murder.playerActionCooldown = 1.15f;

    if (murder.playerRole == OfflineMurderRole::Killer) {
        size_t targetIndex = gs.offlineBots.size();
        float closest = 3.6f;
        for (size_t i = 0; i < gs.offlineBots.size(); ++i) {
            const OfflineBot& bot = gs.offlineBots[i];
            if (!bot.alive || bot.role == OfflineMurderRole::Killer ||
                    bot.characterIndex >= gs.remotePlayers.size()) continue;
            const Vec3 candidate = gs.remotePlayers[bot.characterIndex].body.position;
            const float distance = horizontalDistance(gs.player.body.position, candidate);
            if (distance < closest &&
                    offlineMurderHasLineOfSight(gs.world, gs.player.body.position, candidate)) {
                closest = distance;
                targetIndex = i;
            }
        }
        if (targetIndex < gs.offlineBots.size()) {
            eliminateOfflineBot(gs, targetIndex, app,
                    "Un participante fue eliminado. ¡No reveles tu rol!");
        } else {
            setOfflineMurderEvent(gs, app, "Acércate a otro participante para usar tu habilidad.", false);
        }
    } else if (murder.playerRole == OfflineMurderRole::Sheriff) {
        const float horizontalScale = std::cos(aimPitch);
        const Vec3 direction{horizontalScale * std::sin(aimYaw),
                             std::sin(aimPitch),
                             horizontalScale * std::cos(aimYaw)};
        const Vec3 origin{gs.player.body.position.x,
                          gs.player.body.position.y + 1.18f,
                          gs.player.body.position.z};
        gs.sheriffShotFrom = origin;
        gs.sheriffShotTo = origin + direction * 22.f;
        gs.sheriffShotTimer = 0.18f;

        bool hit = false;
        if (murder.killerBotIndex >= 0 &&
                static_cast<size_t>(murder.killerBotIndex) < gs.offlineBots.size()) {
            const OfflineBot& killer = gs.offlineBots[static_cast<size_t>(murder.killerBotIndex)];
            if (killer.alive && killer.characterIndex < gs.remotePlayers.size()) {
                const Vec3 target = gs.remotePlayers[killer.characterIndex].body.position;
                const Vec3 delta = target - origin;
                const float along = Vec3::dot(delta, direction);
                const Vec3 perpendicular = delta - direction * along;
                const float side = perpendicular.length();
                hit = along > 0.f && along <= 22.f && side <= 1.45f &&
                      offlineMurderHasLineOfSight(gs.world, origin, target);
            }
            if (hit) {
                eliminateOfflineBot(gs, static_cast<size_t>(murder.killerBotIndex), app,
                        "¡El Sheriff acertó el disparo y detuvo al asesino!");
            } else {
                setOfflineMurderEvent(gs, app, "El disparo no alcanzó al asesino. Ajusta la mira y vuelve a intentarlo.", false);
            }
        }
    }
}

void processOfflineMurderCommands(GameState& gs, android_app* app) {
    if (!gs.offlineMurder.active) return;
    OfflineMurderCommand command;
    while (popOfflineMurderCommand(command)) {
        if (command.type == OfflineMurderCommandType::VoteMap) {
            OfflineMurderState& murder = gs.offlineMurder;
            if (murder.phase != OfflineMurderPhase::Vote) continue;
            int choice = -1;
            for (int i = 0; i < 3; ++i) {
                if (command.payload == offlineMurderMapId(i)) { choice = i; break; }
            }
            if (choice < 0) continue;
            if (murder.playerVote >= 0 && murder.playerVote < 3) --murder.votes[murder.playerVote];
            murder.playerVote = choice;
            ++murder.votes[choice];
            const std::string message = std::string("Has votado por ") +
                    offlineMurderMapName(choice) + ".";
            setOfflineMurderEvent(gs, app, message, true);
        } else if (command.type == OfflineMurderCommandType::Action) {
            handleOfflineMurderPlayerAction(gs, app, gs.camera.yawRadians(),
                                            -gs.camera.pitchRadians());
        }
    }
}

void resolveOfflineMurderBotActions(GameState& gs, android_app* app, float dt) {
    OfflineMurderState& murder = gs.offlineMurder;
    if (murder.phase != OfflineMurderPhase::Playing) return;

    for (OfflineBot& bot : gs.offlineBots) {
        bot.actionCooldown = std::max(0.f, bot.actionCooldown - dt);
    }
    murder.playerActionCooldown = std::max(0.f, murder.playerActionCooldown - dt);

    // Let the Sheriff bot react before the assassin's contact-elimination pass.
    // The beam uses the same visible tracer rendered for player-fired shots.
    constexpr float SHERIFF_COUNTERFIRE_RANGE = 2.15f;
    if (murder.sheriffBotIndex >= 0 &&
            static_cast<size_t>(murder.sheriffBotIndex) < gs.offlineBots.size()) {
        const size_t sheriffIndex = static_cast<size_t>(murder.sheriffBotIndex);
        OfflineBot& sheriffBot = gs.offlineBots[sheriffIndex];
        if (sheriffBot.alive && sheriffBot.characterIndex < gs.remotePlayers.size()) {
            Vec3 killerPosition{};
            bool killerAvailable = false;
            if (murder.killerIsPlayer && murder.playerAlive) {
                killerPosition = gs.player.body.position;
                killerAvailable = true;
            } else if (murder.killerBotIndex >= 0 &&
                    static_cast<size_t>(murder.killerBotIndex) < gs.offlineBots.size()) {
                const OfflineBot& killer = gs.offlineBots[static_cast<size_t>(murder.killerBotIndex)];
                if (killer.alive && killer.characterIndex < gs.remotePlayers.size()) {
                    killerPosition = gs.remotePlayers[killer.characterIndex].body.position;
                    killerAvailable = true;
                }
            }

            Character& sheriff = gs.remotePlayers[sheriffBot.characterIndex];
            const float distance = killerAvailable
                    ? horizontalDistance(sheriff.body.position, killerPosition)
                    : 100000.f;
            if (killerAvailable && distance <= SHERIFF_COUNTERFIRE_RANGE &&
                    offlineMurderHasLineOfSight(gs.world, sheriff.body.position, killerPosition)) {
                const Vec3 muzzle{sheriff.body.position.x,
                                  sheriff.body.position.y + 1.18f,
                                  sheriff.body.position.z};
                const Vec3 targetPoint{killerPosition.x, killerPosition.y + 0.78f,
                                       killerPosition.z};
                gs.sheriffShotFrom = muzzle;
                gs.sheriffShotTo = targetPoint;
                gs.sheriffShotTimer = 0.22f;
                sheriffBot.actionCooldown = 3.0f;
                if (murder.killerIsPlayer) {
                    eliminateOfflinePlayer(gs, app,
                            "¡El Sheriff bot disparó y detuvo al asesino!");
                } else if (murder.killerBotIndex >= 0) {
                    eliminateOfflineBot(gs, static_cast<size_t>(murder.killerBotIndex), app,
                            "¡El Sheriff bot disparó y detuvo al asesino!");
                }
            }
        }
    }

    for (size_t i = 0; i < gs.offlineBots.size(); ++i) {
        OfflineBot& bot = gs.offlineBots[i];
        if (!bot.alive || bot.actionCooldown > 0.f ||
                bot.characterIndex >= gs.remotePlayers.size()) continue;
        const Character& npc = gs.remotePlayers[bot.characterIndex];

        if (bot.role == OfflineMurderRole::Killer) {
            float closest = 1.42f;
            bool targetPlayer = false;
            size_t targetBot = gs.offlineBots.size();

            // Finish the visible sheriff first, regardless of whether an
            // innocent happens to be slightly closer to the assassin.
            if (murder.sheriffIsPlayer && murder.playerAlive) {
                const float d = horizontalDistance(npc.body.position, gs.player.body.position);
                if (d < closest && offlineMurderCanSeeTarget(
                        gs.world, npc.body.position, npc.yaw(), gs.player.body.position)) {
                    closest = d;
                    targetPlayer = true;
                }
            }
            if (murder.sheriffBotIndex >= 0 &&
                    static_cast<size_t>(murder.sheriffBotIndex) < gs.offlineBots.size()) {
                const size_t sheriffIndex = static_cast<size_t>(murder.sheriffBotIndex);
                const OfflineBot& sheriff = gs.offlineBots[sheriffIndex];
                if (sheriff.alive && sheriff.characterIndex < gs.remotePlayers.size()) {
                    const Vec3 sheriffPosition = gs.remotePlayers[sheriff.characterIndex].body.position;
                    const float d = horizontalDistance(npc.body.position, sheriffPosition);
                    if (d < closest && offlineMurderCanSeeTarget(
                            gs.world, npc.body.position, npc.yaw(), sheriffPosition)) {
                        closest = d;
                        targetPlayer = false;
                        targetBot = sheriffIndex;
                    }
                }
            }

            // Only if the sheriff is not an immediate visible target, allow the
            // assassin to eliminate the nearest other innocent in contact range.
            if (closest >= 1.42f) {
                if (murder.playerAlive && murder.playerRole != OfflineMurderRole::Killer &&
                        !murder.sheriffIsPlayer) {
                    const float d = horizontalDistance(npc.body.position, gs.player.body.position);
                    if (d < closest && offlineMurderHasLineOfSight(
                            gs.world, npc.body.position, gs.player.body.position)) {
                        closest = d;
                        targetPlayer = true;
                        targetBot = gs.offlineBots.size();
                    }
                }
                for (size_t other = 0; other < gs.offlineBots.size(); ++other) {
                    if (other == i || !gs.offlineBots[other].alive ||
                            gs.offlineBots[other].role == OfflineMurderRole::Killer ||
                            gs.offlineBots[other].role == OfflineMurderRole::Sheriff ||
                            gs.offlineBots[other].characterIndex >= gs.remotePlayers.size()) continue;
                    const Vec3 candidate = gs.remotePlayers[gs.offlineBots[other].characterIndex].body.position;
                    const float d = horizontalDistance(npc.body.position, candidate);
                    if (d < closest && offlineMurderCanSeeTarget(
                            gs.world, npc.body.position, npc.yaw(), candidate)) {
                        closest = d;
                        targetPlayer = false;
                        targetBot = other;
                    }
                }
            }
            if (closest < 1.42f) {
                bot.actionCooldown = 2.25f;
                if (targetPlayer) eliminateOfflinePlayer(gs, app, "¡El asesino te alcanzó! Ahora eres espectador.");
                else if (targetBot < gs.offlineBots.size()) {
                    eliminateOfflineBot(gs, targetBot, app, "Un participante fue eliminado de la ronda.");
                }
            }
        } else if (bot.role == OfflineMurderRole::Sheriff) {
            Vec3 target{};
            bool found = false;
            if (murder.killerIsPlayer && murder.playerAlive) {
                target = gs.player.body.position;
                found = true;
            } else if (murder.killerBotIndex >= 0 &&
                    static_cast<size_t>(murder.killerBotIndex) < gs.offlineBots.size()) {
                const OfflineBot& killer = gs.offlineBots[static_cast<size_t>(murder.killerBotIndex)];
                if (killer.alive && killer.characterIndex < gs.remotePlayers.size()) {
                    target = gs.remotePlayers[killer.characterIndex].body.position;
                    found = true;
                }
            }
            if (found && horizontalDistance(npc.body.position, target) < 1.75f &&
                    offlineMurderCanSeeTarget(gs.world, npc.body.position, npc.yaw(), target)) {
                bot.actionCooldown = 3.0f;
                if (murder.killerIsPlayer) {
                    eliminateOfflinePlayer(gs, app, "¡El Sheriff bot te encontró! Ronda terminada para ti.");
                } else if (murder.killerBotIndex >= 0) {
                    eliminateOfflineBot(gs, static_cast<size_t>(murder.killerBotIndex), app,
                            "¡Un Sheriff bot encontró al asesino!");
                }
            }
        }
    }
}

void finishOfflineMurderRound(GameState& gs, android_app* app, const std::string& result) {
    if (gs.offlineMurder.phase != OfflineMurderPhase::Playing) return;
    gs.offlineMurder.phase = OfflineMurderPhase::Results;
    gs.offlineMurder.phaseTimer = 9.f;
    setupOfflineMurderLobbyWorld(gs.world);
    resetOfflineMurderCharacters(gs, true);
    setOfflineMurderEvent(gs, app, result);
}

void updateOfflineMurder(GameState& gs, float dt, android_app* app) {
    OfflineMurderState& murder = gs.offlineMurder;
    if (!murder.active) return;

    processOfflineMurderCommands(gs, app);

    if (murder.phase == OfflineMurderPhase::Playing) {
        if (!murder.playerAlive && murder.playerLobbyTeleportTimer > 0.f) {
            murder.playerLobbyTeleportTimer = std::max(0.f, murder.playerLobbyTeleportTimer - dt);
            if (murder.playerLobbyTeleportTimer <= 0.f) {
                gs.spawnPosition = offlineMurderLobbySpawn();
                gs.player.resetToSpawn(gs.spawnPosition);
                gs.player.equippedTool = CharacterTool::None;
                gs.flingSystem.reset();
                gs.jumpQueued = false;
                gs.previousAnimState = AnimState::Normal;
                LOGI("eliminated Murder Mystery player returned to the separate lobby zone");
            }
        }
        resolveOfflineMurderBotActions(gs, app, dt);
        bool killerAlive = false;
        if (murder.killerIsPlayer) killerAlive = murder.playerAlive;
        else if (murder.killerBotIndex >= 0 &&
                static_cast<size_t>(murder.killerBotIndex) < gs.offlineBots.size()) {
            killerAlive = gs.offlineBots[static_cast<size_t>(murder.killerBotIndex)].alive;
        }

        bool teamAlive = murder.playerAlive && murder.playerRole != OfflineMurderRole::Killer;
        for (const OfflineBot& bot : gs.offlineBots) {
            if (bot.alive && bot.role != OfflineMurderRole::Killer) teamAlive = true;
        }

        if (!killerAlive) {
            finishOfflineMurderRound(gs, app, "¡Los inocentes ganan! El asesino fue detenido.");
        } else if (!teamAlive) {
            finishOfflineMurderRound(gs, app, "¡El asesino gana! No quedan inocentes en la ronda.");
        } else {
            murder.phaseTimer = std::max(0.f, murder.phaseTimer - dt);
            if (murder.phaseTimer <= 0.f) {
                finishOfflineMurderRound(gs, app, "¡Tiempo terminado! Los inocentes sobrevivieron.");
            }
        }
    } else {
        murder.phaseTimer = std::max(0.f, murder.phaseTimer - dt);
        if (murder.phase == OfflineMurderPhase::Lobby && murder.phaseTimer <= 0.f) {
            beginOfflineMurderVote(gs, app);
        } else if (murder.phase == OfflineMurderPhase::Vote && murder.phaseTimer <= 0.f) {
            beginOfflineMurderRound(gs, app);
        } else if (murder.phase == OfflineMurderPhase::Results && murder.phaseTimer <= 0.f) {
            setupOfflineMurderLobbyWorld(gs.world);
            resetOfflineMurderCharacters(gs, true);
            murder.playerRole = OfflineMurderRole::Innocent;
            murder.playerAlive = true;
            murder.killerIsPlayer = false;
            murder.sheriffIsPlayer = false;
            murder.killerBotIndex = -1;
            murder.sheriffBotIndex = -1;
            murder.playerVote = -1;
            murder.playerLobbyTeleportTimer = 0.f;
            murder.votes[0] = murder.votes[1] = murder.votes[2] = 0;
            murder.phase = OfflineMurderPhase::Lobby;
            murder.phaseTimer = 7.f;
            setOfflineMurderEvent(gs, app, "Nueva ronda: el lobby está abierto. Prepárate para votar.");
        }
    }

    murder.uiRefreshTimer -= dt;
    if (murder.uiRefreshTimer <= 0.f) {
        murder.uiRefreshTimer = 0.45f;
        publishOfflineMurderState(gs, app);
    }
}

void updateRemotePlayer(GameState& gs, const std::string& payload) {
    const size_t firstComma = payload.find(',');
    if (firstComma == std::string::npos) return;
    const std::string name = payload.substr(0, firstComma);
    std::istringstream stream(payload.substr(firstComma + 1));
    float x = 0.f, y = 0.f, z = 0.f, yaw = 0.f;
    char comma1 = 0, comma2 = 0, comma3 = 0, comma4 = 0;
    std::string role;
    if (!(stream >> x >> comma1 >> y >> comma2 >> z)) return;
    if (comma1 != ',' || comma2 != ',') return;
    if (stream >> comma3) {
        if (comma3 != ',' || !(stream >> yaw)) yaw = 0.f;
        if (stream >> comma4 && comma4 == ',') stream >> role;
    }
    if (name.empty() || name == gs.player.playerName) return;

    auto found = gs.remoteIndices.find(name);
    if (found == gs.remoteIndices.end()) {
        const size_t index = gs.remotePlayers.size();
        gs.remotePlayers.push_back(makeRemoteCharacter(name));
        gs.remoteIndices.emplace(name, index);
        found = gs.remoteIndices.find(name);
    }
    Character& remote = gs.remotePlayers[found->second];
    if (role == "Asesino") remote.equippedTool = CharacterTool::Knife;
    else if (role == "Sheriff") remote.equippedTool = CharacterTool::SheriffBlaster;
    else if (!role.empty()) remote.equippedTool = CharacterTool::None;
    if (remote.anim.state() == AnimState::Ragdoll) return;
    remote.setRemotePose({x, y, z}, yaw);
}

std::vector<std::string> splitPipe(const std::string& line) {
    std::vector<std::string> fields;
    std::istringstream input(line);
    std::string field;
    while (std::getline(input, field, '|')) fields.push_back(field);
    return fields;
}

bool parseNativeFloat(const std::string& text, float& value) {
    try {
        size_t used = 0;
        const float parsed = std::stof(text, &used);
        if (used != text.size() || !std::isfinite(parsed)) return false;
        value = parsed;
        return true;
    } catch (...) {
        return false;
    }
}

void failNativeGameWorld(GameState& gs, android_app* app, const std::string& reason) {
    // Never leave the previous game's geometry visible when the next world fails to load.
    gs.world.clearBlocks();
    gs.spawnPosition = {0.f, 0.90f, 0.f};
    gs.player.resetToSpawn(gs.spawnPosition);
    gs.flingSystem.reset();
    gs.remotePlayers.clear();
    gs.remoteIndices.clear();
    gs.worldLoaded = false;
    gs.worldRequestPending = false;
    gs.worldTransferStarted = false;
    gs.worldLoadFailed = true;
    LOGW("game world '%s' failed to load: %s", gs.gameId.c_str(), reason.c_str());
    callActivityString(app, "onGameWorldError", reason);
}

void applyNativeGameWorld(GameState& gs, const std::string& payload, android_app* app) {
    if (payload.empty()) {
        failNativeGameWorld(gs, app,
                "El servidor no encontró el archivo de este juego. Comprueba la sincronización de mundos en Termux.");
        return;
    }

    std::vector<Block> blocks;
    Vec3 spawn{0.f, 0.f, -5.f};
    bool spawnFound = false;
    std::istringstream lines(payload);
    std::string line;
    size_t blockIndex = 0;
    while (std::getline(lines, line)) {
        if (line.empty()) continue;
        const auto fields = splitPipe(line);
        if (fields.size() == 4 && fields[0] == "SPAWN") {
            float x = 0.f, y = 0.f, z = 0.f;
            if (parseNativeFloat(fields[1], x) && parseNativeFloat(fields[2], y) &&
                parseNativeFloat(fields[3], z)) {
                spawn = {x, y, z};
                spawnFound = true;
            }
            continue;
        }
        if (fields.size() != 11) continue;
        PrimitiveShape shape = PrimitiveShape::Box;
        if (fields[0] == "SPHERE") shape = PrimitiveShape::Sphere;
        else if (fields[0] == "CYLINDER") shape = PrimitiveShape::Cylinder;
        else if (fields[0] != "BLOCK") continue;

        float values[10]{};
        bool valid = true;
        for (size_t i = 0; i < 10; ++i) {
            if (!parseNativeFloat(fields[i + 1], values[i])) { valid = false; break; }
        }
        if (!valid || values[3] <= 0.f || values[4] <= 0.f || values[5] <= 0.f) continue;
        Block block;
        block.id = "studio-primitive-" + std::to_string(blockIndex++);
        block.center = {values[0], values[1], values[2]};
        block.halfExtents = {values[3], values[4], values[5]};
        block.color = {std::max(0.f, std::min(1.f, values[6])),
                       std::max(0.f, std::min(1.f, values[7])),
                       std::max(0.f, std::min(1.f, values[8]))};
        block.collidable = values[9] >= 0.5f;
        block.shape = shape;
        block.crazyCollision = false;
        block.flingForceMultiplier = 1.f;
        blocks.push_back(std::move(block));
    }

    if (!spawnFound) {
        failNativeGameWorld(gs, app,
                "El archivo del juego llegó incompleto: falta un punto SPAWN válido. No se conservará el mapa anterior.");
        return;
    }

    // Build the new scene off to the side, then replace the previous world atomically.
    gs.world.clearBlocks();
    for (const Block& block : blocks) gs.world.addBlock(block);
    gs.spawnPosition = {spawn.x, spawn.y + gs.player.body.height * 0.5f, spawn.z};
    gs.player.resetToSpawn(gs.spawnPosition);
    gs.flingSystem.reset();
    gs.remotePlayers.clear();
    gs.remoteIndices.clear();
    gs.worldLoaded = true;
    gs.worldRequestPending = false;
    gs.worldTransferStarted = false;
    gs.worldLoadFailed = false;
    callActivityString(app, "onGameLoadingStatus", "¡Listo! Entrando al juego...");
    LOGI("loaded Studio world '%s': %zu blocks, spawn %.2f %.2f %.2f",
         gs.gameId.c_str(), blocks.size(), gs.spawnPosition.x, gs.spawnPosition.y, gs.spawnPosition.z);
}

void handleNetMessages(GameState& gs, android_app* app) {
    gs.net.pollReceived([&gs, app](const proto::Message& msg) {
        switch (msg.type) {
            case proto::MsgType::LoginOk:
                gs.loginReceived = true;
                gs.loginRequestPending = false;
                LOGI("game socket authenticated as %s", msg.payload.c_str());
                gs.net.send({proto::MsgType::GameListRequest, ""});
                if (gs.lanMode && !gs.gameId.empty()) {
                    gs.net.send({proto::MsgType::SelectServerInstance,
                                 gs.gameId + "|" + gs.serverInstanceId});
                }
                if (!gs.gameId.empty()) {
                    callActivityString(app, "onGameLoadingStatus", "Solicitando el mundo del juego...");
                    gs.net.send({proto::MsgType::GameWorldRequest, gs.gameId});
                    gs.worldRequestPending = true;
                    gs.worldTransferStarted = false;
                    gs.worldRequestRetryCount = 1;
                    gs.worldRequestRetryTimer = 0.f;
                    LOGI("requested native world for game '%s'", gs.gameId.c_str());
                } else {
                    failNativeGameWorld(gs, app, "La partida no tiene un identificador de juego válido.");
                }
                break;
            case proto::MsgType::LoginFail:
                LOGW("game socket login failed: %s", msg.payload.c_str());
                failNativeGameWorld(gs, app, "No se pudo autenticar la sesión del juego. Vuelve al menú e inicia sesión otra vez.");
                break;
            case proto::MsgType::GameListResponse:
                LOGI("game list from server: %s", msg.payload.c_str());
                break;
            case proto::MsgType::GameWorldLoading:
                gs.worldRequestPending = false;
                gs.worldTransferStarted = true;
                callActivityVoid(app, "onGameServerResponded");
                callActivityString(app, "onGameLoadingStatus", "El servidor está preparando el mundo...");
                LOGI("server acknowledged native world request for '%s'; waiting without a load timeout",
                     gs.gameId.c_str());
                break;
            case proto::MsgType::GameWorldResponse:
                LOGI("received native world response for '%s': %zu bytes", gs.gameId.c_str(), msg.payload.size());
                callActivityVoid(app, "onGameServerResponded");
                gs.worldRequestPending = false;
                gs.worldTransferStarted = false;
                callActivityString(app, "onGameLoadingStatus", "Construyendo el escenario 3D...");
                applyNativeGameWorld(gs, msg.payload, app);
                break;
            case proto::MsgType::MurderState: {
                const std::vector<std::string> fields = proto::splitFields(msg.payload);
                if ((gs.gameId == "murder-mystery" || gs.gameId == "murder-mystery-bots") &&
                        fields.size() >= 9) {
                    gs.murderOnlineCanAct = fields[0] == "PLAYING" && fields[8] == "1" &&
                            (fields[3] == "Asesino" || fields[3] == "Sheriff");
                    gs.murderOnlineSheriff = gs.murderOnlineCanAct && fields[3] == "Sheriff";
                    if (fields[0] == "PLAYING") {
                        if (fields[8] == "1" && fields[3] == "Asesino") {
                            gs.player.equippedTool = CharacterTool::Knife;
                        } else if (fields[8] == "1" && fields[3] == "Sheriff") {
                            gs.player.equippedTool = CharacterTool::SheriffBlaster;
                        } else {
                            gs.player.equippedTool = CharacterTool::None;
                        }
                    } else {
                        gs.player.equippedTool = CharacterTool::None;
                        if (gs.player.anim.state() == AnimState::Ragdoll) gs.player.anim.reset();
                        for (Character& remote : gs.remotePlayers) {
                            if (remote.anim.state() == AnimState::Ragdoll) remote.anim.reset();
                        }
                    }
                }
                callActivityString(app, "onMurderMysteryState", msg.payload);
                break;
            }
            case proto::MsgType::MurderRagdoll: {
                const std::vector<std::string> fields = proto::splitFields(msg.payload);
                if (fields.size() < 2 || fields[0].empty()) break;
                std::istringstream coords(fields[1]);
                float x = 0.f, y = 0.f, z = 0.f;
                char c1 = 0, c2 = 0;
                if (!(coords >> x >> c1 >> y >> c2 >> z) ||
                        c1 != ',' || c2 != ',' ||
                        !std::isfinite(x) || !std::isfinite(y) || !std::isfinite(z)) break;
                const Vec3 position{x, y, z};
                if (fields[0] == gs.player.playerName) {
                    gs.player.body.position = position;
                    gs.player.equippedTool = CharacterTool::None;
                    gs.player.body.velocity = {-0.35f, 1.65f, 0.25f};
                    gs.player.body.angularVelocity = {3.1f, -4.2f, 2.6f};
                    callActivityVoid(app, "playDeathSound");
                    gs.player.anim.triggerRagdoll();
                    gs.flingSystem.reset();
                    gs.jumpQueued = false;
                } else {
                    auto found = gs.remoteIndices.find(fields[0]);
                    if (found == gs.remoteIndices.end()) {
                        const size_t index = gs.remotePlayers.size();
                        gs.remotePlayers.push_back(makeRemoteCharacter(fields[0]));
                        gs.remoteIndices.emplace(fields[0], index);
                        found = gs.remoteIndices.find(fields[0]);
                    }
                    gs.remotePlayers[found->second].triggerRemoteRagdoll(position);
                }
                break;
            }
            case proto::MsgType::MurderMapWorld:
                callActivityString(app, "onGameLoadingStatus", "El servidor está cargando el mapa votado...");
                applyNativeGameWorld(gs, msg.payload, app);
                LOGI("loaded server-selected Murder Mystery map for '%s'", gs.gameId.c_str());
                break;
            case proto::MsgType::MurderTeleport: {
                std::istringstream teleport(msg.payload);
                float x = 0.f, y = 0.f, z = 0.f;
                char comma1 = 0, comma2 = 0;
                if ((teleport >> x >> comma1 >> y >> comma2 >> z) &&
                    comma1 == ',' && comma2 == ',' &&
                    std::isfinite(x) && std::isfinite(y) && std::isfinite(z)) {
                    gs.spawnPosition = {x, y, z};
                    gs.player.resetToSpawn(gs.spawnPosition);
                    gs.flingSystem.reset();
                    gs.jumpQueued = false;
                    gs.previousAnimState = AnimState::Normal;
                    LOGI("Murder Mystery server teleport: %.2f %.2f %.2f", x, y, z);
                }
                break;
            }
            case proto::MsgType::Error:
                failNativeGameWorld(gs, app, msg.payload.empty()
                        ? "El servidor rechazó la petición del mundo."
                        : "Error del servidor: " + msg.payload);
                break;
            case proto::MsgType::PositionBroadcast:
                updateRemotePlayer(gs, msg.payload);
                break;
            case proto::MsgType::FlingEvent: {
                if (!msg.payload.empty()) {
                    auto found = gs.remoteIndices.find(msg.payload);
                    if (found == gs.remoteIndices.end()) {
                        const size_t index = gs.remotePlayers.size();
                        gs.remotePlayers.push_back(makeRemoteCharacter(msg.payload));
                        gs.remoteIndices.emplace(msg.payload, index);
                        found = gs.remoteIndices.find(msg.payload);
                    }
                    gs.remotePlayers[found->second].triggerRemoteFling();
                }
                LOGI("remote Fling event: %s", msg.payload.c_str());
                break;
            }
            case proto::MsgType::ChatBroadcast: {
                const size_t separator = msg.payload.find('|');
                if (separator != std::string::npos) {
                    const std::string playerName = msg.payload.substr(0, separator);
                    const std::string text = msg.payload.substr(separator + 1);
                    if (!playerName.empty() && !text.empty()) {
                        Character* sender = nullptr;
                        if (playerName == gs.player.playerName) {
                            sender = &gs.player;
                        } else {
                            auto found = gs.remoteIndices.find(playerName);
                            if (found == gs.remoteIndices.end()) {
                                const size_t index = gs.remotePlayers.size();
                                gs.remotePlayers.push_back(makeRemoteCharacter(playerName));
                                gs.remoteIndices.emplace(playerName, index);
                                found = gs.remoteIndices.find(playerName);
                            }
                            if (found != gs.remoteIndices.end()) sender = &gs.remotePlayers[found->second];
                        }
                        if (sender) sender->setChatBubble(text);
                        showJavaChatMessage(app, playerName + ": " + text);
                    }
                }
                break;
            }
            default:
                break;
        }
    });
}

int32_t onInput(struct android_app* app, AInputEvent* event) {
    auto* gs = static_cast<GameState*>(app->userData);
    if (!gs || AInputEvent_getType(event) != AINPUT_EVENT_TYPE_MOTION || app->window == nullptr) return 0;
    const bool christmasStoryLocked = gs->offlineMode &&
            gs->gameId == "christmas-event-2026" &&
            gs->christmasStoryStage != ChristmasStoryStage::Inactive &&
            gs->christmasStoryStage != ChristmasStoryStage::Collecting &&
            gs->christmasStoryStage != ChristmasStoryStage::Complete;

    const int action = AMotionEvent_getAction(event);
    const int masked = action & AMOTION_EVENT_ACTION_MASK;
    const int actionIndex = (action & AMOTION_EVENT_ACTION_POINTER_INDEX_MASK) >> AMOTION_EVENT_ACTION_POINTER_INDEX_SHIFT;
    const float screenW = static_cast<float>(ANativeWindow_getWidth(app->window));
    const float screenH = static_cast<float>(ANativeWindow_getHeight(app->window));
    const size_t pointerCount = AMotionEvent_getPointerCount(event);

    if (masked == AMOTION_EVENT_ACTION_CANCEL) {
        gs->moveX = gs->moveZ = 0.f;
        gs->cameraPointerId = -1;
        gs->murderTouchPointerId = -1;
        gs->murderTouchMoved = false;
        return 1;
    }

    if (masked == AMOTION_EVENT_ACTION_DOWN || masked == AMOTION_EVENT_ACTION_POINTER_DOWN) {
        if (actionIndex < static_cast<int>(pointerCount)) {
            const float x = AMotionEvent_getX(event, actionIndex);
            const float y = AMotionEvent_getY(event, actionIndex);
            const int32_t pointerId = AMotionEvent_getPointerId(event, actionIndex);
            const bool offlineMurderCanAct = gs->offlineMode && gs->offlineMurder.active &&
                    gs->offlineMurder.phase == OfflineMurderPhase::Playing &&
                    gs->offlineMurder.playerAlive &&
                    (gs->offlineMurder.playerRole == OfflineMurderRole::Killer ||
                     gs->offlineMurder.playerRole == OfflineMurderRole::Sheriff);
            const bool canMurderTap = offlineMurderCanAct || gs->murderOnlineCanAct;
            const bool isResetTap = x > screenW * 0.78f && y < screenH * 0.23f;
            const bool isShiftLockTap = x > screenW * 0.76f &&
                                        y >= screenH * 0.26f && y <= screenH * 0.38f;
            const bool isJumpTap = x > screenW * 0.76f && x < screenW * 0.94f &&
                                   y > screenH * 0.70f && y < screenH * 0.96f;
            if (isResetTap) {
                if (!christmasStoryLocked) gs->resetQueued = true;
            } else if (isShiftLockTap) {
                if (!christmasStoryLocked) gs->camera.toggleShiftLock();
            } else if (isJumpTap) {
                if (!christmasStoryLocked) gs->jumpQueued = true;
            } else {
                if (canMurderTap && x > screenW * 0.46f &&
                        y > screenH * 0.18f && y < screenH * 0.94f) {
                    gs->murderTouchPointerId = pointerId;
                    gs->murderTouchStartX = x;
                    gs->murderTouchStartY = y;
                    gs->murderTouchMoved = false;
                }
                if (x > screenW * 0.52f && y < screenH * 0.54f) {
                    gs->cameraPointerId = pointerId;
                    gs->cameraLastX = x;
                    gs->cameraLastY = y;
                }
            }
        }
    }

    if (masked == AMOTION_EVENT_ACTION_MOVE && gs->murderTouchPointerId >= 0) {
        for (size_t i = 0; i < pointerCount; ++i) {
            if (AMotionEvent_getPointerId(event, i) == gs->murderTouchPointerId) {
                const float x = AMotionEvent_getX(event, i);
                const float y = AMotionEvent_getY(event, i);
                const float dx = x - gs->murderTouchStartX;
                const float dy = y - gs->murderTouchStartY;
                if (dx * dx + dy * dy > 22.f * 22.f) gs->murderTouchMoved = true;
                break;
            }
        }
    }

    if (masked == AMOTION_EVENT_ACTION_MOVE && gs->cameraPointerId >= 0 &&
            !christmasStoryLocked) {
        for (size_t i = 0; i < pointerCount; ++i) {
            if (AMotionEvent_getPointerId(event, i) == gs->cameraPointerId) {
                const float x = AMotionEvent_getX(event, i);
                const float y = AMotionEvent_getY(event, i);
                gs->camera.orbitPixels(x - gs->cameraLastX, y - gs->cameraLastY, screenH);
                gs->cameraLastX = x;
                gs->cameraLastY = y;
                break;
            }
        }
    }

    if ((masked == AMOTION_EVENT_ACTION_UP || masked == AMOTION_EVENT_ACTION_POINTER_UP) &&
        actionIndex < static_cast<int>(pointerCount)) {
        const int32_t releasedPointer = AMotionEvent_getPointerId(event, actionIndex);
        if (releasedPointer == gs->murderTouchPointerId) {
            const float x = AMotionEvent_getX(event, actionIndex);
            const float y = AMotionEvent_getY(event, actionIndex);
            const float dx = x - gs->murderTouchStartX;
            const float dy = y - gs->murderTouchStartY;
            if (!gs->murderTouchMoved && dx * dx + dy * dy <= 22.f * 22.f) {
                const float aspect = screenH > 0.f ? screenW / screenH : 1.f;
                const float halfHorizontalFov = std::atan(std::tan(0.52359878f) * aspect);
                const float normalizedX = std::max(-1.f, std::min(1.f,
                        (x / std::max(1.f, screenW)) * 2.f - 1.f));
                const float normalizedY = std::max(-1.f, std::min(1.f,
                        (y / std::max(1.f, screenH)) * 2.f - 1.f));
                const float aimYaw = gs->camera.yawRadians() +
                        normalizedX * halfHorizontalFov;
                const float aimPitch = -gs->camera.pitchRadians() -
                        normalizedY * 0.52359878f;
                gs->murderTouchAimYaw = aimYaw;
                gs->murderTouchAimPitch = aimPitch;
                gs->murderTouchActionQueued = true;
                const bool sheriff = gs->offlineMode
                        ? gs->offlineMurder.playerRole == OfflineMurderRole::Sheriff
                        : gs->murderOnlineSheriff;
                if (sheriff) {
                    const float horizontalScale = std::cos(aimPitch);
                    const Vec3 direction{horizontalScale * std::sin(aimYaw),
                                         std::sin(aimPitch),
                                         horizontalScale * std::cos(aimYaw)};
                    gs->sheriffShotFrom = {gs->player.body.position.x,
                            gs->player.body.position.y + 1.18f, gs->player.body.position.z};
                    gs->sheriffShotTo = gs->sheriffShotFrom + direction * 22.f;
                    gs->sheriffShotTimer = 0.18f;
                }
            }
            gs->murderTouchPointerId = -1;
            gs->murderTouchMoved = false;
        }
        if (releasedPointer == gs->cameraPointerId) gs->cameraPointerId = -1;
    }

    // The left-bottom virtual stick can be held at the same time as Jump or camera drag.
    bool joystickActive = false;
    for (size_t i = 0; i < pointerCount; ++i) {
        if ((masked == AMOTION_EVENT_ACTION_UP || masked == AMOTION_EVENT_ACTION_POINTER_UP) &&
            static_cast<int>(i) == actionIndex) continue;
        const float x = AMotionEvent_getX(event, i);
        const float y = AMotionEvent_getY(event, i);
        if (x < screenW * 0.46f && y > screenH * 0.45f) {
            const float centerX = screenW * 0.18f;
            const float centerY = screenH * 0.80f;
            const float radius = std::max(1.f, std::min(screenW, screenH) * 0.16f);
            float dx = (x - centerX) / radius;
            float dz = (y - centerY) / radius;
            const float length = std::sqrt(dx * dx + dz * dz);
            if (length > 1.f) { dx /= length; dz /= length; }
            gs->moveX = christmasStoryLocked ? 0.f : dx;
            gs->moveZ = christmasStoryLocked ? 0.f : dz;
            joystickActive = true;
            break;
        }
    }
    if (!joystickActive) gs->moveX = gs->moveZ = 0.f;
    return 1;
}

void onAppCmd(struct android_app* app, int32_t cmd) {
    auto* gs = static_cast<GameState*>(app->userData);
    if (!gs) return;
    switch (cmd) {
        case APP_CMD_INIT_WINDOW:
            if (app->window) {
                LOGI("APP_CMD_INIT_WINDOW: initializing EGL/GLES renderer");
                gs->rendererReady = gs->renderer.init(app->window, gs->graphicsQuality);
                if (!gs->rendererReady) {
                    const std::string detail = gs->renderer.lastError().empty()
                            ? "No se pudo crear la superficie OpenGL ES 3." : gs->renderer.lastError();
                    LOGW("renderer initialization failed: %s", detail.c_str());
                    callActivityString(app, "onGameRendererError", detail);
                } else {
                    LOGI("EGL/GLES renderer ready; graphics quality %d", gs->graphicsQuality);
                }
            }
            break;
        case APP_CMD_GAINED_FOCUS:
            // Android may pause native audio while the render/input loop survives.
            // Force the next grounded-motion tick to reassert the footsteps loop.
            gs->walkingSoundPlaying = false;
            break;
        case APP_CMD_TERM_WINDOW:
            gs->walkingSoundPlaying = false;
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

void stopGameState(GameState& gs) {
    gs.cancelConnection.store(true, std::memory_order_relaxed);
    if (gs.connectionThread.joinable()) gs.connectionThread.join();
    setOfflineGameChatMode(false);
    setActiveGameChatClient(nullptr);
    gs.net.disconnect();
    gs.renderer.shutdown();
}

} // namespace

void android_main(struct android_app* app) {
    LOGI("android_main entered; native game thread is alive");
    GameState gs;
    app->userData = &gs;
    app->onAppCmd = onAppCmd;
    app->onInputEvent = onInput;

    IntentExtras extras = readIntentExtras(app);
    gs.gameId = extras.gameId;
    gs.serverInstanceId = extras.serverInstanceId;
    gs.offlineMode = extras.offlineMode;
    gs.lanMode = extras.lanMode;
    setOfflineGameChatMode(gs.offlineMode && gs.gameId == "murder-mystery");
    gs.graphicsQuality = extras.graphicsQuality;
    gs.player.playerName = extras.offlineMode ? "Invitado" : extras.playerName;
    gs.player.resetToSpawn(gs.spawnPosition);
    LOGI("starting game '%s' as '%s', server %s:%d, offline=%d, graphics=%d",
         extras.gameId.c_str(), gs.player.playerName.c_str(), extras.serverHost.c_str(),
         extras.serverPort, extras.offlineMode ? 1 : 0, extras.graphicsQuality);

    const auto serverConnectStartedAt = std::chrono::steady_clock::now();
    if (gs.offlineMode) {
        callActivityString(app, "onGameLoadingStatus", "Cargando el juego local de Robad...");
        setupOfflineWorld(gs);
        if (gs.gameId == "fling-control-training") {
            publishFlingControlTutorialStep(gs, app, 0);
        }
        if (gs.gameId == "christmas-event-2026") {
            callActivityString(app, "onChristmasGiftHudProgress", "0");
            showJavaChatMessage(app, "Bienvenido al Evento de Navidad! Recoge los 10 regalos de la plaza.");
        } else if (gs.gameId == "fling-fan-game") {
            callActivityString(app, "onFlingFanClassUpdate", "1|0");
        } else if (gs.gameId == "murder-mystery") {
            showJavaChatMessage(app, "Robad: 10 bots se unieron a tu partida offline.");
        }
        initializeOfflineMurder(gs, app);
        callActivityString(app, "onGameLoadingStatus", "Preparando el mundo sin conexión...");
    } else {
        callActivityString(app, "onGameLoadingStatus", "Conectando con el servidor...");
        try {
            gs.connectionThread = std::thread([&gs, app, host = extras.serverHost, port = extras.serverPort]() {
                std::string error;
                bool ok = false;
                try {
                    ok = gs.net.connectToServer(host, port, error, &gs.cancelConnection);
                } catch (const std::exception& failure) {
                    error = std::string("native connect exception: ") + failure.what();
                    try { gs.net.disconnect(); } catch (...) { }
                } catch (...) {
                    error = "unknown native connect exception";
                    try { gs.net.disconnect(); } catch (...) { }
                }
                gs.connectionError = error;
                gs.connectionSucceeded.store(ok, std::memory_order_release);
                gs.connectionFinished.store(true, std::memory_order_release);
                if (app && app->looper) ALooper_wake(app->looper);
            });
        } catch (const std::exception& error) {
            gs.connectionError = std::string("No se pudo iniciar el hilo de conexión: ") + error.what();
            gs.connectionSucceeded.store(false, std::memory_order_release);
            gs.connectionFinished.store(true, std::memory_order_release);
        }
    }

    using Clock = std::chrono::steady_clock;
    // Lower graphics presets deliberately reduce both shader cost and frame rate.
    const int frameIntervalMs = gs.graphicsQuality == 0 ? 33 : (gs.graphicsQuality == 1 ? 25 : 16);
    const auto frameInterval = std::chrono::microseconds(frameIntervalMs * 1000);
    auto lastTime = Clock::now();
    auto nextFrame = lastTime;
    float joinElapsedSeconds = 0.f;
    bool joinReadyNotified = false;

    while (true) {
        int events = 0;
        android_poll_source* source = nullptr;
        int timeoutMs = -1;
        if (gs.rendererReady) {
            const auto now = Clock::now();
            const auto remaining = nextFrame - now;
            if (remaining > Clock::duration::zero()) {
                const auto roundedMs = std::chrono::duration_cast<std::chrono::milliseconds>(
                        remaining + std::chrono::milliseconds(1) - Clock::duration(1));
                timeoutMs = static_cast<int>(std::max<std::int64_t>(0, roundedMs.count()));
            } else {
                timeoutMs = 0;
            }
        }

        int pollResult;
        while ((pollResult = ALooper_pollOnce(timeoutMs, nullptr, &events,
                                               reinterpret_cast<void**>(&source))) >= 0) {
            if (source) source->process(app, source);
            source = nullptr;
            timeoutMs = 0; // drain pending lifecycle/input events without blocking again
            if (app->destroyRequested) {
                stopGameState(gs);
                return;
            }
        }

        if (app->destroyRequested) {
            stopGameState(gs);
            return;
        }

        if (!gs.offlineMode && !gs.connectionHandled &&
                gs.connectionFinished.load(std::memory_order_acquire)) {
            gs.connectionHandled = true;
            if (gs.connectionSucceeded.load(std::memory_order_acquire)) {
                gs.serverResponseElapsedSeconds = std::chrono::duration<float>(
                        Clock::now() - serverConnectStartedAt).count();
                gs.nativeSocketConnected = true;
                setActiveGameChatClient(&gs.net);
                if (!extras.playerName.empty() && !extras.playerPassword.empty()) {
                    gs.loginPayload = extras.playerName + "|" + extras.playerPassword;
                    gs.serverResponseElapsedSeconds = 0.f;
                    callActivityString(app, "onGameLoadingStatus", "Autenticando tu cuenta...");
                    gs.net.send({proto::MsgType::Login, gs.loginPayload});
                    gs.loginRequestPending = true;
                    gs.loginRetryCount = 1;
                    gs.loginRetryTimer = 0.f;
                } else {
                    failNativeGameWorld(gs, app,
                            "No hay una sesión iniciada. Vuelve al menú de Robad e inicia sesión antes de entrar a un juego.");
                }
            } else {
                LOGW("could not connect to server: %s", gs.connectionError.c_str());
                failNativeGameWorld(gs, app,
                        "No se pudo conectar al servidor nativo del juego: " + gs.connectionError);
            }
        }

        // Do not simulate or spin the CPU while Android has no renderable window.
        if (!gs.rendererReady) continue;

        const auto now = Clock::now();
        float dt = std::chrono::duration<float>(now - lastTime).count();
        dt = std::min(dt, 1.f / 30.f);
        lastTime = now;
        joinElapsedSeconds += dt;

        handleNetMessages(gs, app);
        if (gs.lanMode && gs.worldLoaded && !gs.worldLoadFailed && gs.nativeSocketConnected
                && !gs.net.isConnected() && !gs.lanServerErrorReported) {
            gs.lanServerErrorReported = true;
            LOGW("same-Wi-Fi game server disconnected while the game was active");
            callActivityVoid(app, "onLanServerDisconnected");
        }
        if (popMurderToolAttack()) gs.player.triggerToolAttack();
        if (gs.murderTouchActionQueued) {
            gs.murderTouchActionQueued = false;
            gs.player.triggerToolAttack();
            if (gs.offlineMode && gs.offlineMurder.active) {
                handleOfflineMurderPlayerAction(gs, app, gs.murderTouchAimYaw,
                                               gs.murderTouchAimPitch);
            } else if (gs.net.isConnected()) {
                char aim[72];
                std::snprintf(aim, sizeof(aim), "%.6f,%.6f",
                              gs.murderTouchAimYaw, gs.murderTouchAimPitch);
                gs.net.send({proto::MsgType::MurderAction, aim});
            }
        }
        gs.sheriffShotTimer = std::max(0.f, gs.sheriffShotTimer - dt);
        // Wait up to 50 seconds for Termux to acknowledge the login/world
        // request. This deadline stops as soon as GameWorldLoading arrives.
        // The subsequent map transfer and native scene construction have NO timeout.
        if (!gs.worldLoaded && !gs.worldLoadFailed && gs.nativeSocketConnected) {
            if (!gs.net.isConnected()) {
                failNativeGameWorld(gs, app,
                        "Se perdió la conexión con el servidor antes de recibir el mundo. Revisa que el servidor nativo de Termux siga activo en el puerto 7777.");
            } else if (!gs.worldTransferStarted) {
                gs.serverResponseElapsedSeconds = std::chrono::duration<float>(
                        Clock::now() - serverConnectStartedAt).count();
                if (gs.serverResponseElapsedSeconds >= SERVER_RESPONSE_TIMEOUT_SECONDS) {
                    failNativeGameWorld(gs, app,
                            "Termux no respondió en 50 segundos. Comprueba que el servidor Robad esté iniciado y que use el puerto configurado.");
                } else if (!gs.loginReceived && gs.loginRequestPending) {
                    gs.loginRetryTimer += dt;
                    if (gs.loginRetryTimer >= 5.f) {
                        gs.net.send({proto::MsgType::Login, gs.loginPayload});
                        ++gs.loginRetryCount;
                        gs.loginRetryTimer = 0.f;
                        LOGW("login response still pending; retrying authentication (%d)", gs.loginRetryCount);
                    }
                } else if (gs.loginReceived && gs.worldRequestPending) {
                    gs.worldRequestRetryTimer += dt;
                    if (gs.worldRequestRetryTimer >= 5.f) {
                        gs.net.send({proto::MsgType::GameWorldRequest, gs.gameId});
                        ++gs.worldRequestRetryCount;
                        gs.worldRequestRetryTimer = 0.f;
                        LOGW("world '%s' has not been acknowledged; retrying request (%d)",
                             gs.gameId.c_str(), gs.worldRequestRetryCount);
                    }
                }
            }
        }
        // Advance objects with assigned velocities before character contact.
        gs.world.advanceMovingBlocks(dt);

        // Move relative to the orbit camera, not fixed world axes.
        const float yaw = gs.camera.yawRadians();
        const float c = std::cos(yaw), s = std::sin(yaw);
        const Vec3 moveWorld{
            gs.moveX * c + gs.moveZ * s,
            0.f,
            -gs.moveX * s + gs.moveZ * c
        };
        const bool christmasStoryLocked = gs.offlineMode &&
                gs.gameId == "christmas-event-2026" &&
                gs.christmasStoryStage != ChristmasStoryStage::Inactive &&
                gs.christmasStoryStage != ChristmasStoryStage::Collecting &&
                gs.christmasStoryStage != ChristmasStoryStage::Complete;
        const bool offlineMurderSpectator = gs.offlineMurder.active &&
                gs.offlineMurder.phase == OfflineMurderPhase::Playing &&
                !gs.offlineMurder.playerAlive;
        if (christmasStoryLocked) {
            gs.moveX = gs.moveZ = 0.f;
            gs.jumpQueued = false;
            gs.resetQueued = false;
            gs.player.body.velocity = {};
        } else {
            gs.player.setCameraFacing(gs.camera.shiftLockEnabled(),
                                      gs.camera.characterFacingYawRadians());
            gs.player.applyMoveInput(offlineMurderSpectator ? Vec3{} : moveWorld, dt);
            if (g_regenerateRequested.exchange(false, std::memory_order_acq_rel)) {
                gs.resetQueued = true;
            }
            if (gs.resetQueued) {
                LOGI("Gameplay audio event: Oof / regenerate");
                callActivityVoid(app, "playDeathSound");
                gs.player.resetToSpawn(gs.spawnPosition);
                gs.flingSystem.reset();
                gs.jumpQueued = false;
                gs.resetQueued = false;
                gs.previousAnimState = AnimState::Normal;
                if (gs.gameId == "fling-control-training") {
                    resetFlingControlTraining(gs, app);
                }
            }
            if (gs.jumpQueued) {
                if (gs.player.tryJump(gs.world)) {
                    LOGI("Gameplay audio event: Action Jump");
                    callActivityVoid(app, "playJumpSound");
                }
                gs.jumpQueued = false;
            }
            gs.player.update(gs.flingSystem, gs.world, dt, gs.offlineMode);
        }
        updateFlingControlTraining(gs, app);
        updateFlingFanGame(gs, app);
        const float playerFeetY = gs.player.body.position.y - gs.player.body.height * 0.5f;
        float stepSupportTop = 0.f;
        const bool hasStepSupport = gs.world.findSupportHeightBelow(
            gs.player.body.position.x, gs.player.body.position.z,
            gs.player.body.radius, playerFeetY, stepSupportTop, nullptr, 0.16f);
        const bool stepGrounded = gs.player.anim.state() == AnimState::Normal &&
            hasStepSupport &&
            std::fabs(playerFeetY - stepSupportTop) <= 0.16f &&
            std::fabs(gs.player.body.velocity.y) < 0.45f;
        const float horizontalWalkSpeed = std::sqrt(
            gs.player.body.velocity.x * gs.player.body.velocity.x +
            gs.player.body.velocity.z * gs.player.body.velocity.z);
        const bool shouldPlayWalkingSound = stepGrounded && horizontalWalkSpeed > 0.25f;
        if (shouldPlayWalkingSound != gs.walkingSoundPlaying) {
            callActivityVoid(app, shouldPlayWalkingSound ? "startWalkingSound" : "stopWalkingSound");
            gs.walkingSoundPlaying = shouldPlayWalkingSound;
        }
        const bool eliminatedInMurderRound = gs.offlineMurder.active &&
                gs.offlineMurder.phase == OfflineMurderPhase::Playing &&
                !gs.offlineMurder.playerAlive;
        if (gs.player.body.position.y < -60.f && !eliminatedInMurderRound) {
            LOGI("Gameplay audio event: Oof / void recovery");
            LOGI("player fell below the void recovery plane; returning to this game's spawn");
            callActivityVoid(app, "playDeathSound");
            gs.player.resetToSpawn(gs.spawnPosition);
            gs.flingSystem.reset();
            gs.previousAnimState = AnimState::Normal;
            if (gs.gameId == "fling-control-training") {
                resetFlingControlTraining(gs, app);
            }
        }

        if (gs.offlineMode) {
            updateOfflineBots(gs, dt, app);
            updateOfflineMurder(gs, dt, app);
        } else {
            for (Character& remote : gs.remotePlayers) remote.updateRemoteVisual(dt, gs.world);
        }
        resolveCharacterContacts(gs, dt);
        updateChristmasEvent(gs, app, dt);

        if (gs.player.anim.state() == AnimState::Flinging &&
                gs.previousAnimState != AnimState::Flinging) {
            LOGI("Gameplay audio event: Fling Splat");
            callActivityVoid(app, "playFlingSound");
            if (gs.net.isConnected()) {
                gs.net.send({proto::MsgType::FlingEvent, gs.player.playerName});
            }
        }
        gs.previousAnimState = gs.player.anim.state();

        gs.networkSendTimer += dt;
        if (gs.net.isConnected() && gs.networkSendTimer >= (1.f / 15.f)) {
            gs.networkSendTimer = 0.f;
            char buf[160];
            std::snprintf(buf, sizeof(buf), "%.3f,%.3f,%.3f,%.3f",
                          gs.player.body.position.x, gs.player.body.position.y,
                          gs.player.body.position.z, gs.player.yaw());
            gs.net.send({proto::MsgType::PositionUpdate, buf});
        }

        gs.renderer.renderFrame(gs.world, gs.player, gs.remotePlayers,
                                gs.camera, gs.moveX, gs.moveZ,
                                gs.sheriffShotTimer > 0.f ? &gs.sheriffShotFrom : nullptr,
                                gs.sheriffShotTimer > 0.f ? &gs.sheriffShotTo : nullptr,
                                gs.sheriffShotTimer,
                                gs.camera.shiftLockEnabled(),
                                gs.gameId == "christmas-event-2026",
                                gs.christmasGiftsCollected,
                                gs.christmasEventElapsed,
                                gs.christmasCameraFocusActive ? &gs.christmasCameraFocus : nullptr);

        // Avatar thumbnails are rendered on this same thread so the EGL context
        // remains current. Each player's own device uploads its authentic 3D pose.
        AvatarThumbnailRequest thumbnailRequest;
        if (gs.worldLoaded && isDefaultAvatarGpuReady() &&
                popAvatarThumbnailRequest(thumbnailRequest)) {
            const uint32_t color = thumbnailRequest.shirtColorArgb;
            const Vec3 shirtColor{
                static_cast<float>((color >> 16) & 0xffu) / 255.f,
                static_cast<float>((color >> 8) & 0xffu) / 255.f,
                static_cast<float>(color & 0xffu) / 255.f
            };
            Character avatarPreview;
            avatarPreview.playerName = thumbnailRequest.username;
            avatarPreview.resetToSpawn({0.f, 0.90f, 0.f});
            avatarPreview.facingYaw = 0.f;
            std::vector<uint8_t> thumbnailRgba;
            const bool rendered = gs.renderer.renderAvatarThumbnail(
                    avatarPreview, shirtColor, 160, 216, thumbnailRgba);
            if (!rendered) thumbnailRgba.clear();
            callActivityAvatarThumbnail(app, thumbnailRequest.cacheKey,
                    thumbnailRequest.username, thumbnailRgba,
                    rendered ? 160 : 0, rendered ? 216 : 0);
        }
        // Let the first real 3D frame reach the screen before hiding the
        // full-screen Java join card. Java enforces its minimum display time.
        if (!joinReadyNotified && gs.worldLoaded && joinElapsedSeconds >= 1.85f) {
            callActivityVoid(app, "onGameReady");
            joinReadyNotified = true;
        }

        nextFrame += frameInterval;
        const auto afterRender = Clock::now();
        if (afterRender - nextFrame > frameInterval * 2) nextFrame = afterRender + frameInterval;
    }
}

extern "C" JNIEXPORT void JNICALL
Java_com_flingengine_game_GameNativeActivity_nativeRegenerate(JNIEnv*, jclass) {
    g_regenerateRequested.store(true, std::memory_order_release);
}
