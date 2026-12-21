#pragma once

#include "../app/src/main/cpp/network/Protocol.h"
#include "../app/src/main/cpp/math/Vec3.h"

#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <functional>
#include <limits>
#include <mutex>
#include <iomanip>
#include <random>
#include <sstream>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>

namespace fling::server {

// Server-authoritative arcade mystery round manager. Roles, voting, eliminations,
// countdowns and bot movement are decided here; the Android client only renders
// the world and submits vote/action intents.
class MurderMystery {
public:
    using Clock = std::chrono::steady_clock;
    using SendFn = std::function<void(int, const proto::Message&)>;

    explicit MurderMystery(SendFn sender)
        : send_(std::move(sender)),
          rng_(static_cast<std::uint32_t>(
              Clock::now().time_since_epoch().count() ^ 0x5A17C3u)) {}

    static std::string baseGameId(const std::string& id) {
        const size_t separator = id.find('@');
        return separator == std::string::npos ? id : id.substr(0, separator);
    }

    static bool isMurderGame(const std::string& id) {
        const std::string base = baseGameId(id);
        return base == "murder-mystery" || base == "murder-mystery-bots";
    }

    void join(int fd, const std::string& name, const std::string& gameId) {
        if (fd < 0 || name.empty() || !isMurderGame(gameId)) return;
        std::lock_guard<std::mutex> lock(mutex_);
        Room& room = rooms_[gameId];
        const auto now = Clock::now();
        if (room.id.empty()) {
            room.id = gameId;
            room.phase = Phase::Lobby;
            room.phaseStarted = now;
            room.lastStateSent = Clock::time_point{};
            room.event = "Bienvenido al lobby de Robad Murder Mystery";
        }

        auto it = std::find_if(room.players.begin(), room.players.end(),
            [fd](const Participant& p) { return !p.bot && p.fd == fd; });
        if (it == room.players.end()) {
            Participant player;
            player.fd = fd;
            player.name = name;
            player.bot = false;
            player.alive = room.phase != Phase::Playing;
            player.role = player.alive ? "Inocente" : "Espectador";
            player.position = lobbySpawn();
            player.lastAction = now - std::chrono::seconds(5);
            room.players.push_back(std::move(player));
        } else {
            it->name = name;
        }

        if (baseGameId(gameId) == "murder-mystery-bots") ensureBots(room);
        const Participant* joined = findHuman(room, fd);
        if (joined) sendTeleport(*joined, lobbySpawn());
        room.event = room.phase == Phase::Playing
            ? "Te uniste como espectador; espera la siguiente ronda"
            : "Jugador conectado al lobby";
        sendStates(room);
    }

    void leave(int fd, const std::string& gameId) {
        if (!isMurderGame(gameId)) return;
        std::lock_guard<std::mutex> lock(mutex_);
        auto roomIt = rooms_.find(gameId);
        if (roomIt == rooms_.end()) return;
        Room& room = roomIt->second;
        room.players.erase(std::remove_if(room.players.begin(), room.players.end(),
            [fd](const Participant& p) { return !p.bot && p.fd == fd; }), room.players.end());
        if (humanCount(room) == 0) {
            rooms_.erase(roomIt);
            return;
        }
        evaluateRound(room, Clock::now());
        sendStates(room);
    }

    bool updatePosition(int fd, const std::string& gameId, const std::string& payload) {
        if (!isMurderGame(gameId)) return true;
        float x = 0.f, y = 0.f, z = 0.f, yaw = 0.f;
        char c1 = 0, c2 = 0, c3 = 0;
        std::istringstream input(payload);
        if (!(input >> x >> c1 >> y >> c2 >> z)) return false;
        if (c1 != ',' || c2 != ',') return false;
        if (input >> c3) {
            if (c3 != ',' || !(input >> yaw)) yaw = 0.f;
        }
        if (!std::isfinite(x) || !std::isfinite(y) || !std::isfinite(z) ||
            !std::isfinite(yaw) || std::fabs(x) > 10000.f ||
            std::fabs(y) > 1000.f || std::fabs(z) > 10000.f) return false;

        std::lock_guard<std::mutex> lock(mutex_);
        auto roomIt = rooms_.find(gameId);
        if (roomIt == rooms_.end()) return false;
        Participant* player = findHuman(roomIt->second, fd);
        if (!player || !player->alive) return false;
        player->position = {x, y, z};
        player->yaw = yaw;
        return true;
    }

    void vote(int fd, const std::string& gameId, const std::string& mapId) {
        if (!isMurderGame(gameId) || !validMap(mapId)) return;
        std::lock_guard<std::mutex> lock(mutex_);
        auto roomIt = rooms_.find(gameId);
        if (roomIt == rooms_.end()) return;
        Room& room = roomIt->second;
        if (room.phase != Phase::Vote) return;
        Participant* player = findHuman(room, fd);
        if (!player || !player->alive) return;
        player->vote = mapId;
        room.event = "Tu voto para el mapa fue registrado";
        sendStates(room);
    }

    void action(int fd, const std::string& gameId, const std::string& payload) {
        if (!isMurderGame(gameId)) return;
        std::lock_guard<std::mutex> lock(mutex_);
        auto roomIt = rooms_.find(gameId);
        if (roomIt == rooms_.end()) return;
        Room& room = roomIt->second;
        if (room.phase != Phase::Playing) return;
        Participant* actor = findHuman(room, fd);
        if (!actor || !actor->alive ||
            (actor->role != "Asesino" && actor->role != "Sheriff")) return;

        const auto now = Clock::now();
        if (now - actor->lastAction < std::chrono::milliseconds(1200)) return;
        actor->lastAction = now;

        const bool sheriff = actor->role == "Sheriff";
        float actionYaw = actor->yaw;
        float actionPitch = 0.f;
        std::istringstream aimInput(payload);
        float requestedAim = 0.f;
        char separator = 0;
        float requestedPitch = 0.f;
        if (aimInput >> requestedAim && std::isfinite(requestedAim)) {
            actionYaw = std::remainder(requestedAim, 6.28318530718f);
            if (aimInput >> separator >> requestedPitch && separator == ',' &&
                    std::isfinite(requestedPitch)) {
                actionPitch = std::max(-0.85f, std::min(0.85f, requestedPitch));
            }
        }
        Participant* target = nullptr;
        if (sheriff) {
            // Server-authoritative finger-aimed hitscan. Only the server selects
            // the murderer and validates range, alignment and elevation.
            const float horizontalScale = std::cos(actionPitch);
            const float directionX = horizontalScale * std::sin(actionYaw);
            const float directionY = std::sin(actionPitch);
            const float directionZ = horizontalScale * std::cos(actionYaw);
            float nearestAlong = 22.f;
            for (auto& candidate : room.players) {
                if (&candidate == actor || !candidate.alive || candidate.role != "Asesino") continue;
                const float dx = candidate.position.x - actor->position.x;
                const float dy = candidate.position.y - actor->position.y;
                const float dz = candidate.position.z - actor->position.z;
                const float along = dx * directionX + dy * directionY + dz * directionZ;
                const float perpendicularX = dx - directionX * along;
                const float perpendicularY = dy - directionY * along;
                const float perpendicularZ = dz - directionZ * along;
                const float side = std::sqrt(perpendicularX * perpendicularX +
                                             perpendicularY * perpendicularY +
                                             perpendicularZ * perpendicularZ);
                if (along <= 0.f || along > nearestAlong || side > 1.65f) continue;
                nearestAlong = along;
                target = &candidate;
            }
        } else {
            float bestDistanceSquared = 3.6f * 3.6f;
            for (auto& candidate : room.players) {
                if (&candidate == actor || !candidate.alive || candidate.role == "Asesino") continue;
                const float dx = candidate.position.x - actor->position.x;
                const float dy = candidate.position.y - actor->position.y;
                const float dz = candidate.position.z - actor->position.z;
                const float d2 = dx * dx + dy * dy + dz * dz;
                if (d2 < bestDistanceSquared) {
                    bestDistanceSquared = d2;
                    target = &candidate;
                }
            }
        }

        if (!target) {
            room.event = sheriff
                ? "No hay un objetivo válido al alcance"
                : "Acércate a otro jugador para usar tu habilidad";
            sendStates(room);
            return;
        }

        eliminate(room, *target);
        room.event = sheriff
            ? "¡El Sheriff encontró al asesino! Ganaron los inocentes"
            : "Un jugador fue eliminado de la ronda";
        evaluateRound(room, now);
        sendStates(room);
    }

    void tick() {
        std::lock_guard<std::mutex> lock(mutex_);
        const auto now = Clock::now();
        std::vector<std::string> emptyRooms;

        for (auto& item : rooms_) {
            Room& room = item.second;
            if (humanCount(room) == 0) {
                emptyRooms.push_back(item.first);
                continue;
            }

            switch (room.phase) {
                case Phase::Lobby: {
                    if (room.players.size() >= 3 &&
                        now - room.phaseStarted >= std::chrono::seconds(8)) {
                        startVote(room, now);
                    } else if (room.players.size() < 3) {
                        room.event = "Esperando al menos 3 participantes";
                    }
                    break;
                }
                case Phase::Vote: {
                    if (now - room.phaseStarted >= std::chrono::seconds(15)) {
                        startRound(room, now);
                    }
                    break;
                }
                case Phase::Playing: {
                    moveBots(room, 0.25f);
                    botActions(room, now);
                    returnEliminatedPlayersToLobby(room, now);
                    evaluateRound(room, now);
                    if (room.phase == Phase::Playing &&
                        now - room.phaseStarted >= std::chrono::seconds(150)) {
                        finishRound(room, "Se acabó el tiempo: ganaron los inocentes", now);
                    }
                    break;
                }
                case Phase::Intermission: {
                    if (now - room.phaseStarted >= std::chrono::seconds(9)) {
                        room.phase = Phase::Lobby;
                        room.mapId = "lobby";
                        room.phaseStarted = now;
                        room.event = "Nueva ronda próximamente";
                        for (auto& player : room.players) {
                            player.alive = true;
                            player.role = "Inocente";
                            player.vote.clear();
                            player.position = lobbySpawn();
                            if (!player.bot) sendTeleport(player, lobbySpawn());
                        }
                    }
                    break;
                }
            }

            if (baseGameId(room.id) == "murder-mystery-bots") broadcastBotPositions(room);

            if (now - room.lastStateSent >= std::chrono::seconds(1)) {
                sendStates(room);
                room.lastStateSent = now;
            }
        }

        for (const auto& id : emptyRooms) rooms_.erase(id);
    }

    static std::string buildWorld(const std::string& selectedMap = {}) {
        std::ostringstream out;
        out << std::setprecision(8);
        auto box = [&](float x, float y, float z, float hx, float hy, float hz,
                       float r, float g, float b, bool solid = true) {
            if (hx <= 0.f || hy <= 0.f || hz <= 0.f) return;
            out << "BLOCK|" << x << '|' << y << '|' << z << '|'
                << hx << '|' << hy << '|' << hz << '|'
                << r << '|' << g << '|' << b << '|' << (solid ? 1 : 0) << '\n';
        };


        auto sphere = [&](float x, float y, float z, float rx, float ry, float rz,
                          float r, float g, float b) {
            if (rx <= 0.f || ry <= 0.f || rz <= 0.f) return;
            out << "SPHERE|" << x << '|' << y << '|' << z << '|'
                << rx << '|' << ry << '|' << rz << '|'
                << r << '|' << g << '|' << b << "|0\n";
        };
        auto cylinder = [&](float x, float y, float z, float rx, float hy, float rz,
                            float r, float g, float b) {
            if (rx <= 0.f || hy <= 0.f || rz <= 0.f) return;
            out << "CYLINDER|" << x << '|' << y << '|' << z << '|'
                << rx << '|' << hy << '|' << rz << '|'
                << r << '|' << g << '|' << b << "|0\n";
        };

        out << "SPAWN|0|1|0\n";

        // ROBAD LOUNGE: a proper arrival plaza, fountain, seating, lamps and trees.
        box(0, -0.45f, 0, 34, 0.45f, 34, .22f, .30f, .38f);
        box(0, .04f, 0, 19, .04f, 19, .50f, .58f, .64f, false);
        for (int i = -3; i <= 3; ++i) {
            box(i * 4.f, .10f, -24, 1.75f, .08f, .55f, .66f, .72f, .78f, false);
            box(i * 4.f, .10f, 24, 1.75f, .08f, .55f, .66f, .72f, .78f, false);
        }
        box(0, .15f, 0, 5.6f, .15f, 5.6f, .16f, .25f, .34f);
        box(0, .34f, 0, 4.4f, .12f, 4.4f, .20f, .48f, .66f);
        box(0, .62f, 0, 3.0f, .16f, 3.0f, .32f, .70f, .80f, false);
        box(0, .95f, 0, 1.15f, .20f, 1.15f, .72f, .88f, .96f, false);
        cylinder(0, .78f, 0, .35f, .78f, .35f, .24f, .49f, .61f);
        sphere(0, 1.45f, 0, .82f, .27f, .82f, .46f, .80f, .93f);
        sphere(0, 1.86f, 0, .28f, .30f, .28f, .80f, .91f, .98f);
        for (int i = 0; i < 8; ++i) {
            const float a = static_cast<float>(i) * 0.785398163f;
            const float x = std::cos(a) * 13.f;
            const float z = std::sin(a) * 13.f;
            box(x, 1.4f, z, .22f, 1.4f, .22f, .28f, .34f, .42f, false);
            box(x, 3.05f, z, .38f, .12f, .38f, .95f, .73f, .36f, false);
            box(x, 3.55f, z, .10f, .48f, .10f, .92f, .82f, .56f, false);
        }
        for (int i = 0; i < 6; ++i) {
            const float x = -23.f + i * 9.2f;
            box(x, .8f, -28.f, .34f, .8f, .34f, .35f, .23f, .13f, false);
            box(x, 2.45f, -28.f, 1.25f, 1.45f, 1.25f, .10f, .43f, .27f, false);
            box(x, .8f, 28.f, .34f, .8f, .34f, .35f, .23f, .13f, false);
            box(x, 2.45f, 28.f, 1.25f, 1.45f, 1.25f, .10f, .43f, .27f, false);
            cylinder(x, 1.0f, -28.f, .25f, .92f, .25f, .33f, .22f, .13f);
            sphere(x, 2.6f, -28.f, 1.3f, 1.45f, 1.3f, .12f, .48f, .28f);
            cylinder(x, 1.0f, 28.f, .25f, .92f, .25f, .33f, .22f, .13f);
            sphere(x, 2.6f, 28.f, 1.3f, 1.45f, 1.3f, .12f, .48f, .28f);
        }
        // Two lounge pavilions and benches.
        for (int side : {-1, 1}) {
            const float x = static_cast<float>(side) * 23.f;
            box(x, 1.7f, 0, 5.2f, .18f, 7.f, .65f, .69f, .72f, false);
            for (int z = -5; z <= 5; z += 5) {
                box(x - 4.7f, 2.7f, static_cast<float>(z), .25f, 2.7f, .25f, .30f, .38f, .48f, false);
                box(x + 4.7f, 2.7f, static_cast<float>(z), .25f, 2.7f, .25f, .30f, .38f, .48f, false);
                cylinder(x - 4.7f, 2.7f, static_cast<float>(z), .28f, 2.7f, .28f, .38f, .43f, .49f);
                cylinder(x + 4.7f, 2.7f, static_cast<float>(z), .28f, 2.7f, .28f, .38f, .43f, .49f);
            }
            box(x, 5.55f, 0, 5.7f, .32f, 7.5f, .16f, .29f, .44f, false);
            for (int z = -4; z <= 4; z += 4) {
                box(x, .7f, static_cast<float>(z), 2.2f, .35f, .38f, .42f, .28f, .18f, false);
            }
        }
        // Three unmistakable voting kiosks in the separate Robad lounge.
        const float voteColors[3][3] = {
            {.78f, .48f, .22f}, {.40f, .62f, .82f}, {.68f, .30f, .76f}
        };
        for (int i = 0; i < 3; ++i) {
            const float x = (static_cast<float>(i) - 1.f) * 10.f;
            box(x, .22f, -18.f, 2.6f, .22f, 1.8f,
                voteColors[i][0], voteColors[i][1], voteColors[i][2]);
            box(x, 1.25f, -18.f, 1.65f, .80f, 1.05f,
                voteColors[i][0], voteColors[i][1], voteColors[i][2], false);
            box(x, 2.25f, -18.f, 2.0f, .16f, 1.35f,
                std::min(1.f, voteColors[i][0] + .18f),
                std::min(1.f, voteColors[i][1] + .18f),
                std::min(1.f, voteColors[i][2] + .18f), false);
        }

        if (selectedMap == "grand-hotel") {
        // GRAND HOTEL: stone forecourt, multi-level hotel, windows, awning and lobby.
        const float hx = 120.f;
        box(hx, -.45f, 0, 32, .45f, 32, .42f, .45f, .49f);
        box(hx, .02f, 0, 24, .03f, 24, .62f, .61f, .55f, false);
        box(hx, 4.2f, -2.f, 13.f, 4.2f, 7.f, .76f, .70f, .56f);
        box(hx, 8.9f, -2.f, 13.8f, .45f, 7.7f, .24f, .17f, .14f, false);
        // Rear wing and side wings create a courtyard silhouette.
        box(hx, 3.0f, 11.f, 10.f, 3.f, 5.f, .68f, .62f, .52f);
        box(hx - 17.f, 2.4f, 0.f, 4.f, 2.4f, 9.f, .69f, .64f, .55f);
        box(hx + 17.f, 2.4f, 0.f, 4.f, 2.4f, 9.f, .69f, .64f, .55f);
        // Front façade: repeated tall window bays with mullions.
        for (int level = 0; level < 3; ++level) {
            for (int bay = -5; bay <= 5; ++bay) {
                const float x = hx + bay * 2.25f;
                const float y = 2.4f + level * 2.8f;
                box(x, y, -9.12f, .68f, .82f, .10f, .13f, .34f, .47f, false);
                box(x - .72f, y, -9.24f, .06f, .95f, .08f, .86f, .78f, .56f, false);
                box(x + .72f, y, -9.24f, .06f, .95f, .08f, .86f, .78f, .56f, false);
            }
        }
        // Grand entrance canopy, columns, steps and glass doors.
        box(hx, 2.7f, -13.4f, 7.f, .26f, 3.0f, .23f, .30f, .37f, false);
        for (int x = -5; x <= 5; x += 5) {
            box(hx + x, 1.6f, -13.1f, .32f, 1.6f, .32f, .90f, .82f, .63f);
        }
        box(hx, .22f, -16.5f, 7.f, .22f, 2.5f, .72f, .70f, .58f);
        box(hx, 1.45f, -9.0f, 2.2f, 1.45f, .18f, .18f, .48f, .60f, false);
        // Lobby desk, sofas, tables and chandeliers.
        box(hx, .95f, -3.f, 4.8f, .42f, .78f, .36f, .19f, .12f, false);
        for (int x : {-6, 6}) {
            box(hx + x, .52f, 1.f, 2.3f, .45f, .8f, .30f, .16f, .12f, false);
            box(hx + x, .28f, 1.f, 2.45f, .16f, .92f, .86f, .76f, .57f, false);
        }
        for (int x : {-7, 0, 7}) {
            box(hx + x, 7.4f, -2.f, .16f, .16f, .16f, .89f, .75f, .43f, false);
            box(hx + x, 6.6f, -2.f, .10f, .62f, .10f, .89f, .75f, .43f, false);
        }
        // Courtyard garden, hedges, lamps and a small fountain.
        box(hx, .20f, 21.f, 6.f, .20f, 5.f, .22f, .33f, .36f, false);
        box(hx, .62f, 21.f, 2.2f, .22f, 2.2f, .35f, .66f, .73f, false);
        cylinder(hx, .75f, 21.f, .72f, .54f, .72f, .25f, .67f, .76f);
        sphere(hx, 1.48f, 21.f, .42f, .42f, .42f, .72f, .91f, .94f);
        for (int side : {-1, 1}) {
            for (int i = 0; i < 5; ++i) {
                const float x = hx + side * (23.f + (i % 2) * 2.f);
                const float z = -20.f + i * 10.f;
                box(x, .65f, z, 1.0f, .65f, 1.0f, .10f, .37f, .24f, false);
                box(x, 1.9f, z, .15f, 1.2f, .15f, .38f, .26f, .15f, false);
                box(x, 3.3f, z, .28f, .12f, .28f, .95f, .77f, .42f, false);
            sphere(x, 3.38f, z, .34f, .34f, .34f, .98f, .84f, .57f);
            }
        }

        }

        if (selectedMap == "moonlit-mansion") {
        // MOONLIT MANSION: pale stone manor, upper balcony, garden paths and pool.
        const float mx = 260.f;
        box(mx, -.45f, 0, 32, .45f, 32, .25f, .31f, .29f);
        box(mx, .02f, 0, 23, .03f, 23, .48f, .52f, .45f, false);
        box(mx, 3.4f, -1.f, 12.f, 3.4f, 9.f, .79f, .79f, .72f);
        box(mx, 7.2f, -1.f, 12.4f, .36f, 9.4f, .18f, .20f, .24f, false);
        box(mx, 6.0f, -11.2f, 6.2f, .26f, 2.4f, .87f, .84f, .70f, false);
        box(mx - 14.f, 2.5f, -2.f, 3.5f, 2.5f, 8.f, .74f, .74f, .68f);
        box(mx + 14.f, 2.5f, -2.f, 3.5f, 2.5f, 8.f, .74f, .74f, .68f);
        for (int level = 0; level < 2; ++level) {
            for (int bay = -4; bay <= 4; ++bay) {
                const float x = mx + bay * 2.7f;
                const float y = 2.2f + level * 3.1f;
                box(x, y, -10.15f, .72f, .82f, .10f, .14f, .26f, .36f, false);
                box(x - .78f, y, -10.28f, .07f, .96f, .08f, .89f, .85f, .70f, false);
                box(x + .78f, y, -10.28f, .07f, .96f, .08f, .89f, .85f, .70f, false);
            }
        }
        // Main entrance and warm interior details.
        box(mx, 2.0f, -17.0f, 4.0f, .20f, 2.2f, .77f, .69f, .53f, false);
        for (int x : {-3, 3}) box(mx + x, 1.65f, -15.6f, .35f, 1.65f, .35f, .89f, .83f, .70f, false);
        box(mx, .22f, -20.5f, 6.5f, .22f, 3.0f, .70f, .69f, .62f);
        box(mx, .85f, -2.f, 3.2f, .45f, 1.1f, .40f, .25f, .19f, false);
        box(mx - 7.f, .52f, 3.f, 2.f, .45f, 1.f, .39f, .25f, .20f, false);
        box(mx + 7.f, .52f, 3.f, 2.f, .45f, 1.f, .39f, .25f, .20f, false);
        // Fountain and reflective-looking pool area.
        box(mx + 20.f, .08f, 17.f, 7.f, .08f, 4.f, .12f, .33f, .47f, false);
        box(mx + 20.f, .3f, 17.f, 5.5f, .18f, 2.8f, .22f, .57f, .68f, false);
        box(mx + 20.f, .65f, 17.f, 1.2f, .25f, 1.2f, .80f, .83f, .78f, false);
        for (int x : {-1, 1}) {
            for (int z : {-1, 1}) {
                const float px = mx + x * 25.f;
                const float pz = z * 23.f;
                box(px, .65f, pz, 1.6f, .65f, 1.6f, .09f, .32f, .18f, false);
                box(px, 2.0f, pz, .18f, 1.25f, .18f, .35f, .23f, .13f, false);
                box(px, 3.35f, pz, .34f, .12f, .34f, .96f, .84f, .60f, false);
                cylinder(px, 1.7f, pz, .20f, 1.1f, .20f, .32f, .25f, .16f);
                sphere(px, 3.5f, pz, .45f, .45f, .45f, .12f, .39f, .22f);
            }
        }

        }

        if (selectedMap == "neon-plaza") {
        // NEON PLAZA: colorful arcade storefronts, central tower and street furniture.
        const float nx = 400.f;
        box(nx, -.45f, 0, 32, .45f, 32, .20f, .24f, .32f);
        box(nx, .02f, 0, 23, .03f, 23, .28f, .34f, .43f, false);
        const float shopColors[3][3] = {
            {.16f, .30f, .68f}, {.59f, .18f, .46f}, {.13f, .48f, .48f}
        };
        for (int i = 0; i < 3; ++i) {
            const float x = nx + (i - 1) * 17.f;
            box(x, 3.4f, -17.f, 6.2f, 3.4f, 5.2f,
                shopColors[i][0], shopColors[i][1], shopColors[i][2]);
            box(x, 7.0f, -17.f, 6.5f, .25f, 5.5f, .13f, .15f, .24f, false);
            box(x, 1.1f, -22.3f, 2.6f, 1.0f, .16f, .08f, .82f, .91f, false);
            box(x, 3.7f, -11.65f, 4.8f, .12f, .12f, .90f, .36f, .78f, false);
            sphere(x, 3.9f, -11.4f, 1.15f, .45f, .35f, .94f, .39f, .78f);
        }
        // Neon gateway and central sculpture.
        for (int side : {-1, 1}) {
            box(nx + side * 12.f, 4.1f, 3.f, .35f, 4.1f, .35f,
                .10f, .86f, .91f, false);
        }
        box(nx, 8.3f, 3.f, 12.3f, .35f, .35f, .83f, .23f, .72f, false);
        box(nx, 2.3f, 2.f, 2.5f, 2.3f, 2.5f, .82f, .23f, .62f, false);
        sphere(nx, 5.2f, 2.f, 1.35f, 1.35f, 1.35f, .13f, .79f, .94f);
        sphere(nx, 7.0f, 2.f, .72f, .72f, .72f, .96f, .83f, .35f);
        box(nx, 5.2f, 2.f, 1.45f, 1.2f, 1.45f, .13f, .77f, .92f, false);
        box(nx, 7.0f, 2.f, .7f, .65f, .7f, .94f, .84f, .30f, false);
        for (int i = 0; i < 6; ++i) {
            const float x = nx - 25.f + i * 10.f;
            box(x, .6f, 14.f, 1.9f, .25f, .55f, .09f, .86f, .88f, false);
            box(x, .95f, 14.f, 1.9f, .08f, .25f, .91f, .29f, .74f, false);
        }
        for (int side : {-1, 1}) {
            for (int i = 0; i < 4; ++i) {
                const float z = -12.f + i * 8.f;
                box(nx + side * 27.f, .7f, z, .85f, .7f, .85f, .12f, .41f, .27f, false);
                box(nx + side * 27.f, 2.2f, z, .13f, 1.35f, .13f, .26f, .84f, .92f, false);
            }
        }

        }
        return out.str();
    }

private:
    enum class Phase { Lobby, Vote, Playing, Intermission };

    struct Participant {
        int fd = -1;
        std::string name;
        std::string role = "Inocente";
        std::string vote;
        bool bot = false;
        bool alive = true;
        bool returnedToLobby = false;
        Vec3 position{0.f, 1.f, 0.f};
        float yaw = 0.f;
        Clock::time_point lastAction{};
        Clock::time_point eliminatedAt{};
    };

    struct Room {
        std::string id;
        Phase phase = Phase::Lobby;
        Clock::time_point phaseStarted{};
        Clock::time_point lastStateSent{};
        std::vector<Participant> players;
        std::string mapId = "lobby";
        std::string event = "Esperando jugadores";
    };

    SendFn send_;
    std::mutex mutex_;
    std::unordered_map<std::string, Room> rooms_;
    std::mt19937 rng_;

    static Vec3 lobbySpawn() { return {0.f, 1.f, 0.f}; }

    static bool validMap(const std::string& id) {
        return id == "grand-hotel" || id == "moonlit-mansion" || id == "neon-plaza";
    }

    static const char* phaseName(Phase phase) {
        switch (phase) {
            case Phase::Lobby: return "LOBBY";
            case Phase::Vote: return "VOTE";
            case Phase::Playing: return "PLAYING";
            case Phase::Intermission: return "INTERMISSION";
        }
        return "LOBBY";
    }

    static const char* mapTitle(const std::string& id) {
        if (id == "grand-hotel") return "Grand Hotel";
        if (id == "moonlit-mansion") return "Moonlit Mansion";
        if (id == "neon-plaza") return "Neon Plaza";
        return "Lobby Robad";
    }

    static int secondsLeft(const Room& room, Clock::time_point now) {
        int duration = 8;
        switch (room.phase) {
            case Phase::Lobby: duration = 8; break;
            case Phase::Vote: duration = 15; break;
            case Phase::Playing: duration = 150; break;
            case Phase::Intermission: duration = 9; break;
        }
        const auto elapsed = std::chrono::duration_cast<std::chrono::seconds>(
            now - room.phaseStarted).count();
        return std::max(0, duration - static_cast<int>(elapsed));
    }

    static int humanCount(const Room& room) {
        return static_cast<int>(std::count_if(room.players.begin(), room.players.end(),
            [](const Participant& p) { return !p.bot; }));
    }

    static Participant* findHuman(Room& room, int fd) {
        auto it = std::find_if(room.players.begin(), room.players.end(),
            [fd](const Participant& p) { return !p.bot && p.fd == fd; });
        return it == room.players.end() ? nullptr : &*it;
    }

    void sendRaw(int fd, proto::MsgType type, const std::string& payload) {
        if (send_ && fd >= 0) send_(fd, proto::Message{type, payload});
    }

    void sendTeleport(const Participant& player, const Vec3& pos) {
        if (player.bot) return;
        std::ostringstream payload;
        payload << std::fixed << std::setprecision(3)
                << pos.x << ',' << pos.y << ',' << pos.z;
        sendRaw(player.fd, proto::MsgType::MurderTeleport, payload.str());
    }

    static std::array<int, 3> voteCounts(const Room& room) {
        std::array<int, 3> counts{{0, 0, 0}};
        for (const auto& player : room.players) {
            if (player.vote == "grand-hotel") ++counts[0];
            else if (player.vote == "moonlit-mansion") ++counts[1];
            else if (player.vote == "neon-plaza") ++counts[2];
        }
        return counts;
    }

    void sendStates(Room& room) {
        const auto counts = voteCounts(room);
        const std::string votes = std::to_string(counts[0]) + "," +
            std::to_string(counts[1]) + "," + std::to_string(counts[2]);
        const auto now = Clock::now();
        const int seconds = secondsLeft(room, now);
        int alive = static_cast<int>(std::count_if(room.players.begin(), room.players.end(),
            [](const Participant& p) { return p.alive; }));
        const int total = static_cast<int>(room.players.size());
        for (const auto& player : room.players) {
            if (player.bot) continue;
            const std::string payload = std::string(phaseName(room.phase)) + "|" +
                std::to_string(seconds) + "|" + room.mapId + "|" + player.role + "|" +
                std::to_string(alive) + "|" + std::to_string(total) + "|" +
                room.event + "|" + votes + "|" + (player.alive ? "1" : "0");
            sendRaw(player.fd, proto::MsgType::MurderState, payload);
        }
        room.lastStateSent = now;
    }

    void ensureBots(Room& room) {
        if (baseGameId(room.id) != "murder-mystery-bots") return;
        const int desired = 5;
        int current = static_cast<int>(std::count_if(room.players.begin(), room.players.end(),
            [](const Participant& p) { return p.bot; }));
        static const char* names[] = {
            "RobadBot_01", "RobadBot_02", "RobadBot_03", "RobadBot_04", "RobadBot_05"
        };
        for (int i = current; i < desired; ++i) {
            Participant bot;
            bot.name = names[i];
            bot.bot = true;
            bot.alive = room.phase != Phase::Playing;
            bot.role = bot.alive ? "Inocente" : "Espectador";
            bot.position = {static_cast<float>((i - 2) * 3), 1.f, 6.f};
            bot.lastAction = Clock::now() - std::chrono::seconds(5);
            room.players.push_back(std::move(bot));
        }
    }

    Vec3 mapSpawn(const Room& room, size_t index) const {
        float centerX = 120.f;
        if (room.mapId == "moonlit-mansion") centerX = 260.f;
        else if (room.mapId == "neon-plaza") centerX = 400.f;
        const float angle = static_cast<float>(index) * 6.28318530718f /
                            static_cast<float>(std::max<size_t>(room.players.size(), 3));
        return {centerX + std::cos(angle) * 26.f, 1.05f,
                std::sin(angle) * 17.f};
    }

    void startVote(Room& room, Clock::time_point now) {
        room.phase = Phase::Vote;
        room.mapId = "lobby";
        room.phaseStarted = now;
        room.event = "Vota por uno de los tres escenarios";
        for (auto& player : room.players) {
            player.alive = true;
            player.role = "Inocente";
            player.vote.clear();
            player.position = lobbySpawn();
            if (!player.bot) sendTeleport(player, lobbySpawn());
        }
        sendStates(room);
    }

    void startRound(Room& room, Clock::time_point now) {
        const auto counts = voteCounts(room);
        const int maxVotes = std::max({counts[0], counts[1], counts[2]});
        std::vector<std::string> winners;
        if (counts[0] == maxVotes) winners.push_back("grand-hotel");
        if (counts[1] == maxVotes) winners.push_back("moonlit-mansion");
        if (counts[2] == maxVotes) winners.push_back("neon-plaza");
        if (winners.empty()) winners.push_back("grand-hotel");
        std::uniform_int_distribution<size_t> pickMap(0, winners.size() - 1);
        room.mapId = winners[pickMap(rng_)];

        std::vector<size_t> eligible;
        for (size_t i = 0; i < room.players.size(); ++i) eligible.push_back(i);
        if (eligible.size() < 3) {
            room.phase = Phase::Lobby;
            room.phaseStarted = now;
            room.event = "Se necesitan al menos 3 participantes";
            sendStates(room);
            return;
        }
        std::uniform_int_distribution<size_t> pickRole(0, eligible.size() - 1);
        const size_t murderer = pickRole(rng_);
        size_t sheriff = pickRole(rng_);
        while (sheriff == murderer) sheriff = pickRole(rng_);

        for (size_t i = 0; i < room.players.size(); ++i) {
            Participant& player = room.players[i];
            player.alive = true;
            player.returnedToLobby = false;
            player.eliminatedAt = Clock::time_point{};
            player.vote.clear();
            player.role = i == murderer ? "Asesino" : (i == sheriff ? "Sheriff" : "Inocente");
            player.position = mapSpawn(room, i);
        }
        room.phase = Phase::Playing;
        room.phaseStarted = now;
        room.event = std::string("Mapa: ") + mapTitle(room.mapId) + " · Encuentra a los demás";
        const std::string selectedWorld = buildWorld(room.mapId);
        for (const auto& player : room.players) {
            if (!player.bot) sendRaw(player.fd, proto::MsgType::MurderMapWorld, selectedWorld);
        }
        for (const auto& player : room.players) {
            if (!player.bot) sendTeleport(player, player.position);
        }
        sendStates(room);
        broadcastBotPositions(room);
    }

    void eliminate(Room& room, Participant& target) {
        if (!target.alive) return;
        target.alive = false;
        target.returnedToLobby = false;
        target.eliminatedAt = Clock::now();
        const std::string payload = target.name + "|" +
            std::to_string(target.position.x) + "," +
            std::to_string(target.position.y) + "," +
            std::to_string(target.position.z);
        for (const auto& player : room.players) {
            if (!player.bot) {
                sendRaw(player.fd, proto::MsgType::MurderRagdoll, payload);
            }
        }
    }

    void returnEliminatedPlayersToLobby(Room& room, Clock::time_point now) {
        constexpr auto RAGDOLL_DISPLAY_TIME = std::chrono::milliseconds(1650);
        for (auto& player : room.players) {
            if (player.alive || player.returnedToLobby ||
                    player.eliminatedAt == Clock::time_point{} ||
                    now - player.eliminatedAt < RAGDOLL_DISPLAY_TIME) continue;
            player.position = lobbySpawn();
            player.returnedToLobby = true;
            if (!player.bot) sendTeleport(player, lobbySpawn());
        }
    }

    void finishRound(Room& room, const std::string& result, Clock::time_point now) {
        if (room.phase != Phase::Playing) return;
        room.phase = Phase::Intermission;
        room.phaseStarted = now;
        room.event = result;
        for (auto& player : room.players) {
            player.position = lobbySpawn();
            if (!player.bot) sendTeleport(player, lobbySpawn());
        }
        broadcastBotPositions(room);
        sendStates(room);
    }

    void evaluateRound(Room& room, Clock::time_point now) {
        if (room.phase != Phase::Playing) return;
        bool murdererAlive = false;
        bool othersAlive = false;
        for (const auto& player : room.players) {
            if (!player.alive) continue;
            if (player.role == "Asesino") murdererAlive = true;
            else othersAlive = true;
        }
        if (!murdererAlive) {
            finishRound(room, "El asesino fue detenido: ganaron los inocentes", now);
        } else if (!othersAlive) {
            finishRound(room, "El asesino atrapó a todos: ganó el asesino", now);
        }
    }

    bool canSeeParticipant(const Participant& watcher, const Participant& candidate,
                            float maxRange = 28.f) const {
        const float dx = candidate.position.x - watcher.position.x;
        const float dz = candidate.position.z - watcher.position.z;
        const float distance = std::sqrt(dx * dx + dz * dz);
        if (distance < 0.1f || distance > maxRange) return false;
        const float forwardX = std::sin(watcher.yaw);
        const float forwardZ = std::cos(watcher.yaw);
        return (dx * forwardX + dz * forwardZ) / distance >= 0.22f;
    }

    void moveBots(Room& room, float dt) {
        if (room.phase != Phase::Playing) return;
        for (auto& bot : room.players) {
            if (!bot.bot || !bot.alive) continue;
            Participant* target = nullptr;
            float best = std::numeric_limits<float>::max();

            // The assassin recognizes the sheriff's equipped blaster and
            // prioritizes that visible threat before pursuing nearby innocents.
            if (bot.role == "Asesino") {
                for (auto& candidate : room.players) {
                    if (&candidate == &bot || !candidate.alive ||
                            candidate.role != "Sheriff" ||
                            !canSeeParticipant(bot, candidate)) continue;
                    const float dx = candidate.position.x - bot.position.x;
                    const float dz = candidate.position.z - bot.position.z;
                    const float d2 = dx * dx + dz * dz;
                    if (d2 < best) { best = d2; target = &candidate; }
                }
            }
            if (!target) {
                for (auto& candidate : room.players) {
                    if (&candidate == &bot || !candidate.alive) continue;
                    if (bot.role == "Asesino" && candidate.role == "Asesino") continue;
                    if (bot.role == "Sheriff" && candidate.role != "Asesino") continue;
                    if (bot.role == "Inocente" && candidate.bot) continue;
                    const float dx = candidate.position.x - bot.position.x;
                    const float dz = candidate.position.z - bot.position.z;
                    const float d2 = dx * dx + dz * dz;
                    if (d2 < best) { best = d2; target = &candidate; }
                }
            }
            if (!target && bot.role != "Sheriff") {
                for (auto& candidate : room.players) {
                    if (&candidate == &bot || !candidate.alive) continue;
                    if (bot.role == "Asesino" && candidate.role == "Asesino") continue;
                    const float dx = candidate.position.x - bot.position.x;
                    const float dz = candidate.position.z - bot.position.z;
                    const float d2 = dx * dx + dz * dz;
                    if (d2 < best) { best = d2; target = &candidate; }
                }
            }
            if (!target) continue;
            const float dx = target->position.x - bot.position.x;
            const float dz = target->position.z - bot.position.z;
            const float distance = std::sqrt(dx * dx + dz * dz);
            if (distance > 1.35f && distance > 0.0001f) {
                const float step = std::min(2.35f * dt, distance - 1.35f);
                bot.position.x += (dx / distance) * step;
                bot.position.z += (dz / distance) * step;
                bot.yaw = std::atan2(dx, dz);
            }
            float centerX = 120.f;
            if (room.mapId == "moonlit-mansion") centerX = 260.f;
            else if (room.mapId == "neon-plaza") centerX = 400.f;
            bot.position.x = std::max(centerX - 28.f, std::min(centerX + 28.f, bot.position.x));
            bot.position.z = std::max(-28.f, std::min(28.f, bot.position.z));
        }
    }

    void botActions(Room& room, Clock::time_point now) {
        if (room.phase != Phase::Playing) return;
        for (auto& bot : room.players) {
            if (!bot.bot || !bot.alive ||
                (bot.role != "Asesino" && bot.role != "Sheriff") ||
                now - bot.lastAction < std::chrono::seconds(3)) continue;

            const bool sheriff = bot.role == "Sheriff";
            Participant* target = nullptr;
            const float range = sheriff ? 22.f : 2.25f;
            float best = range * range;
            float bestScore = std::numeric_limits<float>::max();
            for (auto& candidate : room.players) {
                if (&candidate == &bot || !candidate.alive) continue;
                if (sheriff ? candidate.role != "Asesino" : candidate.role == "Asesino") continue;
                const float dx = candidate.position.x - bot.position.x;
                const float dy = candidate.position.y - bot.position.y;
                const float dz = candidate.position.z - bot.position.z;
                const float d2 = dx * dx + dy * dy + dz * dz;
                if (d2 > best) continue;
                const float priority = (!sheriff && candidate.role == "Sheriff") ? -100.f : 0.f;
                const float score = d2 + priority;
                if (score < bestScore) {
                    bestScore = score;
                    target = &candidate;
                }
            }
            if (target) {
                eliminate(room, *target);
                bot.lastAction = now;
                room.event = sheriff
                    ? "El Sheriff controlado por Robad detuvo al asesino"
                    : "Un bot asesino eliminó a un jugador";
                evaluateRound(room, now);
                if (room.phase != Phase::Playing) return;
            }
        }
    }

    void broadcastBotPositions(const Room& room) {
        for (const auto& bot : room.players) {
            if (!bot.bot) continue;
            std::ostringstream payload;
            payload << bot.name << ',' << std::fixed << std::setprecision(3)
                    << bot.position.x << ',' << bot.position.y << ','
                    << bot.position.z << ',' << bot.yaw << ','
                    << (bot.alive ? bot.role : "Espectador");
            for (const auto& player : room.players) {
                if (!player.bot) sendRaw(player.fd, proto::MsgType::PositionBroadcast, payload.str());
            }
        }
    }
};

} // namespace fling::server
