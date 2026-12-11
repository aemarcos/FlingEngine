// Keep creator-uploaded avatars inside the classic Robad R6 character envelope.
export const ROBAD_AVATAR_LIMITS = Object.freeze({ height: 4.05, width: 2.95, depth: 1.45 });

export function calculateRobadAvatarFitScale(size, limits = ROBAD_AVATAR_LIMITS) {
  if (!size || !limits) throw new TypeError('Se necesitan dimensiones y límites de avatar.');
  const ratios = [
    [Number(size.y), Number(limits.height)],
    [Number(size.x), Number(limits.width)],
    [Number(size.z), Number(limits.depth)]
  ];
  const usable = ratios.filter(([dimension, limit]) => Number.isFinite(dimension) && dimension > 0.000001
    && Number.isFinite(limit) && limit > 0);
  if (usable.length !== 3) throw new RangeError('Las dimensiones del avatar deben ser finitas y mayores que cero.');
  const scale = Math.min(...usable.map(([dimension, limit]) => limit / dimension));
  if (!Number.isFinite(scale) || scale <= 0) throw new RangeError('No se pudo calcular la escala del avatar.');
  return scale;
}
