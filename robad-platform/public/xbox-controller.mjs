const DEAD_ZONE = 0.18;
function readAxis(pad, index) {
  const raw = Number(pad?.axes?.[index]) || 0;
  if (Math.abs(raw) <= DEAD_ZONE) return 0;
  return Math.max(-1, Math.min(1, (raw - Math.sign(raw) * DEAD_ZONE) / (1 - DEAD_ZONE)));
}
export function sampleXboxController(gamepads, previousButtons = []) {
  const pads = Array.from(gamepads || []).filter((pad) => pad && pad.connected !== false);
  const pad = pads.find((item) => item.mapping === 'standard') || pads[0] || null;
  if (!pad) return {
    connected: false, buttons: [], justPressed: [], forward: 0, right: 0,
    cameraX: 0, cameraY: 0, jump: false, jumpPressed: false, sprint: false,
    sitPressed: false, emotePressed: false, id: ''
  };
  const buttons = Array.from(pad.buttons || []).map((button) =>
    Boolean(button?.pressed || Number(button?.value || 0) >= 0.55)
  );
  const justPressed = buttons.map((pressed, index) => pressed && !Boolean(previousButtons[index]));
  const down = (index) => Boolean(buttons[index]);
  return {
    connected: true,
    id: String(pad.id || 'Mando'),
    index: Number.isInteger(pad.index) ? pad.index : 0,
    buttons,
    justPressed,
    forward: Math.max(-1, Math.min(1, -readAxis(pad, 1) + (down(12) ? 1 : 0) - (down(13) ? 1 : 0))),
    right: Math.max(-1, Math.min(1, readAxis(pad, 0) + (down(15) ? 1 : 0) - (down(14) ? 1 : 0))),
    cameraX: readAxis(pad, 2),
    cameraY: readAxis(pad, 3),
    jump: down(0),
    jumpPressed: Boolean(justPressed[0]),
    sprint: down(1),
    sitPressed: Boolean(justPressed[2]),
    emotePressed: Boolean(justPressed[3])
  };
}
