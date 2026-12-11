#pragma once
#include <string>
#include <vector>

namespace fling::server {

struct GameEntry {
    std::string id;
    std::string title;
    std::string description;
    int playersOnline = 0;
};

// Edit this list (or load it from a JSON/text file) to add the games that
// show up in the app's "juegos publicados" screen.
inline std::vector<GameEntry> publishedGames() {
    return {
        {"fling_arena", "Fling Arena", "Mapa de pruebas con bloques de colision loca", 0},
        {"obby_classic", "Obby Clasico", "Recorrido de obstaculos", 0},
    };
}

// Encodes the list as "id,title,description,players;id,title,description,players;..."
inline std::string encodeGameList(const std::vector<GameEntry>& games) {
    std::string out;
    for (size_t i = 0; i < games.size(); ++i) {
        const auto& g = games[i];
        out += g.id + "," + g.title + "," + g.description + "," + std::to_string(g.playersOnline);
        if (i + 1 < games.size()) out += ";";
    }
    return out;
}

} // namespace fling::server
