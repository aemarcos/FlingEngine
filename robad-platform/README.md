# Robad 2014 v1.9.111 — native Studio world sync and real platform collisions

# Robad 2014 v1.9.109 — whole-avatar body-pressure physics

This build moves the complete visible avatar assembly around a centre-of-mass pivot.
Head, torso, both arms and both legs translate and rotate together on pressure contacts.
The renderer's movement root remains at the feet so normal movement and collision
resolution keep their existing coordinate system.

Pressure response is driven by validated contacts from the existing R6 part hitboxes:
head/face, torso, arms, legs and feet. Head-front impacts still use the dedicated
face sensor; top-of-head and other body-part contacts use the multipart collision
manifold. A damped spring restores the assembly after pressure is released.

No ragdoll is created by this pressure response. Existing reset/Fling/ragdoll flows
remain separate. The R0B70X archive provided for this change contains the client shell
and public WebSim assets, not its original gameplay physics engine source, so the
physics here is a Robad implementation inspired by the requested visible behaviour,
not a literal copied R0B70X engine.

## Validation
- Node syntax checks for server and updated client.
- Whole-avatar pivot and body-pressure tests.
- Existing head-impact, collision, physical-wedge, Fling and Spring Physics tests.
- Visual verification on Android remains a device-side check.

---

