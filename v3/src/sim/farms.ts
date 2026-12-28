import type { Rules } from "../balance";
import { around, type City, SIZE, Use } from "./city";
import { tilesOf } from "./sites";
import { valueOf, valueParts } from "./value";
import { loadAt } from "./network";
import type { Due, Turns } from "./turns";
import type { Layout, Life } from "./world";

/** What a farm harvests in percent of its best, as a sum. */
export type Harvest = Record<"best" | "pollution" | "traffic" | "dearLand", number>;
export interface Harvests {
  /** One for each farm of the layout, or null where only its share is known since its last turn. */
  farms: (Harvest | null)[];
  /** On each tile the part of the best harvest, from 0 to 1. */
  share: Float32Array;
}
export const percentOf = (harvest: Harvest) =>
  Math.max(0, Math.min(100, harvest.best + harvest.pollution + harvest.traffic + harvest.dearLand));

export function harvestsOf(
  city: City,
  rules: Rules,
  layout: Layout,
  life: Omit<Life, "harvests">,
  due?: Due,
): Harvests {
  const { farms, net } = layout;
  const { pollution } = life.surroundings;
  const { traffic, dear, pollution: dirt } = rules.farms;
  const share = new Float32Array(SIZE);
  return {
    farms: farms.map((farm) => {
      const tiles = farm.parts.flatMap(tilesOf);
      if (due && !due.farms.has(farm)) {
        for (const i of tiles) share[i] = due.turns.harvest[farm.tiles[0]!]!;
        return null;
      }
      const harvest: Harvest = { best: 100, pollution: 0, traffic: 0, dearLand: 0 };
      for (const i of tiles) {
        let busiest = 0;
        around(i, traffic.reach, (tile) => {
          if (city.use[tile] === Use.Road) busiest = Math.max(busiest, loadAt(net, tile));
        });
        harvest.pollution -= (pollution[i]! * dirt) / tiles.length;
        harvest.traffic -= ((busiest / 1000) * traffic.each) / tiles.length;
        // The value it moves to, because new farm land starts with one that says nothing yet.
        const value = valueOf(rules, valueParts(city, rules, layout, life, i));
        harvest.dearLand -= (Math.max(0, value - dear.cheap) * dear.each) / tiles.length;
      }
      for (const i of tiles) share[i] = percentOf(harvest) / 100;
      return harvest;
    }),
    share,
  };
}

/** Farmers take on or give up a farm as a whole. */
export function farm(
  city: City,
  rules: Rules,
  { farms }: Layout,
  { harvests }: Life,
  turns?: Turns,
) {
  const kept: Turns["harvest"] = {};
  farms.forEach(({ tiles, units, door }, n) => {
    const harvest = harvests.farms[n];
    kept[tiles[0]!] = harvest ? percentOf(harvest) / 100 : turns!.harvest[tiles[0]!]!;
    if (!harvest) return;
    const isWorked = tiles.some((i) => city.level[i]);
    const least = isWorked ? rules.farms.stops : rules.farms.starts;
    const level = units && door >= 0 && percentOf(harvest) >= least ? 1 : 0;
    for (const i of tiles) city.level[i] = level;
  });
  if (turns) turns.harvest = kept;
}
