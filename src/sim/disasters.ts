import type { City } from "./city";

export const DISASTERS = [
  "fire",
  "flood",
  "tornado",
  "earthquake",
  "monster",
  "crash",
  "meltdown",
] as const;
export type Disaster = (typeof DISASTERS)[number];

/** Starts one now, wherever it makes sense. False if this city has nowhere for it. */
export function strike(_city: City, _disaster: Disaster): boolean {
  return false;
}

/** Fires, floods, radiation, and the dice for a new disaster. `tick` calls it once a step. */
export function stepDisasters(_city: City): void {}
