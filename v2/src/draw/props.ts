// The small things the map itself is made of: trees, rubble, lamps, poles and cars. Same format as the buildings.

import type { Flat, Model, Place, Solid } from "../art/model";
import { hash } from "./light";
import { joined, WAYS } from "./net";

/** Something to paint once and stamp: a model, and wires if it carries any. */
export type Piece = {
  id: number;
  model: Model;
  wires?: Place[][];
  /** How high it reaches, in tiles. */
  height: number;
  /** Where its lamps and lit signs are. */
  lights: Place[];
};

let pieces = 0;
const made = new WeakMap<Model, Piece>();
/** The same model always gives the same piece. */
export function pieceOf(model: Model, wires?: Place[][]): Piece {
  let piece = made.get(model);
  if (!piece) {
    const height = Math.max(0, ...model.solids.map((s) => s.ridge ?? s.z1));
    const lights = model.solids
      .filter((s) => s.glow)
      .map((s): Place => [s.x + s.w / 2, s.y + s.d / 2, s.z1]);
    piece = { id: pieces++, model, height, lights, ...(wires && { wires }) };
    made.set(model, piece);
  }
  return piece;
}
const DARK_GLASS = "#232a3a";
const unlit = new WeakMap<Model, Model>();
/** The same model with every light out. */
export function darkOf(model: Model): Model {
  let dark = unlit.get(model);
  if (!dark) {
    const solids = model.solids.map((solid): Solid => {
      const { glow: _, ring: _r, awn: _a, ...rest } = solid;
      return {
        ...rest,
        busy: 0,
        ...(rest.bays && { bayLight: DARK_GLASS }),
        ...(rest.shop && { shop: DARK_GLASS }),
      };
    });
    const flats = model.flats.map((flat): Flat => {
      const { glow: _, ...rest } = flat;
      return rest;
    });
    dark = { ...model, solids, flats, pools: [] };
    unlit.set(model, dark);
  }
  return dark;
}
const scene = (parts: Partial<Model>): Model => ({
  side: 1,
  solids: [],
  flats: [],
  pools: [],
  ...parts,
});
const box = (
  x: number,
  y: number,
  w: number,
  d: number,
  z0: number,
  z1: number,
  color: string,
  extra: Partial<Solid> = {},
): Solid => ({ x, y, w, d, z0, z1, color, ...extra });
const range = <T>(n: number, make: (i: number) => T) =>
  Array.from({ length: n }, (_, i) => make(i));

const LEAVES = ["#44602f", "#527038", "#3a5530", "#5f7436", "#4a6734"];
const PINES = ["#2f4a33", "#36533a", "#2b432f"];
const TRUNK = "#5b4a38";

/** A tile of woods. `pine` is the share of tall pointed trees. */
function wood(n: number, pine: number): Piece {
  const roll = (salt: number) => hash(n * 101 + 17, salt);
  const solids: Solid[] = [];
  const spots: Place[] = [];
  for (let i = 0; i < 40 && spots.length < 8; i++) {
    const sharp = roll(i * 5) < pine;
    const r = sharp ? 0.09 + roll(i * 5 + 1) * 0.03 : 0.1 + roll(i * 5 + 1) * 0.06;
    const x = r + roll(i * 5 + 2) * (1 - 2 * r);
    const y = r + roll(i * 5 + 3) * (1 - 2 * r);
    // Crowns that cut into each other can't be put in order.
    if (spots.some(([a, b, c]) => Math.max(Math.abs(a - x), Math.abs(b - y)) < (c + r) * 0.98))
      continue;
    spots.push([x, y, r]);
    const color = (sharp ? PINES : LEAVES)[Math.floor(roll(i * 5 + 4) * (sharp ? 3 : 5))]!;
    const round = { round: true } as const;
    const high = 0.22 + roll(i * 7 + 60) * 0.12;
    solids.push(box(x - 0.015, y - 0.015, 0.03, 0.03, 0, 0.07, TRUNK, { kind: "clutter" }));
    if (sharp)
      solids.push(
        box(x - r, y - r, r * 2, r * 2, 0.07, high + 0.22, color, { ...round, r0: r, r1: 0.012 }),
      );
    else {
      const crown = (z0: number, z1: number, r0: number, r1: number) =>
        box(x - r, y - r, r * 2, r * 2, z0, z1, color, { ...round, r0, r1 });
      solids.push(
        crown(0.07, 0.07 + (high - 0.07) * 0.55, r * 0.72, r),
        crown(0.07 + (high - 0.07) * 0.55, high, r, r * 0.5),
      );
    }
  }
  return pieceOf(scene({ solids }));
}
export const WOODS = range(16, (i) => wood(i, i < 11 ? 0.12 : 0.8));

const SCRAPS = ["#8a857a", "#6f6a62", "#94604f", "#5a5753", "#7d7365"];
export const RUBBLE = range(6, (n) => {
  const roll = (salt: number) => hash(n * 71 + 5, salt);
  // On a grid, so that no two pieces cut into each other.
  const solids = range(16, (i) => {
    const w = 0.09 + roll(i * 4) * 0.12;
    const d = 0.09 + roll(i * 4 + 1) * 0.12;
    const x = 0.04 + (i % 4) * 0.23 + roll(i * 4 + 2) * (0.22 - w);
    const y = 0.04 + Math.floor(i / 4) * 0.23 + roll(i * 4 + 3) * (0.22 - d);
    return box(
      x,
      y,
      w,
      d,
      0,
      0.03 + roll(i + 90) ** 2 * 0.17,
      SCRAPS[Math.floor(roll(i + 120) * 5)]!,
    );
  });
  return pieceOf(scene({ solids: solids.filter((_, i) => roll(i + 150) < 0.8) }));
});
/** What is left standing in a fire. */
export const CINDERS = range(4, (n) =>
  pieceOf(
    scene({
      solids: RUBBLE[n]!.model.solids.map((s) => ({ ...s, z1: s.z1 * 1.6, color: "#2d2725" })),
    }),
  ),
);

const IRON = "#3c3e42";
const LAMP_LIGHT = "#ffb35c";
/** A street lamp beside a road, on its north, east, south or west side. */
export const LAMPS = WAYS.map(([dx, dy]) => {
  const [x, y] = [0.5 + dx * 0.43, 0.5 + dy * 0.43];
  const [hx, hy] = [x - dx * 0.1, y - dy * 0.1];
  const [left, top] = [Math.min(x, hx) - 0.008, Math.min(y, hy) - 0.008];
  return pieceOf(
    scene({
      solids: [
        box(x - 0.008, y - 0.008, 0.016, 0.016, 0, 0.3, IRON, { kind: "clutter" }),
        box(left, top, Math.abs(hx - x) + 0.016, Math.abs(hy - y) + 0.016, 0.3, 0.315, IRON, {
          kind: "clutter",
        }),
        box(hx - 0.02, hy - 0.02, 0.04, 0.04, 0.315, 0.33, "#8d8f92", {
          glow: "#ffd9a0",
          kind: "clutter",
        }),
      ],
      pools: [{ x: hx, y: hy, r: 0.8, color: LAMP_LIGHT, strength: 0.7 }],
    }),
  );
});

const POLE = "#6a5440";
const POLE_HIGH = 0.62;
/** Where wires hang at the edge of a tile, halfway to the next pole. */
const EDGE_HIGH = 0.58;
/** And in the middle of a road or rail that they cross. */
const SAG = 0.5;
const poles = new Map<number, Piece>();
/** Poles and wires toward each side in `mask`. Over a road or rail the poles stand on both sides of it. */
export function poleFor(mask: number, over: boolean): Piece {
  const key = mask * 2 + (over ? 1 : 0);
  let piece = poles.get(key);
  if (piece) return piece;
  const ways = [0, 1, 2, 3].filter((way) => joined(mask, way));
  // The arm crosses the wires: along x if they run north and south.
  const alongX = joined(mask, 0) || joined(mask, 2) || !mask;
  const pole = (x: number, y: number) => [
    box(x - 0.018, y - 0.018, 0.036, 0.036, 0, POLE_HIGH, POLE),
    alongX
      ? box(x - 0.13, y - 0.012, 0.26, 0.024, POLE_HIGH, POLE_HIGH + 0.03, POLE)
      : box(x - 0.012, y - 0.13, 0.024, 0.26, POLE_HIGH, POLE_HIGH + 0.03, POLE),
  ];
  const feet: [number, number][] = over
    ? ways.map((way) => [0.5 + WAYS[way]![0] * 0.4, 0.5 + WAYS[way]![1] * 0.4])
    : [[0.5, 0.5]];
  const wires = [-0.11, 0.11].flatMap((off) => {
    const [ox, oy] = alongX ? [off, 0] : [0, off];
    const top = POLE_HIGH + 0.04;
    const out = ways.map((way): Place[] => {
      const [dx, dy] = WAYS[way]!;
      const [fx, fy] = over ? feet[ways.indexOf(way)]! : [0.5, 0.5];
      const [ex, ey] = [0.5 + dx / 2, 0.5 + dy / 2];
      // Wires that turn a corner fan out from the arm, and meet the next tile's side by side.
      const [sx, sy] = dx ? [0, off] : [off, 0];
      return [
        [fx + ox, fy + oy, top],
        [(fx + ox + ex + sx) / 2, (fy + oy + ey + sy) / 2, (top + EDGE_HIGH) / 2 - 0.02],
        [ex + sx, ey + sy, EDGE_HIGH],
      ];
    });
    if (over && feet.length === 2)
      out.push([
        [feet[0]![0] + ox, feet[0]![1] + oy, top],
        [0.5 + ox, 0.5 + oy, SAG],
        [feet[1]![0] + ox, feet[1]![1] + oy, top],
      ]);
    return out;
  });
  piece = pieceOf(scene({ solids: feet.flatMap(([x, y]) => pole(x, y)) }), wires);
  poles.set(key, piece);
  return piece;
}

const PAINTS = ["#9c3b32", "#d5d2c8", "#3d5876", "#33353a", "#8a8d90", "#c9a13b", "#4f6b58"];
const HALF_LONG = 0.105;
const HALF_WIDE = 0.05;
/** Centered on 0, 0 and facing east, like actors. */
export const CARS = PAINTS.map((color) =>
  pieceOf(
    scene({
      solids: [
        box(-HALF_LONG, -HALF_WIDE, HALF_LONG * 2, HALF_WIDE * 2, 0.012, 0.05, color, {
          kind: "car",
        }),
        box(-0.055, -HALF_WIDE + 0.008, 0.105, HALF_WIDE * 2 - 0.016, 0.05, 0.085, "#2c3440", {
          kind: "car",
        }),
        box(-0.045, -HALF_WIDE + 0.012, 0.075, HALF_WIDE * 2 - 0.024, 0.085, 0.09, color, {
          kind: "car",
        }),
      ],
    }),
  ),
);
export const CAR_NOSE = HALF_LONG;
