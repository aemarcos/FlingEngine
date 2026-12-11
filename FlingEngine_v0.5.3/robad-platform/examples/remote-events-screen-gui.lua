-- AEmarcos Studio: RemoteEvent + ScreenGui + SurfaceGui
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local StarterGui = game:GetService("StarterGui")

ReplicatedStorage:CreateRemoteEvent("TogglePanel")
StarterGui:CreateScreenGui("MainHUD")
StarterGui:CreateTextLabel("MainHUD", "Status", "Bienvenido a AEmarcos")
StarterGui:CreateButton("MainHUD", "Toggle", "PULSA PARA SALUDAR", "TogglePanel")
StarterGui:CreateSurfaceGui("MainHUD", "WorldBoard", "InfoBlock")

function onRemoteEvent(eventName, playerName, payloadJson)
    if eventName == "TogglePanel" then
        StarterGui:SetText("MainHUD", "Status", "Hola, " .. playerName .. "!")
        StarterGui:SetVisible("MainHUD", true)
        ReplicatedStorage:FireAllClients("TogglePanel", '{"action":"refresh","gui":"MainHUD"}')
    end
end
