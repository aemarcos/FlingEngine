# AEmarcos 2014 v1.9.55

Shorts build synchronization fix. The HTML loads a new immutable client filename (`/client-v1.9.55.js?v=1.9.55`) and the service-worker cache is bumped to v63. The upload-check endpoint now returns the server version, bundle filename, and boot ID so stale processes can be identified. Existing `data/` contents are preserved.

Run `npm run check`, `npm run test:shorts-build-sync`, `npm run test:shorts`, then `bash start-termux.sh`.
