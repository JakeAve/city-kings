import type { Rules } from "../balance";
import { type At, type City, Ground, isWater, Track, Use, xOf, yOf } from "./city";
import { hasWater } from "./land";
import { area, type Plan, refuse } from "./plan";
import { brokenBridge } from "./roads";
import { count, floodFrom, type Site, sitesOf } from "./sites";
import { ferryTiles } from "./transit";
import { layoutOf } from "./world";

export type Reshape = "dredge" | "fill";

/** Piers that ships get to. Those with something in the way count for a part. */
const harborOf = (rules: Rules, { units, blocked }: Site) =>
  units - blocked * (1 - rules.ships.blocked);

/** What would lose its water, or its bank, if the ground became as in `after`. */
function problemOf(city: City, rules: Rules, after: City): string | null {
  const bridge = brokenBridge(city, rules, after);
  if (bridge !== undefined)
    return `The bridge at ${xOf(bridge)}, ${yOf(bridge)} would lose its bank or be too long`;
  const dry = city.buildings.find(
    (each) => !hasWater(after, rules, each) && hasWater(city, rules, each),
  );
  if (dry)
    return `The ${dry.type === "hydro" ? "dam" : dry.type} at ${dry.x}, ${dry.y} would be left without its water`;
  // The marked land is the same, so the sites are too, in the same order.
  const sites = city.use.includes(Use.Seaport) ? sitesOf(after, rules) : [];
  const port = layoutOf(city).sites.find(
    (site, n) => sites[n] && harborOf(rules, sites[n]) < harborOf(rules, site),
  );
  if (!port) return null;
  const at = port.tiles[0]!;
  return `The seaport at ${xOf(at)}, ${yOf(at)} would lose a pier, or the way of its ships`;
}

/** Digs water out of empty land, or fills open water with land. Tiles with something on them are left out. */
export function planReshape(city: City, rules: Rules, what: Reshape, from: At, to: At): Plan {
  const all = area(from, to);
  if (!all) return refuse("That is off the map");
  const isDredge = what === "dredge";
  const sailed = new Set(isDredge ? [] : city.ferries.flatMap(ferryTiles));
  const tiles = all.filter(
    (i) =>
      isWater(city, i) !== isDredge &&
      city.use[i] === Use.Empty &&
      city.track[i] === Track.None &&
      !city.powerLine[i] &&
      !sailed.has(i),
  );
  if (!tiles.length)
    return refuse(isDredge ? "There is no empty land here" : "There is no open water here");
  const after: City = { ...city, ground: city.ground.slice() };
  for (const i of tiles) after.ground[i] = isDredge ? Ground.Water : Ground.Land;
  const why = problemOf(city, rules, after);
  if (why) return refuse(why);
  const size = isDredge ? floodFrom([tiles[0]!], (i) => isWater(after, i)).length : 0;
  return {
    price: rules.land[what] * tiles.length,
    upkeep: 0,
    why: null,
    fits: isDredge
      ? `Water of ${count(size, "tile")}. Pumps and dams need ${rules.shore.least}`
      : undefined,
    apply: () => city.ground.set(after.ground),
  };
}
