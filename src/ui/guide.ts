// The first steps of a new city. Each looks at the city itself, so it doesn't matter how or in what order they are done.

import { ROAD_REACH } from "../balance";
import type { Tool } from "../sim/build";
import { Tile, ZONE_TILES, type City } from "../sim/city";
import { ZONES } from "../sim/demand";
import { nearestRoad } from "../sim/traffic";

export type Step = { text: string; hint: string; tool: Tool; done: boolean };

export function firstSteps(city: City): Step[] {
  const { tiles, powered } = city;
  const each = ZONES.map((zone) => ({ zone, tile: ZONE_TILES[zone] }));
  /** Whether some lot of every zone passes. */
  const all = (passes: (i: number) => boolean) =>
    each.every(({ tile }) => tiles.some((at, i) => at === tile && passes(i)));
  return [
    {
      text: "Build a power plant",
      hint: "Coal costs less, but it pollutes. Keep it away from where people will live.",
      tool: "coal",
      done: tiles.includes(Tile.Coal) || tiles.includes(Tile.Nuclear),
    },
    {
      text: "Mark land for Homes, Shops and Works",
      hint: "Drag over the land. People build there by themselves.",
      tool: each.find(({ tile }) => !tiles.includes(tile))?.zone ?? "homes",
      done: all(() => true),
    },
    {
      text: "Join them with roads",
      hint: `Every lot needs a road or rail within ${ROAD_REACH} tiles.`,
      tool: "road",
      done: all((i) => nearestRoad(city, i) !== -1),
    },
    {
      text: "Bring them power",
      hint: "Run a power line from the plant. Buildings and lots that touch pass it on.",
      tool: "wire",
      done: all((i) => powered[i] === 1),
    },
  ];
}
