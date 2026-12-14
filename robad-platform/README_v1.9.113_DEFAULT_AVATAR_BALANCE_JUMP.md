# Robad 2014 v1.9.113 — default 3D avatar, balance and jump fixes

## Required model asset
Copy the supplied model file to:

`robad-platform/public/assets/robad-default-avatar.glb`

The client loads this built-in body for every player. The classic R6 collision proxies remain active for movement and Fling; they are hidden visually when the GLB finishes loading. If the model file is absent or fails to load, Robad keeps the classic avatar as a safe fallback.

The supplied GLB has a humanoid skeleton and one animation clip named `Armature|Casual_Walk|baselayer`. Robad's existing clip-name resolver recognizes the `walk` substring and routes it to the walk state. States without matching imported clips retain the existing classic pose generator.

## Physics changes
- Added a damped balance pivot below the main body pivot. Movement and acceleration create a small counter-lean, while the restoring spring keeps the avatar upright.
- Added a narrow-footprint support check using the feet, so standing on a narrow ledge does not depend only on broad R6 foot-box overlap.
- Added a 180 ms jump buffer and 145 ms coyote window. This repairs missed grounded transitions without allowing mid-air double jumps.
- Kept the underside ceiling sweep. A ceiling hit stops upward motion, while landing detection revalidates support under the feet.
- Sustained head/upper-body pressure that bends the complete avatar beyond the tilt threshold starts the existing rigid Fling solver.

## Preserved
Existing collision proxies, avatar customization, creator avatars, animation packs, network movement, head-pressure spring, Fling solver and the classic R6 fallback remain in place.

## Verification
Run `npm run test:avatar-motion`, `npm run test:head-pressure-whole-body`, `npm run test:body-pressure-whole-avatar`, and `npm run check`.
Visual verification on a physical Android device is still required.
