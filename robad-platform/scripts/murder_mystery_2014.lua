-- ==========================================
-- AEmarcos 2014 - Murder Mystery
-- El servidor equipa el blaster arcade del sheriff
-- y el baston de espuma del asesino al asignar roles.
-- Requiere 3 jugadores.
-- ==========================================

local ROUND_SECONDS = 180

function onPlayerJoin(playerName)
    game.MurderMystery.EnableRoleItems(true)
    game.MurderMystery.Join(playerName, ROUND_SECONDS)
end

function onRoundEnd(winner)
    if winner == "assassin" then
        game.Broadcast("¡El asesino ganó la ronda!")
    else
        game.Broadcast("¡El sheriff y los inocentes ganaron!")
    end
end
