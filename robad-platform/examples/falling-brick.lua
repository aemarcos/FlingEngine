-- Ejemplo AEmarcos Studio: bloque con físicas reales del servidor Termux.
-- El bloque debe estar creado previamente en Workspace o puede crearse aquí.
function onPlayerJoin(playerName)
    Workspace.CreateBlock("Boulder", 0, 16, 0, 4, 4, 4, "#b68a55")
    localbrick("Boulder") -- Lo desancla: gravedad, colisiones y movimiento en el servidor.
    localplayers_if_fall_height(18) -- Caídas de 18 studs o más eliminan y luego reaparecen.
end
