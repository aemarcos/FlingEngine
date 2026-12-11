# Robad 2014 v1.9.106 — video-style head-pressure physics

## What was visible in the supplied clip

The avatar approaches a wall/raised edge, its upper body is pushed off balance, and the connected R6 body tips onto the floor. The head, torso, arms and legs continue moving as linked rigid parts, settle against the floor, and recover to standing.

## Changes

- A validated front-head collision now contributes to a server-side pressure accumulator.
- Light contact keeps the existing damped head/torso spring response.
- Repeated pressure, or one sufficiently strong impact, activates a short articulated R6 knockdown.
- The knockdown inherits the server-reported movement velocity and the collision recoil.
- Torso rotation leads the fall; head and limbs receive smaller counter/lagging angular responses.
- The existing six-part ragdoll joints and block/floor collision solver remain responsible for the tumble and settling.
- The ragdoll recovers after approximately 2.15 seconds.
- The pressure impulse is deterministic from server-provided contact data, reducing client-to-client visual differences.

## Main files

- `server.js`: validates the head contact, accumulates pressure and broadcasts the knockdown decision plus contact velocity.
- `public/client-v1.9.106.js`: starts the connected R6 ragdoll and applies the deterministic impact response.
- `public/client.js`: synchronized runtime source.
- `public/index.html`: loads the v1.9.106 client.
- `public/sw.js`: uses a new cache key to prevent the old physics client from remaining cached.
- `scripts/test-video-head-pressure-ragdoll.js`: regression checks for the new event and ragdoll path.

## Verification

Run:

```bash
npm run check
```

The check suite also runs the video head-pressure regression test.
