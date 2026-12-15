# RobadMine Server Directory

Optional public listing service. It lists player-hosted sessions but does not host or relay game traffic.

## Deploy to Render
1. Push the repository branch to GitHub.
2. In Render, create a Blueprint and select this repository and branch.
3. Render reads root render.yaml and builds server-directory/Dockerfile.
4. Copy the HTTPS service URL into RobadMine > Ajustes > URL del directorio.

Health: GET /health
List: GET /api/servers
Register: POST /api/register
Heartbeat: POST /api/heartbeat
Remove: POST /api/remove

Host registration returns a private token. The token is required for heartbeat and removal and is not included in the public server list. Listings expire after 100 seconds without heartbeat.

Important: game traffic connects directly to the host's IP and TCP port 25575. On mobile networks behind CGNAT, direct inbound connections usually cannot work without a relay or NAT traversal service. This directory is not a relay.
