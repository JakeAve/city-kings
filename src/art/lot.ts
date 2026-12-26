// What the designs are made with: materials, and the parts that turn up in many of them.

import type { Flat, Model, Place, Point, Solid } from "./model";
import { random } from "./paint";

export const BRICK = "#93584a";
export const DARKBRICK = "#74463c";
export const LIMESTONE = "#d8cbaa";
export const STONE = "#b7ab90";
export const TAR = "#47464a";
export const TIN = "#9aa6a8";
export const COPPER = "#64877a";
export const COPPERDARK = "#4f6a62";
export const SLATE = "#55606e";
export const TIMBER = "#d9d3c4";
export const IRON = "#3c3e42";
export const TINROOF = "#7f8a8c";

/** What the ground can be. The map's own ground and roads use these too. */
export const GROUND = {
  road: "#45464b",
  walk: "#b0a792",
  paint: "#d0ad48",
  lot: "#66635f",
  grass: "#6e7c4a",
  dirt: "#a4805a",
  gravel: "#c9bd9c",
  concrete: "#b9b5a8",
  white: "#dad7cd",
  turf: "#4f8a3c",
  turf2: "#5f9a47",
  water: "#46727c",
};

type Extra = Partial<Solid>;
export type Design = (k: Kit) => void;
/** Designs to choose from, by name. */
export type Designs = Record<string, Design>;
export type Kit = ReturnType<typeof kit>;

/** Makes a model. `seed` is for its small differences: cars, tree sizes and the like. */
export function lot(side: number, design: Design, seed = 5): Model {
  const model: Model = { side, solids: [], flats: [], pools: [] };
  design(kit(model, seed));
  return model;
}

/**
 * The same design turned a quarter clockwise, seen from above, `times` over. Not for ramps, sawtooth roofs, bows, bowls, doors
 * or bays, which only face one way.
 */
export function quarterTurn(design: Design, times: number): Design {
  return (k) => {
    const { side, solids, flats, pools } = k.model;
    design(k);
    const spot = <P extends readonly number[]>([x, y, ...z]: P) =>
      [side - y!, x!, ...z] as unknown as P;
    const box = <B extends Pick<Solid, "x" | "y" | "w" | "d">>(b: B): B => ({
      ...b,
      x: side - b.y - b.d,
      y: b.x,
      w: b.d,
      d: b.w,
    });
    for (let t = 0; t < times; t++) {
      solids.forEach((s, i) => {
        const turn = box(s);
        if (s.ridge || s.arch) turn.turned = !s.turned;
        if (s.loft) turn.loft = [s.loft[0].map(spot), s.loft[1].map(spot)];
        solids[i] = turn;
      });
      flats.forEach((f, i) => (flats[i] = { ...box(f), ...(f.pts && { pts: f.pts.map(spot) }) }));
      pools.forEach((p, i) => (pools[i] = { ...p, x: side - p.y, y: p.x }));
    }
  };
}

function kit(model: Model, seed: number) {
  const { solids, flats, pools } = model;
  const rnd = random(seed);
  const pick = <T>(list: readonly T[]): T => list[(rnd() * list.length) | 0]!;
  const add = (
    x: number,
    y: number,
    w: number,
    d: number,
    z0: number,
    z1: number,
    color: string,
    extra?: Extra,
  ) => void solids.push({ x, y, w, d, z0, z1, color, ...extra });
  /** A bulging shape between two outlines with as many points each. */
  const loft = (from: Place[], to: Place[], color: string, extra?: Extra) => {
    const all = [...from, ...to];
    const low = ([0, 1, 2] as const).map((k) => Math.min(...all.map((q) => q[k])));
    const high = ([0, 1, 2] as const).map((k) => Math.max(...all.map((q) => q[k])));
    const [x, y, z] = low as Place;
    add(x, y, high[0]! - x, high[1]! - y, z, high[2]!, color, { loft: [from, to], ...extra });
  };
  /** `color` is one of `GROUND`, or its own. */
  const flat = (x: number, y: number, w: number, d: number, color: string, extra?: Partial<Flat>) =>
    void flats.push({ x, y, w, d, color: GROUND[color as keyof typeof GROUND] ?? color, ...extra });
  const pool = (x: number, y: number, r: number, color: string, strength = 0.6) =>
    void pools.push({ x, y, r, color, strength });
  const car = (
    x: number,
    y: number,
    color = pick(["#8c3b32", "#c9c6bd", "#3d5876", "#2f3033", "#8a8d90"]),
  ) => add(x, y, 0.13, 0.25, 0, 0.07, color, { kind: "car" });
  const tree = (x: number, y: number) => {
    const [r, low, high] = [0.075, 0.07, 0.18 + rnd() * 0.1];
    const [wide, color] = [low + (high - low) * 0.55, pick(LEAVES)];
    const crown = { round: true, kind: "tree" } as const;
    add(x, y, r * 2, r * 2, low, wide, color, { ...crown, r0: r * 0.72, r1: r });
    add(x, y, r * 2, r * 2, wide, high, color, { ...crown, r0: r, r1: r * 0.5 });
  };
  const trees = (...spots: Point[]) => spots.forEach(([x, y]) => tree(x, y));
  const cornice = (x: number, y: number, w: number, d: number, z: number, color = LIMESTONE) =>
    add(x - 0.03, y - 0.03, w + 0.06, d + 0.06, z, z + 0.04, color);
  const junk = (x: number, y: number, w: number, d: number, z: number, n: number) => {
    for (let i = 0; i < n; i++)
      add(
        x + (i + rnd() * 0.5) * (w / n),
        y + rnd() * (d - 0.12),
        0.11,
        0.11,
        z,
        z + 0.05 + rnd() * 0.05,
        pick(["#77746d", "#98958c", "#55534f"]),
        { kind: "clutter" },
      );
  };
  const lamp = (x: number, y: number, color = "#ffd9a0", h = 0.3) => {
    add(x - 0.01, y - 0.01, 0.02, 0.02, 0, h, IRON, { kind: "clutter" });
    add(x - 0.03, y - 0.03, 0.06, 0.06, h, h + 0.05, "#8d8f92", { glow: color, kind: "clutter" });
    pool(x, y, 0.55, color === "#ffd9a0" ? "#ffb35c" : color, 0.45);
  };
  return { model, add, loft, flat, pool, car, tree, trees, cornice, junk, lamp, pick, rnd };
}
const LEAVES = ["#4c6b30", "#5b7a34", "#3f5c2e", "#71813a"];
