import type { ActorKind } from "../sim/city";
import type { Model } from "./model";

/**
 * The look of whatever is on a plot. The same answers always give the very same object, so it can be a cache key.
 * `tile` is a `Tile`. An empty zone (level 0) has only a marked-out lot.
 */
export function modelFor(tile: number, side: number, level: number, look: number): Model {
  const key = `${tile} ${side} ${level} ${look}`;
  let model = plain.get(key);
  if (!model) {
    const solids = level
      ? [{ x: 0.1, y: 0.1, w: side - 0.2, d: side - 0.2, z0: 0, z1: level * 0.4, color: "#a89c86" }]
      : [];
    model = {
      side,
      solids,
      flats: [{ x: 0.05, y: 0.05, w: side - 0.1, d: side - 0.1, color: "#6e7c4a" }],
      pools: [],
    };
    plain.set(key, model);
  }
  return model;
}
const plain = new Map<string, Model>();

/** Something that moves, centered on 0, 0 and facing east. `frame` counts up as it moves, for legs and rotors. */
export function actorModel(_kind: ActorKind, _frame: number): Model {
  return modelFor(0, 1, 1, 0);
}
