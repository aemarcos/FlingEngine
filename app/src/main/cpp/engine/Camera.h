#pragma once
#include "../math/Mat4.h"

namespace fling {

class Camera {
public:
    float fovYRad = 60.f * 3.14159265f / 180.f;
    float aspect = 1.f;
    float nearZ = 0.1f, farZ = 200.f;

    // Third-person follow offset behind/above the target.
    Vec3 followOffset{0.f, 2.5f, 6.f};

    Mat4 viewMatrix(const Vec3& targetPos) const {
        Vec3 eye = targetPos + followOffset;
        return Mat4::lookAt(eye, targetPos, {0.f, 1.f, 0.f});
    }

    Mat4 projMatrix() const {
        return Mat4::perspective(fovYRad, aspect, nearZ, farZ);
    }
};

} // namespace fling
