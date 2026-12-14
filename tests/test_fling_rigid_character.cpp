#include "../app/src/main/cpp/character/Character.h"
#include <cassert>
#include <cmath>
#include <iostream>
using namespace fling;
int main(){
    RigidBody b;b.mass=70.f;b.radius=0.34f;b.height=1.8f;
    b.applyImpulseAtWorldPoint({0.f,0.82f,0.f},{70.f,0.f,0.f});
    assert(b.velocity.x>0.9f&&b.velocity.x<1.1f);
    assert(b.angularVelocity.length()>0.1f);
    b.integrate(1.f/30.f,0.f);assert(std::fabs(b.orientation.angleRad)>0.001f);

    AnimationController anim;anim.triggerFling();
    for(int i=0;i<179;++i)anim.update(1.f/60.f);
    assert(anim.state()==AnimState::Flinging&&anim.isPhysicsDriven()&&anim.isControlLocked());
    anim.update(1.f/60.f);anim.update(1.f/60.f);
    assert(anim.state()==AnimState::Normal&&!anim.isControlLocked());

    PhysicsWorld world;Character avatar;avatar.resetToSpawn({1.f,0.9f,0.f});
    FlingSystem fs;avatar.anim.triggerFling();const float swing=avatar.walkSwing();
    avatar.update(fs,world,1.f/60.f);
    assert(avatar.anim.state()==AnimState::Flinging&&avatar.anim.isControlLocked());
    assert(avatar.walkSwing()==swing);

    Character victim;victim.resetToSpawn({1.f,0.9f,0.f});
    Character attacker;attacker.resetToSpawn({0.5f,0.9f,0.f});
    attacker.body.velocity={12.f,0.f,0.f};
    const CharacterContact hit=world.testCharacterPair(victim.body.position,victim.body.radius,
        victim.body.height,attacker.body.position,attacker.body.radius,attacker.body.height);
    assert(hit.hit);FlingSystem victimFs;
    victimFs.resolveCharacterImpact(victim.body,victim.anim,attacker.body,hit);
    assert(victim.anim.state()==AnimState::Flinging&&victim.body.velocity.y>0.f);

    Character attackerLocal;attackerLocal.resetToSpawn({0.f,0.9f,0.f});
    attackerLocal.body.velocity={12.f,0.f,0.f};
    Character remoteVictim;remoteVictim.resetToSpawn({0.5f,0.9f,0.f});
    const CharacterContact reverse=world.testCharacterPair(attackerLocal.body.position,
        attackerLocal.body.radius,attackerLocal.body.height,remoteVictim.body.position,
        remoteVictim.body.radius,remoteVictim.body.height);
    FlingSystem attackerFs;
    attackerFs.resolveCharacterImpact(attackerLocal.body,attackerLocal.anim,remoteVictim.body,reverse);
    assert(attackerLocal.anim.state()==AnimState::Normal);

    Character remote;
    remote.setRemotePhysicsState({2.f,0.9f,0.f},0.f,{4.f,8.f,0.f},{0.f,5.f,0.f},
        {0.f,1.f,0.f},0.7f,static_cast<int>(AnimState::Flinging),0.5f);
    remote.updateRemoteVisual(1.f/30.f);
    assert(remote.anim.state()==AnimState::Flinging);
    assert(remote.body.velocity.y>0.f&&remote.body.orientation.angleRad>0.f);
    std::cout<<"Single-body R6 Fling and 3-second recovery tests passed.\n";
    return 0;
}
