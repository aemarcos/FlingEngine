#pragma once
#include "../math/Vec3.h"
#include "../math/Mat4.h"
#include <algorithm>
#include <cmath>
namespace fling {
struct RigidBody {
    Vec3 position{0.f,0.f,0.f}, velocity{0.f,0.f,0.f}, angularVelocity{0.f,0.f,0.f};
    Orientation orientation;
    float mass=70.f, restitution=0.58f, staticFriction=0.72f, dynamicFriction=0.52f;
    float angularDamping=0.98f, linearDamping=0.995f;
    Vec3 centerOfMassLocal{0.f,-0.035f,0.f}, accumulatedForce{}, accumulatedTorque{};
    float radius=0.35f, height=1.7f;
    float safeMass() const { return std::max(0.01f,mass); }
    Vec3 worldCenterOfMass() const { return position+orientation.rotateVector(centerOfMassLocal); }
    Vec3 inverseInertiaLocal() const {
        const float m=safeMass(), r=std::max(0.01f,radius), h=std::max(height,2.f*r);
        const float ixz=std::max(0.001f,m*(3.f*r*r+h*h)/12.f);
        const float iy=std::max(0.001f,0.5f*m*r*r);
        return {1.f/ixz,1.f/iy,1.f/ixz};
    }
    void applyAngularImpulse(const Vec3& worldImpulse) {
        const Vec3 local=orientation.inverseRotateVector(worldImpulse), invI=inverseInertiaLocal();
        const Vec3 delta{local.x*invI.x,local.y*invI.y,local.z*invI.z};
        angularVelocity+=orientation.rotateVector(delta);
    }
    void applyImpulse(const Vec3& impulse,const Vec3& contactPointOffset) {
        velocity+=impulse*(1.f/safeMass());
        const Vec3 com=orientation.rotateVector(centerOfMassLocal);
        applyAngularImpulse(Vec3::cross(contactPointOffset-com,impulse));
    }
    void applyImpulseAtWorldPoint(const Vec3& point,const Vec3& impulse) {
        applyImpulse(impulse,point-position);
    }
    void applyForce(const Vec3& force,const Vec3& pointOffset={}) {
        accumulatedForce+=force;
        const Vec3 com=orientation.rotateVector(centerOfMassLocal);
        accumulatedTorque+=Vec3::cross(pointOffset-com,force);
    }
    void applyTorque(const Vec3& torque) { accumulatedTorque+=torque; }
    void integrate(float dt,float gravity) {
        const float step=std::max(0.f,std::min(dt,0.05f));
        if(step<=0.f){accumulatedForce={};accumulatedTorque={};return;}
        velocity.y-=std::max(0.f,gravity)*step;
        velocity+=accumulatedForce*(step/safeMass());
        applyAngularImpulse(accumulatedTorque*step);
        velocity*=std::pow(std::max(0.f,linearDamping),step*60.f);
        angularVelocity*=std::pow(std::max(0.f,angularDamping),step*60.f);
        position+=velocity*step;
        orientation.integrate(angularVelocity,step);
        accumulatedForce={};accumulatedTorque={};
    }
    void resolveGroundCollision(float groundY) {
        const float bottom=position.y-height*0.5f;
        if(bottom<groundY){
            position.y+=groundY-bottom;
            if(velocity.y<0.f)velocity.y=-velocity.y*restitution;
            const float f=std::clamp(dynamicFriction,0.f,1.f), retain=std::max(0.f,1.f-f*0.45f);
            velocity.x*=retain;velocity.z*=retain;angularVelocity*=std::max(0.f,1.f-f*0.30f);
        }
    }
    float speed() const { return velocity.length(); }
};
} // namespace fling
