// The parts of a limestone tower: stone ribs up the walls, and what stands on top.

import { COPPER, COPPERDARK, IRON, type Kit, STONE } from "../lot";

type Add = Kit["add"];

/** One storey of offices. */
export const STOREY = 0.17;
const DECO = "#d3c7a9",
  SHADE = "#beb197",
  PALE = "#e4e1d6",
  BRONZE = "#5a4c3a";
/** How far a rib stands out from its wall, and how wide it is. */
const OUT = 0.03,
  RIB = 0.045;

/**
 * Ribs from z0 to z1 up the walls of a block: `faces` picks the sides, by compass with north at the top. What stands on the
 * block must either start at z1 or above, or stay inside its walls.
 */
export function ribs(
  add: Add,
  x: number,
  y: number,
  w: number,
  d: number,
  z0: number,
  z1: number,
  { faces = "nswe", color = DECO, per = 4, rib = RIB } = {},
) {
  const row = (long: number, at: (u: number) => void) => {
    const n = Math.max(1, Math.round(long * per));
    for (let i = 0; i <= n; i++) at((i * (long - rib)) / n);
  };
  row(w, (u) => {
    if (faces.includes("n")) add(x + u, y - OUT, rib, OUT, z0, z1, color);
    if (faces.includes("s")) add(x + u, y + d, rib, OUT, z0, z1, color);
  });
  row(d, (v) => {
    if (faces.includes("w")) add(x - OUT, y + v, OUT, rib, z0, z1, color);
    if (faces.includes("e")) add(x + w, y + v, OUT, rib, z0, z1, color);
  });
}

/** Floors of offices between ribs. `rise` is how far the ribs stand above the roof. Returns the roof. */
export function shaft(
  add: Add,
  x: number,
  y: number,
  w: number,
  d: number,
  z: number,
  floors: number,
  { rise = 0.05, lit = false, faces = "nswe", trim = "" } = {},
) {
  const top = z + floors * STOREY;
  add(x, y, w, d, z, top, SHADE, { floors, style: "tall", office: true, busy: lit ? 3 : 1.3 });
  ribs(trim ? floodlit(add, trim) : add, x, y, w, d, z, top + rise, { faces });
  return top;
}

/** A block of w by d about cx, cy. */
export const centred = (
  add: Add,
  cx: number,
  cy: number,
  w: number,
  d: number,
  z0: number,
  z1: number,
  color: string,
  extra?: Parameters<Add>[7],
) => add(cx - w / 2, cy - d / 2, w, d, z0, z1, color, extra);

/** A small white roof and a needle. `s` is how wide the roof is. `lit` ones shine at night. */
export function spire(add: Add, cx: number, cy: number, z: number, s: number, lit = false) {
  const roof = z + s * 0.65,
    mast = roof + s * 1.2;
  const shine = lit ? roofLight("#ffe6a8") : {};
  centred(add, cx, cy, s, s * 0.92, z, roof, PALE, { hip: true, ...shine });
  centred(add, cx, cy, s * 0.17, s * 0.17, roof, mast, IRON, shine);
  const tip = lit ? { ...roofLight("#ff8a6a"), glow: halo("#ff8a6a") } : {};
  centred(add, cx, cy, s * 0.07, s * 0.07, mast, roof + s * 2.1, IRON, tip);
}

/** Floodlights on stone after dark: on the wall, and brighter on what stands out from it. */
export const FLOOD = "#b98a52",
  BRIGHT = "#ffd58c";
/** How bright each part of the night lighting is, from 0 (unlit) to 1. Picked by eye. */
export const NIGHT = { walls: 0.2, trim: 0.45, roof: 0.6, lamps: 0.5 };
const lamp = (lantern: string) => ({
  ring: true,
  lantern,
  shine:
    lantern === FLOOD
      ? NIGHT.walls
      : lantern === BRIGHT
        ? NIGHT.trim
        : lantern === COPPERLIT
          ? NIGHT.roof
          : NIGHT.lamps,
});
/** A halo of a lamp, faded as far as the lamps are. Halos add light, so black is none. */
export const halo = (color: string) =>
  `#${[1, 3, 5]
    .map((i) => Math.round(parseInt(color.slice(i, i + 2), 16) * NIGHT.lamps))
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("")}`;
/** Everything added with this is floodlit at night. Windows still show on top. */
export const floodlit =
  (add: Add, lantern = FLOOD): Add =>
  (x, y, w, d, z0, z1, color, extra) =>
    add(x, y, w, d, z0, z1, color, { ...extra, ...lamp(lantern) });
/** A roof catches the light too, so all of it takes the color. */
export const roofLight = (lantern: string) => ({ ...lamp(lantern), whole: true });
/** Old copper under floodlights. */
export const COPPERLIT = "#66855c";
/** The lamp at the very top. */
export const TOPLAMP = "#ffe9b0";

/** A small lit stone post with a copper cap at each corner of a roof of w by d. */
export function pinnacles(
  add: Add,
  cx: number,
  cy: number,
  w: number,
  d: number,
  z: number,
  s: number,
) {
  const top = z + s * 2;
  for (const u of [-1, 1])
    for (const v of [-1, 1]) {
      const [x, y] = [cx + (u * (w - s)) / 2, cy + (v * (d - s)) / 2];
      centred(floodlit(add, BRIGHT), x, y, s, s, z, top, DECO);
      centred(add, x, y, s, s, top, top + s * 2, COPPERDARK, { hip: true, ...roofLight(BRIGHT) });
    }
}

/**
 * A floodlit lantern floor under a tall green copper roof with a pinnacle at each corner, on walls of w by d. Put it on a
 * floodlit top stage.
 */
export function copperCrown(add: Add, cx: number, cy: number, w: number, d: number, z: number) {
  const post = Math.min(w, d) * 0.14,
    open = Math.min(w, d) * 0.42;
  const stone = floodlit(add, BRIGHT);
  centred(add, cx, cy, w + 0.06, d + 0.06, z, z + 0.04, STONE, roofLight(BRIGHT));
  z += 0.04;
  const [bw, bd] = [w * 0.82, d * 0.82];
  centred(floodlit(add), cx, cy, bw - 3 * post, bd - 3 * post, z, z + open, BRONZE);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      if (i !== 1 || j !== 1)
        stone(
          cx - bw / 2 + (i * (bw - post)) / 2,
          cy - bd / 2 + (j * (bd - post)) / 2,
          post,
          post,
          z,
          z + open,
          DECO,
        );
  z += open;
  centred(add, cx, cy, w * 0.94, d * 0.94, z, z + 0.04, STONE, roofLight(BRIGHT));
  const eaves = z + 0.04,
    peak = eaves + Math.min(w, d) * 0.9;
  centred(add, cx, cy, w * 0.72, d * 0.72, eaves, peak, COPPER, {
    hip: true,
    ...roofLight(COPPERLIT),
  });
  pinnacles(add, cx, cy, w * 0.94, d * 0.94, eaves, Math.min(w, d) * 0.11);
  const cupola = peak + w * 0.14;
  centred(stone, cx, cy, w * 0.12, d * 0.12, peak, cupola, DECO);
  centred(add, cx, cy, w * 0.16, d * 0.16, cupola, cupola + w * 0.2, COPPERDARK, {
    hip: true,
    ...roofLight(TOPLAMP),
    glow: halo(TOPLAMP),
  });
}

/** Silver arches crossing one over another, and a needle. `s` is how wide the lowest is. */
export function fanCrown(add: Add, cx: number, cy: number, z: number, s: number) {
  [1, 0.78, 0.58, 0.4, 0.23].forEach((k, i) => {
    const w = s * k,
      rise = 0.07 + w * 0.22;
    centred(add, cx, cy, w, w, z, z + 0.035, DECO);
    centred(add, cx, cy, w, w, z + 0.035, z + 0.035 + rise, "#c3ccd0", {
      arch: true,
      turned: i % 2 === 1,
    });
    z += 0.035 + rise;
  });
  centred(add, cx, cy, s * 0.06, s * 0.06, z, z + s * 0.55, PALE);
}
