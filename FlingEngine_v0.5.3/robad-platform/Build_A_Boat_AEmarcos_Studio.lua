-- AEmarcos 2014 - BUILD A BOAT / SURVIVE THE OBSTACLES
-- SCRIPT COMPLETO PARA PEGAR EN AEMARCOS STUDIO.
-- Incluye todos los cierres 'end'. No pegues solo una parte.

local WATER_DAMAGE = 34
local WATER_SIZE = 64
local BOAT_NAME = "ClassicBoat"
local BOAT_Z = 1.5

local function buildOcean()
    -- Nueve zonas de agua contiguas alrededor del puerto.
    for cx = -1, 1 do
        for cz = 0, 2 do
            local waterName = "Ocean_" .. tostring(cx) .. "_" .. tostring(cz)
            game.Water.Create(
                waterName,
                cx * WATER_SIZE,
                -0.25,
                cz * WATER_SIZE + WATER_SIZE / 2,
                WATER_SIZE,
                WATER_SIZE,
                WATER_DAMAGE
            )
        end
    end
end

local function buildBoat()
    -- Create crea el casco, cubierta, barandas y asiento con físicas.
    game.Boats.Create(BOAT_NAME, 0, 0.22, BOAT_Z)

    -- Partes adicionales unidas al barco. Los nombres estables evitan duplicados.
    game.Boats.AddPart(BOAT_NAME, "BowPiece", 0, 0.52, 2.25, 1.8, 0.7, 1.1, "#a97945")
    game.Boats.AddPart(BOAT_NAME, "Mast", 0, 2.15, -0.25, 0.32, 3.1, 0.32, "#79502e")
    game.Boats.AddPart(BOAT_NAME, "Sail", 0, 2.45, 0.38, 2.5, 1.8, 0.18, "#d8d0b8")
end

local function buildObstacles()
    -- Plataformas ancladas para el recorrido de obstáculos.
    game.Workspace.CreatePart("HarborPlatformA", -10, 1, 9, 8, 1, 6, "#b9b9b1", true)
    game.Workspace.CreatePart("HarborPlatformB", -2, 2.2, 17, 7, 1, 5, "#c7c2b6", true)
    game.Workspace.CreatePart("HarborPlatformC", 8, 3.4, 26, 7, 1, 5, "#b9b9b1", true)
    game.Workspace.CreatePart("HarborGateLeft", 13, 4.2, 36, 1, 8, 9, "#c7c2b6", true)
    game.Workspace.CreatePart("HarborGateRight", 20, 4.2, 36, 1, 8, 9, "#c7c2b6", true)

    -- Cajas físicas que se pueden empujar y golpear.
    game.Workspace.CreatePart("RollingCrateA", -4, 3.8, 12, 2.4, 2.4, 2.4, "#9a7044", false)
    game.Workspace.CreatePart("RollingCrateB", 5, 4.5, 23, 2, 2, 2, "#b68b57", false)
    game.Physics.ApplyImpulse("RollingCrateA", 0, 2, 0)
end

local function buildWorld()
    buildOcean()
    buildBoat()
    buildObstacles()
end

-- Evento principal: AEmarcos ejecuta esta función cuando entra un jugador.
function onPlayerJoin(playerName)
    print("Build a Boat: preparando el mundo para " .. tostring(playerName))
    buildWorld()
end

-- Estos callbacks se pueden usar cuando el sistema de barcos los invoque.
function onBoatStarted(playerName)
    print(tostring(playerName) .. " ha zarpado.")
    game.Boats.SetSailing(BOAT_NAME, true)
end

function onBoatStopped(playerName)
    print(tostring(playerName) .. " ha detenido el barco.")
    game.Boats.SetSailing(BOAT_NAME, false)
end

function onBoatImpact(boatName, impactStrength)
    local strength = tonumber(impactStrength) or 0
    if boatName == BOAT_NAME and strength > 5 then
        game.Boats.ApplyImpulse(BOAT_NAME, 0, 1.2, 0)
    end
end

-- FIN DEL SCRIPT. Cada función y cada bloque if/for está cerrado.
