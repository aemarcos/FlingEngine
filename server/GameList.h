#pragma once
#include <algorithm>
#include <fstream>
#include <utility>
#include <sstream>
#include <string>
#include <unordered_set>
#include <vector>

namespace fling::server {

struct GameEntry {
    std::string id;
    std::string title;
    std::string description;
    int playersOnline = 0;
};

inline std::vector<GameEntry> publishedGames() {
    std::vector<GameEntry> games;
    std::unordered_set<std::string> seen;
    std::ifstream input("published-games.txt");
    std::string line;
    while (std::getline(input, line)) {
        if (line.empty()) continue;
        std::istringstream row(line);
        GameEntry game;
        std::string players;
        if (!std::getline(row, game.id, '\t') ||
            !std::getline(row, game.title, '\t') ||
            !std::getline(row, game.description, '\t') ||
            !std::getline(row, players, '\t')) continue;
        if (game.id.empty() || game.id.size() > 100 ||
            game.id.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._-") != std::string::npos ||
            seen.count(game.id)) continue;
        try { game.playersOnline = std::max(0, std::stoi(players)); }
        catch (...) { game.playersOnline = 0; }
        seen.insert(game.id);
        games.push_back(std::move(game));
    }
    // The three official experiences must always remain available, even when
    // an older Robad web process wrote a partial/stale published-games.txt.
    const std::vector<GameEntry> builtins = {
        {"classic-baseplate", "Robad Baseplate", "El mundo clásico para explorar y construir.", 0},
        {"classic-obby", "Obby clásico", "Una ruta de plataformas cuadradas y saltos.", 0},
        {"classic-stairs", "Escaleras 2008", "Una escalera de bloques con movimiento clásico.", 0},\n        {"murder-mystery", "Robad Murder Mystery", "Encuentra al asesino, vota mapas y juega con Sheriff e inocentes.", 0},\n        {"murder-mystery-bots", "Murder Mystery: Prueba con bots", "Entrena en mapas completos contra bots controlados por el servidor.", 0}
    };
    for (const auto& builtin : builtins) {
        if (seen.insert(builtin.id).second) games.push_back(builtin);
    }
    return games;
}

// Encodes the list as "id,title,description,players;..." for MainActivity.
inline std::string encodeGameList(const std::vector<GameEntry>& games) {
    std::string out;
    for (size_t i = 0; i < games.size(); ++i) {
        const auto& game = games[i];
        out += game.id + "," + game.title + "," + game.description + "," + std::to_string(game.playersOnline);
        if (i + 1 < games.size()) out += ";";
    }
    return out;
}

} // namespace fling::server
