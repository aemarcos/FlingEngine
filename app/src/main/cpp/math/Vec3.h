#pragma once
#include <cmath>
#include <algorithm>

namespace fling {

struct Vec3 {
    float x = 0.f, y = 0.f, z = 0.f;

    Vec3() = default;
    Vec3(float x_, float y_, float z_) : x(x_), y(y_), z(z_) {}

    Vec3 operator+(const Vec3& o) const { return {x + o.x, y + o.y, z + o.z}; }
    Vec3 operator-(const Vec3& o) const { return {x - o.x, y - o.y, z - o.z}; }
    Vec3 operator-() const { return {-x, -y, -z}; }
    Vec3 operator*(float s) const { return {x * s, y * s, z * s}; }
    Vec3& operator+=(const Vec3& o) { x += o.x; y += o.y; z += o.z; return *this; }
    Vec3& operator-=(const Vec3& o) { x -= o.x; y -= o.y; z -= o.z; return *this; }
    Vec3& operator*=(float s) { x *= s; y *= s; z *= s; return *this; }

    float length() const { return std::sqrt(x * x + y * y + z * z); }

    Vec3 normalized() const {
        float len = length();
        if (len < 1e-6f) return {0.f, 0.f, 0.f};
        return {x / len, y / len, z / len};
    }

    static float dot(const Vec3& a, const Vec3& b) {
        return a.x * b.x + a.y * b.y + a.z * b.z;
    }

    static Vec3 cross(const Vec3& a, const Vec3& b) {
        return {
            a.y * b.z - a.z * b.y,
            a.z * b.x - a.x * b.z,
            a.x * b.y - a.y * b.x
        };
    }

    static Vec3 lerp(const Vec3& a, const Vec3& b, float t) {
        return a + (b - a) * t;
    }
};

// Axis-angle rotation state used for the character's "no-joints" rigid orientation.
// Because the character has no articulated bones, its whole body is represented
// by a single rotating rigid frame (quaternion-lite: axis + angle in radians).
struct Orientation {
    Vec3 axis{0.f, 1.f, 0.f};
    float angleRad = 0.f;

    Vec3 rotateVector(const Vec3& value) const {
        const Vec3 n = axis.normalized();
        if (n.length() < 1e-6f || std::fabs(angleRad) < 1e-7f) return value;
        const float c = std::cos(angleRad), s = std::sin(angleRad);
        return value*c + Vec3::cross(n,value)*s + n*(Vec3::dot(n,value)*(1.f-c));
    }

    Vec3 inverseRotateVector(const Vec3& value) const {
        Orientation inverse = *this;
        inverse.angleRad = -inverse.angleRad;
        return inverse.rotateVector(value);
    }

    void integrate(const Vec3& angularVelocity, float dt) {
        const float safeDt = std::max(0.f, std::min(dt, 0.05f));
        const float omega = angularVelocity.length();
        if (omega < 1e-5f || safeDt <= 0.f) return;
        const Vec3 a = axis.normalized();
        const float h = angleRad * 0.5f, sh = std::sin(h);
        const float cw=std::cos(h), cx=a.x*sh, cy=a.y*sh, cz=a.z*sh;
        const float dh=omega*safeDt*0.5f, ds=std::sin(dh);
        const Vec3 da=angularVelocity*(1.f/omega);
        const float dw=std::cos(dh), dx=da.x*ds, dy=da.y*ds, dz=da.z*ds;
        float nw=dw*cw-dx*cx-dy*cy-dz*cz;
        float nx=dw*cx+dx*cw+dy*cz-dz*cy;
        float ny=dw*cy-dx*cz+dy*cw+dz*cx;
        float nz=dw*cz+dx*cy-dy*cx+dz*cw;
        const float norm=std::sqrt(nw*nw+nx*nx+ny*ny+nz*nz);
        if(norm<1e-7f)return;
        nw/=norm; nx/=norm; ny/=norm; nz/=norm;
        if(nw<0.f){nw=-nw;nx=-nx;ny=-ny;nz=-nz;}
        const float w=std::clamp(nw,-1.f,1.f);
        angleRad=2.f*std::acos(w);
        const float sinHalf=std::sqrt(std::max(0.f,1.f-w*w));
        if(sinHalf>1e-5f) axis={nx/sinHalf,ny/sinHalf,nz/sinHalf};
        else {axis={0.f,1.f,0.f};angleRad=0.f;}
    }
};

} // namespace fling
