-- AEmarcos classic server animation controller.
-- These callbacks run on the server inside a restricted Lua VM.
-- Available functions: game.PlayAnimation(playerName, animation),
-- game.Broadcast(message), game.SetWalkSpeed(playerName, speed),
-- PlayerVelocity(playerName, speed), game.Players.SetVelocity(playerName, speed),
-- game.SoundService.Play(soundName), Stop(soundName), SetVolume(soundName, volume).
-- Add the sound in AEmarcos Studio > Sound Service before calling it in Lua.

local allowed = {
    idle = true,
    walk = true,
    run = true,
    jump = true,
    fall = true,
    land = true,
    climb = true,
    sit = true,
    wave = true,
    dance = true,
    cheer = true
}

function onPlayerJoin(playerName)
    game.Broadcast(playerName .. " entró al mundo")
    game.PlayAnimation(playerName, "idle")
end

function onCharacterAnimation(playerName, animation)
    if allowed[animation] then
        game.PlayAnimation(playerName, animation)
    end
end
