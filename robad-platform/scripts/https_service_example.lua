-- AEmarcos 2014 - HTTPSService examples
-- These callbacks run on the Termux server, not in the player's browser.

function onPlayerJoin(playerName)
    -- GET to a public HTTPS API. Replace the example URL with your endpoint.
    HTTPSService.Get("https://example.com/", "homepage")

    -- Ask the configured OpenAI API for an answer.
    -- This requires OPENAI_API_KEY to be configured privately in Termux.
    HTTPSService.ChatGPT(
        "Responde en español: saluda a " .. playerName .. " y explica qué es AEmarcos 2014.",
        "welcome-ai"
    )
end

-- The server invokes this callback when an HTTPS request finishes.
function onHttpResponse(requestId, status, body, errorMessage)
    if errorMessage ~= "" then
        game.Broadcast("HTTPSService: " .. string.sub(errorMessage, 1, 85))
        return
    end

    if requestId == "welcome-ai" then
        game.Broadcast("IA: " .. string.sub(body, 1, 90))
    elseif requestId == "homepage" then
        game.Broadcast("HTTPS respondió con estado " .. tostring(status))
    end
end

-- Generic POST example:
-- HTTPSService.Post(
--     "https://TU-SERVIDOR.example/api/chat",
--     '{"message":"Hola desde AEmarcos"}',
--     "mi-chat"
-- )
