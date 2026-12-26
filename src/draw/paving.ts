// Roads, rail and marked-out lots, seen from straight above. The pen is set so that a tile is 1 wide, from its top left.

import type { Pen } from "./light";
import { countJoins, joined, NORTH_SOUTH, WAYS } from "./net";

export type Inks = (color: string) => string;

const ASPHALT = "#45464b";
const WALK = "#b0a792";
const PAINT = "#d0ad48";
const STRIPE = "#c9c6bd";
const DECK = "#a39d90";
const BALLAST = "#7b7163";
const TIE = "#4a3d33";
const STEEL = "#b4b9bd";

/** Half the width of the driving part of a road. */
const HALF = 0.36;
const DASH = 0.26;
const quarter = Math.PI / 2;

/** Turns the tile so that `way` points north, for as long as `work` takes. */
function turned(pen: Pen, way: number, work: () => void) {
  pen.save();
  pen.translate(0.5, 0.5);
  pen.rotate(way * quarter);
  pen.translate(-0.5, -0.5);
  work();
  pen.restore();
}

/** For a corner, the way of its first arm going clockwise. -1 if this is no corner. */
function cornerOf(mask: number): number {
  if (countJoins(mask) !== 2) return -1;
  return [0, 1, 2, 3].findIndex((way) => joined(mask, way) && joined(mask, (way + 1) % 4));
}

/** A strip along the whole road here, `half` wide each way from the middle. */
function strip(pen: Pen, mask: number, half: number) {
  const corner = cornerOf(mask);
  if (corner >= 0) {
    // Around the tile's corner between its two arms, which is north and east once turned.
    turned(pen, corner, () => {
      pen.beginPath();
      pen.arc(1, 0, 0.5 + half, quarter, quarter * 2);
      pen.arc(1, 0, Math.max(0, 0.5 - half), quarter * 2, quarter, true);
      pen.fill();
    });
    return;
  }
  for (let way = 0; way < 4; way++)
    if (joined(mask, way))
      turned(pen, way, () => pen.fillRect(0.5 - half, -0.01, half * 2, 0.51));
  if (countJoins(mask) > 2) pen.fillRect(0.5 - half, 0.5 - half, half * 2, half * 2);
  else if (countJoins(mask) < 2) {
    pen.beginPath();
    pen.arc(0.5, 0.5, half, 0, quarter * 4);
    pen.fill();
  }
}

/** `beforeJunction` are the ways that lead straight into a junction, which get a crosswalk. */
export function paveRoad(
  pen: Pen,
  ink: Inks,
  mask: number,
  { bridge = false, beforeJunction = 0, fine = true } = {},
) {
  if (bridge) {
    // The deck stands over the water, so it throws a small shadow of its own.
    pen.save();
    pen.globalAlpha = 0.35;
    pen.fillStyle = "#0a141c";
    pen.translate(0.12, 0.1);
    strip(pen, mask || NORTH_SOUTH, HALF + 0.06);
    pen.restore();
    pen.fillStyle = ink(DECK);
    strip(pen, mask || NORTH_SOUTH, HALF + 0.07);
  } else {
    pen.fillStyle = ink(WALK);
    if (countJoins(mask) > 2) pen.fillRect(0, 0, 1, 1);
    else strip(pen, mask, 0.5);
  }
  pen.fillStyle = ink(ASPHALT);
  strip(pen, mask || (bridge ? NORTH_SOUTH : 0), HALF);
  if (countJoins(mask) > 2) roundCurbs(pen, ink, mask);

  if (!fine) return;
  const corner = cornerOf(mask);
  if (corner >= 0) {
    turned(pen, corner, () => {
      pen.strokeStyle = ink(PAINT);
      pen.lineWidth = 0.035;
      for (const from of [0.2, 0.6]) {
        pen.beginPath();
        pen.arc(1, 0, 0.5, quarter * (1 + from), quarter * (1 + from + 0.26));
        pen.stroke();
      }
    });
    return;
  }
  if (countJoins(mask) !== 2) return;
  for (let way = 0; way < 4; way++) {
    if (!joined(mask, way)) continue;
    turned(pen, way, () => {
      if (joined(beforeJunction, way)) {
        pen.fillStyle = ink(STRIPE);
        for (let x = 0.5 - HALF + 0.05; x < 0.5 + HALF - 0.05; x += 0.13)
          pen.fillRect(x, 0.05, 0.065, 0.13);
        pen.fillStyle = ink(PAINT);
        pen.fillRect(0.4825, 0.27, 0.035, 0.2);
      } else {
        pen.fillStyle = ink(PAINT);
        pen.fillRect(0.4825, 0.12, 0.035, DASH);
      }
    });
  }
}

/** Fills in the inner corners of a junction, so that the curb goes round them. */
function roundCurbs(pen: Pen, ink: Inks, mask: number) {
  const r = 0.5 - HALF;
  for (let way = 0; way < 4; way++) {
    if (!joined(mask, way) || !joined(mask, (way + 1) % 4)) continue;
    turned(pen, way, () => {
      pen.fillStyle = ink(ASPHALT);
      pen.fillRect(1 - r, 0, r, r);
      pen.fillStyle = ink(WALK);
      pen.beginPath();
      pen.moveTo(1, 0);
      pen.arc(1, 0, r, quarter, quarter * 2);
      pen.fill();
    });
  }
}

export function layRail(
  pen: Pen,
  ink: Inks,
  mask: number,
  { bridge = false, crossing = false, fine = true } = {},
) {
  const way = mask || NORTH_SOUTH;
  if (bridge) {
    pen.save();
    pen.globalAlpha = 0.35;
    pen.fillStyle = "#0a141c";
    pen.translate(0.1, 0.08);
    strip(pen, way, 0.24);
    pen.restore();
  }
  if (!crossing) {
    pen.fillStyle = ink(bridge ? DECK : BALLAST);
    strip(pen, way, 0.23);
  }
  const corner = cornerOf(way);
  if (corner >= 0) {
    turned(pen, corner, () => {
      if (fine) {
        pen.strokeStyle = ink(TIE);
        pen.lineWidth = 0.34;
        pen.setLineDash([0.055, 0.076]);
        pen.beginPath();
        pen.arc(1, 0, 0.5, quarter, quarter * 2);
        pen.stroke();
        pen.setLineDash([]);
      }
      pen.strokeStyle = ink(STEEL);
      pen.lineWidth = fine ? 0.03 : 0.05;
      for (const r of [0.39, 0.61]) {
        pen.beginPath();
        pen.arc(1, 0, r, quarter, quarter * 2);
        pen.stroke();
      }
    });
    return;
  }
  const arms = WAYS.map((_, w) => w).filter((w) => joined(way, w));
  if (fine)
    for (const arm of arms)
      turned(pen, arm, () => {
        pen.fillStyle = ink(TIE);
        for (let y = 0.035; y < 0.5; y += 0.125) pen.fillRect(0.33, y, 0.34, 0.055);
      });
  for (const arm of arms)
    turned(pen, arm, () => {
      pen.fillStyle = ink(STEEL);
      const wide = fine ? 0.03 : 0.05;
      for (const x of [0.39, 0.61]) pen.fillRect(x - wide / 2, -0.01, wide, 0.52);
    });
}

/** Told apart by shape first: a ring for Homes, a square for Shops, bars for Works. */
export const LOT_COLORS = { homes: "#5fbf97", shops: "#9a86ea", works: "#dfa044" } as const;
export function markLot(pen: Pen, ink: Inks, zone: keyof typeof LOT_COLORS) {
  pen.fillStyle = ink("#8a7d5a");
  pen.fillRect(0, 0, 1, 1);
  const color = ink(LOT_COLORS[zone]);
  pen.fillStyle = color;
  pen.globalAlpha = 0.3;
  pen.fillRect(0.05, 0.05, 0.9, 0.9);
  pen.globalAlpha = 1;
  pen.strokeStyle = color;
  pen.lineWidth = 0.05;
  pen.strokeRect(0.075, 0.075, 0.85, 0.85);
  pen.lineWidth = 0.1;
  if (zone === "homes") {
    pen.beginPath();
    pen.arc(0.5, 0.5, 0.2, 0, quarter * 4);
    pen.stroke();
  } else if (zone === "shops") pen.fillRect(0.31, 0.31, 0.38, 0.38);
  else for (const y of [0.27, 0.45, 0.63]) pen.fillRect(0.24, y, 0.52, 0.1);
}
