# Robad 2014 v1.9.110 — multipart whole-body pressure physics

This update fixes the weak single-joint response reported during wall contact.
Every validated R6 collision part (head/face, head top, torso, both arms/hands,
both legs and feet) now contributes an off-centre contact impulse to a common
centre-of-mass spring. The shared body pivot rotates and translates the complete
visible R6 assembly; the local movement root also receives a bounded linear
recoil so the whole character moves away from the obstacle, not just the torso.

Head-front contact still uses the dedicated face sensor. Head-top/ceiling,
torso, arm, hand, leg and foot collisions use the multipart collision manifold.
The response is damped and returns to neutral after pressure is released.

No ragdoll is created by ordinary pressure contacts. Existing Fling, reset,
crush and explicit knockdown behaviours remain separate.

The provided R0B70X ZIP is a WebSim client shell and public assets; it does not
contain the original gameplay physics source. This release implements the
observable pressure/contact behaviour in Robad's existing Spring Physics
system; it does not claim a literal copy of unavailable R0B70X engine code.

## Validation
- JavaScript syntax check for server and v1.9.110 client.
- Multipart body-pressure test covering head, torso, arms, legs and feet.
- Existing Fling, physical-wedge and native Spring Physics regression tests.
- Visual verification on an Android device remains pending.
