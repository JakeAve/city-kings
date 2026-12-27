import type { Rules } from "../balance";
import type { Trade } from "./business";
import { type City, HEIGHT, SIZE, Track, Use, WIDTH, xOf, yOf } from "./city";
import { spread } from "./fields";
import { waysOut } from "./roads";
import type { Surroundings } from "./surroundings";
import { sizeOf } from "./trips";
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

/** People come for beaches, heritage sites and stadiums, and buy something in the Shops around those. Adds them to `shoppers`. */
export function visit(
  city: City,
  rules: Rules,
  { streets, scenery }: Layout,
  { pollution }: Surroundings,
  { stadium, runway }: Record<"stadium" | "runway", Trade>,
  stadiums: readonly { tiles: readonly number[]; serves: number }[],
  shoppers: Float32Array,
): Visitors {
  const { beach, heritage, seats, reach, by } = rules.business.visitors;
  const pull = new Float32Array(SIZE);
  const sums = { beaches: 0, heritage: 0, stadiums: 0 };
  const add = (kind: keyof typeof sums, i: number, n: number) => {
    pull[i]! += n;
    sums[kind] += n;
  };
  let can = waysOut(city, rules).reduce((sum, { jobs }) => sum + jobs * by.road, 0);
  can += Math.max(0, runway.can - runway.served) * by.flight;
  for (let i = 0; i < SIZE; i++) {
    if (city.use[i] === Use.Park && scenery.water[i])
      add("beaches", i, beach.each * Math.max(0, 1 - pollution[i]! / beach.pollution));
    if (city.heritage[i]) add("heritage", i, heritage * city.heritage[i]!);
    const isEdge = xOf(i) % (WIDTH - 1) === 0 || yOf(i) % (HEIGHT - 1) === 0;
    if (isEdge && city.track[i] === Track.Rail) can += by.rail;
  }
  // Only seats that the city's own people leave free.
  const free = 1 - stadium.served / Math.max(1, stadium.can);
  for (const { tiles, serves } of stadiums)
    for (const i of tiles) add("stadiums", i, (serves * free * seats) / tiles.length);

  const wants = sums.beaches + sums.heritage + sums.stadiums;
  const come = Math.min(wants, can);
  if (come) {
    const jobs = new Float32Array(SIZE);
    for (const i of streets.lots) if (city.use[i] === Use.Shops) jobs[i] = sizeOf(city, rules, i);
    // Both ways with the same distances, so that every visitor is counted once. Near Shops get more.
    const near = spread(jobs, reach);
    const each = pull.map((n, i) => (near[i] ? (n * come) / wants / near[i]! : 0));
    spread(each, reach).forEach((n, i) => (shoppers[i]! += n));
  }
  return { wants, for: sums, can, come };
}
