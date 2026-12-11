# Robad 2014 v1.9.99 — Avatar Motion Retargeting

This release makes creator-uploaded rigged avatars follow the same R6 movement system as the built-in Robad character.

## Included

- Retargets the real R6 pivot rotations onto humanoid GLB bones after the shared Old Spring Physics solver runs.
- Reuses the same walk/run step impulses, jump/fall, climb, sit, land, wave, cheer, dance, and custom emote poses.
- Recognizes common Mixamo, VRM/J_Bip, and R6-style bone names.
- Automatically turns T-pose arms into the relaxed arms-down R6 rest pose before applying the movement.
- Creator animation clips keep priority for states they provide. States without a matching clip fall back to Robad's own R6 movement.
- Keeps the v1.9.98 GLB size fitting and classic R6 collision/physics.

## Install on Termux

Stop the current server with `Ctrl + C`, then extract over the existing project. Do not delete `data/` or `node_modules/`.

```bash
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
unzip -o ~/storage/downloads/Robad_2014_Avatar_Motion_v1.9.99.zip -d .
npm run check
npm run test:creator-features
npm run test:robad-loading
bash start-termux.sh
```

The default server port remains 8080.

## Supported skeleton naming

Use humanoid bone names such as `mixamorig:LeftArm`, `mixamorig:RightArm`, `mixamorig:LeftUpLeg`, `mixamorig:RightUpLeg`, `J_Bip_L_UpperArm`, `J_Bip_R_UpperArm`, `Left Arm`, and `Right Leg`. Fully custom bone names need to be renamed to a supported humanoid convention or accompanied by compatible animation clips.
