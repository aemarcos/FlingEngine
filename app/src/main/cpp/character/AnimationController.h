#pragma once
#include <string>

namespace fling {

enum class AnimState {
    Normal,     // idle/walk/run, driven by player input as usual
    Sitting,    // seated on the Fling Control launch seat until jump input
    Flinging,   // STIFF — body is a single rigid piece tumbling through the air/ground
    GettingUp,  // short recovery animation; movement returns during the get-up
    Ragdoll,    // eliminated Murder Mystery character; remains limp until next round
};

// Drives which animation clip plays and how long the character stays "tiesa" (stiff)
// after a Fling is triggered: hold the body briefly, then stand up,
// then return control/animations to normal.
class AnimationController {
public:
    explicit AnimationController(float stiffDurationSeconds = 1.5f,
                                  float getUpDurationSeconds = 0.48f)
        : stiffDuration_(stiffDurationSeconds), getUpDuration_(getUpDurationSeconds) {}

    void triggerSit() { state_ = AnimState::Sitting; timer_ = 0.f; }
    void releaseSit() { if (state_ == AnimState::Sitting) { state_ = AnimState::Normal; timer_ = 0.f; } }

    void triggerFling() {
        state_ = AnimState::Flinging;
        timer_ = 0.f;
    }

    void triggerRagdoll() {
        state_ = AnimState::Ragdoll;
        timer_ = 0.f;
    }

    void reset() {
        state_ = AnimState::Normal;
        timer_ = 0.f;
    }

    // Call every frame with dt in seconds.
    void update(float dt) {
        switch (state_) {
            case AnimState::Normal:
                break; // nothing to do, normal gameplay animations keep playing elsewhere

            case AnimState::Sitting:
                break; // the seated pose is held until jump input releases it

            case AnimState::Flinging:
                timer_ += dt;
                if (timer_ >= stiffDuration_) {
                    state_ = AnimState::GettingUp;
                    timer_ = 0.f;
                }
                break;

            case AnimState::GettingUp:
                timer_ += dt;
                if (timer_ >= getUpDuration_) {
                    state_ = AnimState::Normal;
                    timer_ = 0.f;
                }
                break;

            case AnimState::Ragdoll:
                timer_ += dt; // elapsed time drives damped, articulated limp-limb motion
                break; // eliminated participants remain down until the next round
        }
    }

    AnimState state() const { return state_; }
    float stateTime() const { return timer_; }

    // True while the body should be driven purely by rigid-body physics
    // (no normal walk/run animation, no player movement input).
    bool isPhysicsDriven() const {
        return state_ == AnimState::Flinging || state_ == AnimState::Ragdoll;
    }

    // The player can steer while airborne and during the get-up blend.
    bool isControlLocked() const {
        return state_ == AnimState::Sitting || state_ == AnimState::Flinging || state_ == AnimState::Ragdoll;
    }

    float getUpDurationSeconds() const { return getUpDuration_; }

    const char* currentClipName() const {
        switch (state_) {
            case AnimState::Normal:    return "idle_or_locomotion";
            case AnimState::Sitting:   return "fling_control_seated";
            case AnimState::Flinging:  return "stiff_tpose_fling"; // frozen brace pose
            case AnimState::GettingUp: return "get_up";
            case AnimState::Ragdoll:   return "murder_mystery_ragdoll";
        }
        return "idle_or_locomotion";
    }

private:
    AnimState state_ = AnimState::Normal;
    float timer_ = 0.f;
    float stiffDuration_;
    float getUpDuration_;
};

} // namespace fling
