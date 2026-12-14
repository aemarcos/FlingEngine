#pragma once
#include <string>
#include <algorithm>
#include <cmath>

namespace fling {

enum class AnimState {
    Normal,     // idle/walk/run, driven by player input as usual
    Flinging,   // STIFF — body is a single rigid piece tumbling through the air/ground
    GettingUp,  // short recovery animation, no player control yet
};

// Locks locomotion and freezes the classic R6 pose during the Fling interval.
class AnimationController {
public:
    explicit AnimationController(float stiffDurationSeconds = 3.0f,
                                  float getUpDurationSeconds = 0.0f)
        : stiffDuration_(stiffDurationSeconds), getUpDuration_(getUpDurationSeconds) {}

    void triggerFling() {
        state_ = AnimState::Flinging;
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

            case AnimState::Flinging:
                timer_ += dt;
                if (timer_ >= stiffDuration_) {
                    state_ = getUpDuration_ > 0.f ? AnimState::GettingUp : AnimState::Normal;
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
        }
    }

    AnimState state() const { return state_; }
    float elapsedSeconds() const { return timer_; }
    void applyNetworkState(int value,float elapsed) {
        if(value<0||value>static_cast<int>(AnimState::GettingUp)){reset();return;}
        state_=static_cast<AnimState>(value);
        float duration=state_==AnimState::Flinging?stiffDuration_:
                       state_==AnimState::GettingUp?getUpDuration_:0.f;
        timer_=std::clamp(std::isfinite(elapsed)?elapsed:0.f,0.f,duration);
    }

    // True while the body should be driven purely by rigid-body physics
    // (no normal walk/run animation, no player movement input).
    bool isPhysicsDriven() const { return state_ == AnimState::Flinging; }

    // True while the player has no movement control (stiff + getting up).
    bool isControlLocked() const { return state_ != AnimState::Normal; }

    const char* currentClipName() const {
        switch (state_) {
            case AnimState::Normal:    return "idle_or_locomotion";
            case AnimState::Flinging:  return "stiff_tpose_fling"; // frozen brace pose
            case AnimState::GettingUp: return "get_up";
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
