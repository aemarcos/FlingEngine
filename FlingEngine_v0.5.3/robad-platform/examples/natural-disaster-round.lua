-- Ejemplo de rondas estilo Natural Disaster.
-- Crea un lobby y un área de supervivencia. Ajusta las posiciones a tu mapa.
function onPlayerJoin(playerName)
    Workspace.CreateBlock("Lobby", 0, 1, 0, 18, 1, 18, "#6b9b58")
    Workspace.CreateBlock("Survival", 42, 1, 0, 20, 1, 20, "#8c9eb1")

    -- Sala de espera de 15 s, después 60 s de supervivencia, y repetir.
    localplayers_round("Lobby", "Survival", 15, 60, true)

    -- Opcional: una caída de 22 studs o más causa eliminación.
    localplayers_if_fall_height(22)
end

function onRoundEnd()
    print("La ronda terminó. Volviendo al lobby.")
end
