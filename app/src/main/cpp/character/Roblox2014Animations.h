#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <string>
#include <vector>

// Original Roblox R6 KeyframeSequence data. Each local CFrame is a
// Motor6D.Transform for the named part, parented exactly as in Pose hierarchy.
// No skeleton/Bone indexing or absolute world-space part positions are used.
namespace fling::roblox2014 {
inline constexpr char kPacked[] = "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";
inline constexpr std::size_t kFrameCount=19;
inline constexpr std::size_t kMotorCount=6;
inline constexpr std::size_t kTransformBytes=14;
inline constexpr std::size_t kClipBytes=kFrameCount*kMotorCount*kTransformBytes;
inline constexpr float kDuration=0.625f;

struct MotorCFrame {
    float x,y,z;
    float qx,qy,qz,qw;
};
struct Keyframe {
    float time;
    std::array<MotorCFrame,kMotorCount> motors; // Torso, Head, RightArm, LeftArm, LeftLeg, RightLeg
};
struct R6Motor6DPose {
    MotorCFrame humanoidRootPart;
    MotorCFrame torso;
    MotorCFrame head;
    MotorCFrame rightArm;
    MotorCFrame leftArm;
    MotorCFrame leftLeg;
    MotorCFrame rightLeg;
};
inline constexpr MotorCFrame kIdentity{0.f,0.f,0.f,0.f,0.f,0.f,1.f};

inline const std::vector<std::uint8_t>& packedBytes() {
    static const std::vector<std::uint8_t> result=[] {
        const std::string text(kPacked);
        std::vector<std::uint8_t> bytes; bytes.reserve(text.size()*3/4);
        auto value=[](char c)->int {
            if(c>='A'&&c<='Z') return c-'A';
            if(c>='a'&&c<='z') return c-'a'+26;
            if(c>='0'&&c<='9') return c-'0'+52;
            if(c=='+') return 62;
            if(c=='/') return 63;
            return -1;
        };
        unsigned accumulator=0; int bits=0;
        for(char c:text) {
            if(c=='=') break;
            int v=value(c); if(v<0) continue;
            accumulator=(accumulator<<6)|static_cast<unsigned>(v);
            bits+=6;
            if(bits>=8) { bits-=8; bytes.push_back(static_cast<std::uint8_t>((accumulator>>bits)&255)); }
        }
        return bytes;
    }();
    return result;
}
inline std::int16_t readI16(const std::vector<std::uint8_t>& bytes,std::size_t offset) {
    const std::uint16_t raw=static_cast<std::uint16_t>(bytes[offset])|
        (static_cast<std::uint16_t>(bytes[offset+1])<<8);
    return static_cast<std::int16_t>(raw);
}
inline MotorCFrame readMotorCFrame(const std::vector<std::uint8_t>& bytes,std::size_t offset) {
    float qx=static_cast<float>(readI16(bytes,offset+6))/32767.f;
    float qy=static_cast<float>(readI16(bytes,offset+8))/32767.f;
    float qz=static_cast<float>(readI16(bytes,offset+10))/32767.f;
    float qw=static_cast<float>(readI16(bytes,offset+12))/32767.f;
    const float norm=std::sqrt(qx*qx+qy*qy+qz*qz+qw*qw);
    const float inv=norm>1e-7f?1.f/norm:1.f;
    return {
        static_cast<float>(readI16(bytes,offset))/10000.f,
        static_cast<float>(readI16(bytes,offset+2))/10000.f,
        static_cast<float>(readI16(bytes,offset+4))/10000.f,
        qx*inv,qy*inv,qz*inv,qw*inv
    };
}
inline const std::array<Keyframe,kFrameCount>& frames(bool climb) {
    static const auto walk=[] {
        std::array<Keyframe,kFrameCount> out{};
        const auto& bytes=packedBytes();
        for(std::size_t f=0;f<kFrameCount;++f) {
            out[f].time=static_cast<float>(f)*kDuration/static_cast<float>(kFrameCount-1);
            for(std::size_t motor=0;motor<kMotorCount;++motor)
                out[f].motors[motor]=readMotorCFrame(bytes,(f*kMotorCount+motor)*kTransformBytes);
        }
        return out;
    }();
    static const auto climbFrames=[] {
        std::array<Keyframe,kFrameCount> out{};
        const auto& bytes=packedBytes();
        for(std::size_t f=0;f<kFrameCount;++f) {
            out[f].time=static_cast<float>(f)*kDuration/static_cast<float>(kFrameCount-1);
            for(std::size_t motor=0;motor<kMotorCount;++motor)
                out[f].motors[motor]=readMotorCFrame(bytes,kClipBytes+(f*kMotorCount+motor)*kTransformBytes);
        }
        return out;
    }();
    return climb?climbFrames:walk;
}
inline MotorCFrame interpolate(const MotorCFrame&a,const MotorCFrame&b,float alpha) {
    float bx=b.qx,by=b.qy,bz=b.qz,bw=b.qw;
    float dot=a.qx*bx+a.qy*by+a.qz*bz+a.qw*bw;
    if(dot<0.f) { dot=-dot; bx=-bx; by=-by; bz=-bz; bw=-bw; }
    float qx,qy,qz,qw;
    if(dot>0.9995f) {
        qx=a.qx+(bx-a.qx)*alpha; qy=a.qy+(by-a.qy)*alpha;
        qz=a.qz+(bz-a.qz)*alpha; qw=a.qw+(bw-a.qw)*alpha;
        const float norm=std::sqrt(qx*qx+qy*qy+qz*qz+qw*qw);
        const float inv=norm>1e-7f?1.f/norm:1.f;
        qx*=inv; qy*=inv; qz*=inv; qw*=inv;
    } else {
        const float theta=std::acos(std::max(-1.f,std::min(1.f,dot)));
        const float sinTheta=std::sin(theta);
        const float wa=std::sin((1.f-alpha)*theta)/sinTheta;
        const float wb=std::sin(alpha*theta)/sinTheta;
        qx=a.qx*wa+bx*wb; qy=a.qy*wa+by*wb;
        qz=a.qz*wa+bz*wb; qw=a.qw*wa+bw*wb;
    }
    return {a.x+(b.x-a.x)*alpha,a.y+(b.y-a.y)*alpha,a.z+(b.z-a.z)*alpha,qx,qy,qz,qw};
}
inline R6Motor6DPose sample(bool climb,float elapsed) {
    const auto& clip=frames(climb);
    const float time=std::fmod(std::max(0.f,elapsed),kDuration);
    std::size_t left=0,right=kFrameCount-1;
    if(time>=clip.back().time) left=right=kFrameCount-1;
    else for(std::size_t i=0;i+1<kFrameCount;++i)
        if(time>=clip[i].time && time<=clip[i+1].time) { left=i; right=i+1; break; }
    const float span=clip[right].time-clip[left].time;
    const float alpha=span>1e-6f?std::max(0.f,std::min(1.f,(time-clip[left].time)/span)):0.f;
    std::array<MotorCFrame,kMotorCount> m{};
    for(std::size_t i=0;i<kMotorCount;++i) m[i]=interpolate(clip[left].motors[i],clip[right].motors[i],alpha);
    // The source Pose tree is: HumanoidRootPart -> Torso -> (Head, both arms, both legs).
    // HumanoidRootPart's CFrame is identity in every supplied source keyframe.
    return {kIdentity,m[0],m[1],m[2],m[3],m[4],m[5]};
}
inline R6Motor6DPose sampleWalk(float elapsed) { return sample(false,elapsed); }
inline R6Motor6DPose sampleClimb(float elapsed) { return sample(true,elapsed); }
} // namespace fling::roblox2014
