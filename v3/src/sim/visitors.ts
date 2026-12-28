import type { Rules } from "../balance";
import type { Trade } from "./business";
import { type City, HEIGHT, SIZE, Track, Use, WIDTH, xOf, yOf } from "./city";
import { each, spread, wider } from "./fields";
import { waysOut } from "./roads";
import type { Surroundings } from "./surroundings";
import { sizeOf } from "./trips";
import type { Due } from "./turns";
import type { Layout } from "./world";

/** People from elsewhere, a day. */
export interface Visitors {
  /** How many would come, and for what. */
  wants: number;
  for: { beaches: number; heritage: number; stadiums: number };
  /** How many the roads, rails and free flights into the city can bring. */
  can: number;
  come: number;
}

/** A rail that goes straight over the edge of the map, not one along it. */
function leavesByRail(city: City, i: number): boolean {
  const side = xOf(i) % (WIDTH - 1) === 0;
  const end = yOf(i) % (HEIGHT - 1) === 0;
  if (side === end || city.track[i] !== Track.Rail) return false;
  const along = side ? WIDTH : 1;
  return !city.track[i - along] && !city.track[i + along];
}

/** What the map alone says about visitors. */
export interface Arrivals {
  /** Parks by the water, and heritage sites. */
  sights: number[];
  /** Jobs beyond the map that roads lead to, and rails over its edge. */
  roads: number;
  rails: number;
}
export function arrivalsOf(city: City, rules: Rules, layout: Layout): Arrivals {
  if (layout.arrivals) return layout.arrivals;
  const sights: number[] = [];
  let rails = 0;
  for (let i = 0; i < SIZE; i++) {
    if ((city.use[i] === Use.Park && layout.scenery.water[i]) || city.heritage[i]) sights.push(i);
    if (city.track[i] && leavesByRail(city, i)) rails++;
  }
  const roads = waysOut(city, rules).reduce((sum, { jobs }) => sum + jobs, 0);
  return (layout.arrivals = { sights, roads, rails });
}

/** People come for beaches, heritage sites and stadiums, and buy something in the Shops around those. Adds them to `shoppers`, with `due` only where that says. */
export function visit(
  city: City,
  rules: Rules,
  layout: Layout,
  { pollution }: Surroundings,
  { stadium, runway }: Record<"stadium" | "runway", Trade>,
  stadiums: readonly { tiles: readonly number[]; serves: number }[],
  shoppers: Float32Array,
  due?: Due,
): Visitors {
  const { beach, heritage, seats, reach, by } = rules.business.visitors;
  const { streets } = layout;
  const pulls = due?.districts.watched ?? layout.built;
  const jobs = each(wider(pulls, reach), (i) =>
    city.use[i] === Use.Shops && !city.office[i] && streets.door[i]! >= 0
      ? sizeOf(city, rules, i)
      : 0,
  );
  const near = spread(jobs, reach, pulls);
  const pull = new Float32Array(SIZE);
  const sums = { beaches: 0, heritage: 0, stadiums: 0 };
  const add = (kind: keyof typeof sums, i: number, n: number) => {
    // Nobody stays where there is nothing to buy.
    if (!near[i]) return;
    pull[i]! += n;
    sums[kind] += n;
  };
  const { sights, roads, rails } = arrivalsOf(city, rules, layout);
  let can = roads * by.road;
  const { prices } = city;
  // Visitors pay the same price as everyone, so at the highest nobody comes.
  can += Math.max(0, runway.can - runway.served) * by.flight * (1 - prices.runway);
  can += rails * by.rail;
  for (const i of sights)
    if (city.heritage[i]) add("heritage", i, heritage * city.heritage[i]!);
    else add("beaches", i, beach.each * Math.max(0, 1 - pollution[i]! / beach.pollution));
  // Only seats that the city's own people leave free.
  const free = 1 - stadium.served / Math.max(1, stadium.can);
  for (const { tiles, serves } of stadiums)
    for (const i of tiles)
      add("stadiums", i, (serves * free * seats * (1 - prices.stadium)) / tiles.length);

  const wants = sums.beaches + sums.heritage + sums.stadiums;
  const come = Math.min(wants, can);
  if (come) {
    // Both ways with the same distances, so that every visitor is counted once. Near Shops get more.
    const shares = pull.map((n, i) => (n ? (n * come) / wants / near[i]! : 0));
    spread(shares, reach, due?.areas ?? layout.built).forEach((n, i) => (shoppers[i]! += n));
  }
  return { wants, for: sums, can, come };
}
