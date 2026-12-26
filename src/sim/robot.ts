// A simple player, for tests and for measuring the balance. The game itself never uses it.
// It lays a grid of roads with blocks of 6x6 between them, and fills them outward from the middle with what is wanted,
// with Works together on the east side and nothing to live in next to them.

import {
  CAPS,
  HEIGHT,
  LOT_UNITS,
  TOP_LEVEL,
  PRICES,
  SIDES,
  TICKS_IN_STEP,
  STEPS_IN_MONTH,
  WIDTH,
} from "../balance";
import { census } from "./census";
import type { City, Zone } from "./city";
import { at, CIVIC_TILES, isBuilding, newCity, place, put, Tile, ZONE_TILES } from "./city";
import { CAP_LIFTS, ZONES } from "./demand";
import { forecast } from "./money";
import { tick, wake } from "./tick";

const BLOCK = 7;
const INNER = BLOCK - 1;
const ACROSS = Math.floor((WIDTH - 1) / BLOCK);
const DOWN = Math.floor((HEIGHT - 1) / BLOCK);
export type Block = readonly [x: number, y: number];
const MIDDLE: Block = [Math.floor(ACROSS / 2), Math.floor(DOWN / 2)];

const WORKS_MIDDLE: Block = [MIDDLE[0] + 2, MIDDLE[1]];

const BLOCKS: Block[] = Array.from({ length: ACROSS * DOWN }, (_, n): Block => [
  n % ACROSS,
  Math.floor(n / ACROSS),
]);
const apart = (a: Block, b: Block) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Roads around a block, with a wire over each side. With `rail`, every second street running east is a railway. */
export function pave(
  city: City,
  [bx, by]: Block,
  options: { wires?: boolean; rail?: boolean } = {},
) {
  const [x0, y0] = [bx * BLOCK, by * BLOCK];
  for (let n = 0; n <= BLOCK; n++)
    for (const [x, y] of [
      [x0 + n, y0],
      [x0 + n, y0 + BLOCK],
      [x0, y0 + n],
      [x0 + BLOCK, y0 + n],
    ] as const) {
      if (city.tiles[at(x, y)] !== Tile.Empty) continue;
      const wired = options.wires !== false && n === BLOCK >> 1;
      const rail = options.rail && y % (BLOCK * 2) === 0;
      if (rail) put(city, at(x, y), wired ? Tile.RailWire : x % BLOCK ? Tile.Rail : Tile.RoadRail);
      else put(city, at(x, y), wired ? Tile.RoadWire : Tile.Road);
      city.funds -= PRICES[rail ? "rail" : "road"] + (wired ? PRICES.wire : 0);
    }
}

/** Zones a part of a block, or all of it. */
export function zone(city: City, [bx, by]: Block, kind: Zone, from = 0, columns = INNER) {
  for (let y = 1; y <= INNER; y++)
    for (let x = 1 + from; x <= from + columns; x++) {
      put(city, at(bx * BLOCK + x, by * BLOCK + y), ZONE_TILES[kind]);
      city.funds -= PRICES[kind];
    }
}

type Bought = "police" | "fire" | "coal" | "nuclear" | "stadium" | "seaport" | "airport";
/** Puts buildings side by side into a block, and parks in what is left. */
export function civic(city: City, [bx, by]: Block, kinds: Bought[]) {
  let x = bx * BLOCK + 1;
  for (const kind of kinds) {
    place(city, at(x, by * BLOCK + 1), CIVIC_TILES[kind], SIDES[kind]);
    city.funds -= PRICES[kind];
    x += SIDES[kind];
  }
  for (let y = 1; y <= INNER; y++)
    for (let dx = 1; dx <= INNER; dx++) {
      const i = at(bx * BLOCK + dx, by * BLOCK + y);
      if (isBuilding(city.tiles[i]!)) continue;
      put(city, i, Tile.Park);
      city.funds -= PRICES.park;
    }
}

export function run(city: City, months: number) {
  for (let n = 0; n < months * STEPS_IN_MONTH * TICKS_IN_STEP; n++) tick(city);
}

/** The research's worked town: 8 patches of Homes, 2 of Shops, 2 of Works, one coal plant and a police station. */
export function smallTown(options: { wires?: boolean; roads?: boolean; seed?: number } = {}): City {
  const { wires = true, roads = true, seed = 1 } = options;
  const city = newCity("Smallville", seed);
  city.disasters = false;
  const [homes, jobs, more, plant, police] = [
    [8, 7],
    [9, 7],
    [8, 6],
    [10, 7],
    [9, 6],
  ] as const;
  if (roads) for (const block of [homes, jobs, more, plant, police]) pave(city, block, { wires });
  zone(city, homes, "homes");
  zone(city, more, "homes");
  zone(city, jobs, "shops", 0, 3);
  zone(city, jobs, "works", 3, 3);
  civic(city, plant, ["coal"]);
  civic(city, police, ["police"]);
  wake(city);
  return city;
}

/** What the robot keeps in hand, the share of power it leaves spare, and how many blocks share a police and fire station. */
const [RESERVE, SPARE_POWER, BLOCKS_PER_STATION] = [500, 0.9, 14];
/** The tax while the city is wanted, and while it isn't. */
const [HIGH_TAX, LOW_TAX] = [9, 7];
/** It zones more of a kind once the lots it has hold this share of what they could. */
const FULL = 0.4;
/** It starts to save for a stadium and the like at this share of the cap. */
const SAVE_FROM = 0.5;

type Use = Bought | Zone | "stations" | "parks";

/** Plays one city, a month at a time. */
export function robot(city: City, options: { rail?: boolean } = {}) {
  const used = new Map<Block, Use>();
  let stations = 0;
  /** Paves and returns the best free block that touches the city, for this use. */
  function take(use: Use): Block | undefined {
    const dirty = use === "works" || use === "coal" || use === "seaport" || use === "airport";
    const clean = use === "homes" || use === "shops";
    const goal = dirty ? WORKS_MIDDLE : MIDDLE;
    const best = BLOCKS.filter(
      (b) =>
        !used.has(b) &&
        (!used.size || [...used.keys()].some((u) => apart(u, b) === 1)) &&
        ![...used].some(
          ([u, what]) =>
            apart(u, b) < 2 &&
            ((clean && what === "works") || (dirty && (what === "homes" || what === "shops"))),
        ),
    ).sort((a, b) => apart(a, goal) - apart(b, goal))[0];
    if (!best) return;
    used.set(best, use);
    pave(city, best, options);
    return best;
  }
  /** Money it won't zone with: a year's upkeep, and the big building it will need soon. */
  function savings() {
    const upkeep = Object.values(forecast(city).full).reduce((sum, n) => sum + n, 0);
    const soon = ZONES.filter(
      (z) => city.count[z] > CAPS[z] * SAVE_FROM && ![...used.values()].includes(CAP_LIFTS[z]),
    );
    return upkeep + Math.max(0, ...soon.map((z) => PRICES[CAP_LIFTS[z]]));
  }
  const canPay = (cost: number, kept = 0) =>
    city.funds >= cost + kept + RESERVE + INNER ** 2 * PRICES.park + BLOCK * 4 * PRICES.road;
  /** False if there is no money or no room. */
  function buy(kinds: Bought[]) {
    if (!canPay(kinds.reduce((sum, kind) => sum + PRICES[kind], 0))) return false;
    const block = take(kinds.length > 1 ? "stations" : kinds[0]!);
    if (block) civic(city, block, kinds);
    return block !== undefined;
  }

  function build() {
    while (used.size < BLOCKS.length) {
      const { power, needs } = city;
      if (power.used + INNER ** 2 > power.made * SPARE_POWER) {
        if (!buy(["nuclear"]) && !buy(["coal"])) return;
      } else if (needs.stadium || needs.airport || needs.seaport) {
        if (!buy([needs.stadium ? "stadium" : needs.seaport ? "seaport" : "airport"])) return;
      } else if (used.size > (stations + 0.5) * BLOCKS_PER_STATION) {
        if (!buy(["police", "fire"])) return;
        stations++;
      } else {
        const { units, lots } = census(city);
        const isFull = (z: Zone) => units[z] >= lots[z] * LOT_UNITS[z][TOP_LEVEL] * FULL;
        const kind = ZONES.filter((z) => city.demand[z] > 0 && isFull(z)).sort(
          (a, b) => city.demand[b] - city.demand[a],
        )[0];
        if (!kind || !canPay(INNER ** 2 * PRICES[kind], savings())) return;
        const block = take(kind);
        if (block) zone(city, block, kind);
        else {
          // Works are in the way, so parks go between.
          const between = take("parks");
          if (!between) return;
          civic(city, between, []);
        }
      }
      wake(city);
    }
  }
  return (months: number) => {
    for (let n = 0; n < months; n++) {
      city.taxRate =
        Object.values(city.demand).reduce((sum, d) => sum + d, 0) > 0 ? HIGH_TAX : LOW_TAX;
      city.autoBudget = true;
      city.funding = { roads: 100, police: 100, fire: 100 };
      build();
      run(city, 1);
    }
  };
}

/** One line about a city, for a measuring script. */
export function describe(city: City) {
  const { homes, shops, works } = city.count;
  const demand = ZONES.map((z) => city.demand[z].toFixed(2)).join(" / ");
  const { lots } = census(city);
  return {
    year: city.years.length,
    people: city.people,
    funds: city.funds,
    "R/C/I": [homes, shops, works].map((n) => n.toFixed(1)).join(" / "),
    lots: [lots.homes, lots.shops, lots.works].join(" / "),
    demand,
    tax: city.lastBudget?.tax,
    score: city.report?.score,
  };
}
