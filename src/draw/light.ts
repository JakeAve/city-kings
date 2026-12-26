// Soft spots of light and smoke, and small helpers for color and chance.

export type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const SPOT = 64;
const spots = new Map<string, OffscreenCanvas>();
/** Painted once for each color and stretched wherever it is needed. */
function spot(color: string): OffscreenCanvas {
  let sprite = spots.get(color);
  if (!sprite) {
    spots.set(color, (sprite = new OffscreenCanvas(SPOT, SPOT)));
    const pen = sprite.getContext("2d")!;
    const half = SPOT / 2;
    const fade = pen.createRadialGradient(half, half, 0, half, half, half);
    fade.addColorStop(0, color);
    fade.addColorStop(0.35, `${color}66`);
    fade.addColorStop(1, `${color}00`);
    pen.fillStyle = fade;
    pen.fillRect(0, 0, SPOT, SPOT);
  }
  return sprite;
}

/** Lays one spot down. `squash` flattens it onto the ground. Set `lighter` first if it is light. */
export function shine(
  pen: Pen,
  color: string,
  x: number,
  y: number,
  r: number,
  strength: number,
  squash = 1,
) {
  pen.globalAlpha = Math.min(1, Math.max(0, strength));
  pen.drawImage(spot(color), x - r, y - r * squash, r * 2, r * 2 * squash);
}

/** A lighter or darker version of a #rrggbb color. */
export function tint(hex: string, k: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const part = (shift: number) => Math.min(255, Math.round(((n >> shift) & 255) * k)) << shift;
  return `#${(part(16) | part(8) | part(0)).toString(16).padStart(6, "0")}`;
}

/** Always the same number, 0 up to 1, for the same place. Drawing must never touch the city's own dice. */
export function hash(i: number, salt = 0): number {
  let t = Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(salt + 7, 0x85ebca6b);
  t = Math.imul(t ^ (t >>> 15), 0xc2b2ae35);
  t = Math.imul(t ^ (t >>> 13), 0x27d4eb2f);
  return ((t ^ (t >>> 16)) >>> 0) / 2 ** 32;
}
/** Smooth hills between 0 and 1, about one for each whole number. */
export function noise(x: number, y: number, salt = 0): number {
  const [col, row] = [Math.floor(x), Math.floor(y)];
  const ease = (t: number) => t * t * (3 - 2 * t);
  const [u, v] = [ease(x - col), ease(y - row)];
  const spot = (dx: number, dy: number) => hash((row + dy + 64) * 4096 + col + dx + 64, salt);
  const top = spot(0, 0) * (1 - u) + spot(1, 0) * u;
  const bottom = spot(0, 1) * (1 - u) + spot(1, 1) * u;
  return top * (1 - v) + bottom * v;
}
