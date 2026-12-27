// Fires: when one starts, where it spreads and what it leaves. No DOM, no canvas, no Svelte. Only the fire that is burning
// is saved, because nothing else about the city says where it is.

import {
  DAYS_IN_YEAR,
  FIRE_COVERED_DAYS,
  FIRE_DAYS,
  FIRE_RISK,
  FIRE_SPREAD_DAYS,
  FIRES_FROM,
} from "./balance";
import { chance } from "./chance";
import { isZone, type City } from "./city";
import { coverOf } from "./stations";

/** What chance decides about a fire, each with its own roll. */
const [STARTS, WHERE, SPREADS] = [-1, -2, -3];

/** The buildings on fire now. One that was cleared stays in the fire's lots, but has nothing left to burn. */
export const burning = ({ fire, sizes }: City): number[] =>
  fire ? fire.lots.filter((at) => sizes[at]) : [];

/** Lets the fire burn for a day, or maybe starts one. Says whether anything on the map changed. */
export function burn(city: City, people: number): boolean {
  if (!city.fire) return start(city, people);
  const { day, seed, sizes, width } = city;
  const alight = burning(city);
  const covered = coverOf(city).fire;
  const { lots } = city.fire;
  let { left } = city.fire;
  if (alight.length && alight.every((at) => covered[at])) left = Math.min(left, FIRE_COVERED_DAYS);
  left--;
  if (!left) {
    for (const at of alight) sizes[at] = covered[at] ? sizes[at]! - 1 : 0;
    city.fire = null;
    return true;
  }
  city.fire = { left, lots };
  if (left % FIRE_SPREAD_DAYS) return false;
  const next = alight
    .filter((at) => !covered[at])
    .flatMap((at) => [
      ...(at % width ? [at - 1] : []),
      ...((at + 1) % width ? [at + 1] : []),
      at - width,
      at + width,
    ])
    .filter((at) => sizes[at] && !covered[at] && !lots.includes(at));
  if (!next.length) return false;
  city.fire = {
    left,
    lots: [...lots, next[Math.floor(chance(seed, day, SPREADS) * next.length)]!],
  };
  return true;
}

/** One roll for the whole city. Where it starts matters only if it does. */
function start(city: City, people: number): boolean {
  if (people < FIRES_FROM) return false;
  const { day, seed, sizes, tiles } = city;
  const riskAt = (at: number) => {
    const land = tiles[at]!;
    return isZone(land) ? sizes[at]! * FIRE_RISK[land] : 0;
  };
  let all = 0;
  for (let at = 0; at < tiles.length; at++) if (sizes[at]) all += riskAt(at);
  if (chance(seed, day, STARTS) >= all / DAYS_IN_YEAR) return false;
  let far = chance(seed, day, WHERE) * all;
  const at = tiles.findIndex((_, lot) => (far -= riskAt(lot)) < 0);
  if (at < 0) return false;
  city.fire = { left: coverOf(city).fire[at] ? FIRE_COVERED_DAYS : FIRE_DAYS, lots: [at] };
  return true;
}
