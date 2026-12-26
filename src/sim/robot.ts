// Simple players, for tests and for measuring the balance. The game itself never uses them.
// They lay a grid of streets with blocks of 6x6 between them and fill it outward from the middle with what is wanted,
// with the same tools and prices as a person.

import {
  CAPS,
  CLEARING_PRICE,
  HEIGHT,
  LOT_UNITS,
  PRICES,
  SIDES,
  STEPS_IN_MONTH,
  TICKS_IN_STEP,
  TOP_LEVEL,
  WIDTH,
} from "../balance";
import { build, planBuild, type Tool } from "./build";
import { census } from "./census";
import type { City, Zone } from "./city";
import {
  at,
  CIVIC_TILES,
  conducts,
  Ground,
  isZone,
  newCity,
  stepOf,
  Tile,
  ZONE_TILES,
} from "./city";
import { CAP_LIFTS, ZONES } from "./demand";
import { averages } from "./fields";
import { forecast } from "./money";
import { spreadPower } from "./power";
import { tick, wake } from "./tick";

const BLOCK = 7;
const INNER = BLOCK - 1;
const ACROSS = Math.floor((WIDTH - 1) / BLOCK);
const DOWN = Math.floor((HEIGHT - 1) / BLOCK);
export type Block = readonly [x: number, y: number];

const BLOCKS: Block[] = Array.from({ length: ACROSS * DOWN }, (_, n): Block => [
  n % ACROSS,
  Math.floor(n / ACROSS),
]);
const apart = (a: Block, b: Block) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const corner = ([x, y]: Block) => at(x * BLOCK, y * BLOCK);
/** The tiles between a block's streets. */
const inner = (block: Block) =>
  Array.from(
    { length: INNER ** 2 },
    (_, n) => corner(block) + at(1 + (n % INNER), 1 + Math.floor(n / INNER)),
  );

/** The middle row and column between the streets. Together they carry power from each side to the others. */
const isCross = (i: number) => [i % WIDTH, Math.floor(i / WIDTH)].some((n) => n % BLOCK === 3);

const drag = (city: City, tool: Tool, from: number, to = from) =>
  build(city, planBuild(city, tool, from, to));
const isLand = (city: City, i: number) => city.ground[i] === Ground.Land;

/**
 * Streets around a block, with a wire over each side. With `rail`, every second street running east is a railway.
 * Over water it builds a bridge where that is allowed. What is there already costs nothing.
 */
export function pave(city: City, block: Block, options: { wires?: boolean; rail?: boolean } = {}) {
  const start = corner(block);
  for (const [from, step] of [
    [start, 1],
    [start + BLOCK * WIDTH, 1],
    [start, WIDTH],
    [start + BLOCK, WIDTH],
  ] as const) {
    const rail = options.rail && step === 1 && (from / WIDTH) % (BLOCK * 2) < 1;
    const street = Array.from({ length: BLOCK + 1 }, (_, n) => from + n * step);
    if (!drag(city, rail ? "rail" : "road", from, street[BLOCK]))
      for (const i of street) if (isLand(city, i)) drag(city, rail ? "rail" : "road", i);
    if (options.wires === false) continue;
    const side = step === 1 ? WIDTH : 1;
    const spot = [3, 2, 4, 1, 5].find((n) =>
      [-side, 0, side].every((off) => {
        const i = street[n]! + off;
        return i < 0 || i >= city.tiles.length || isLand(city, i);
      }),
    );
    if (spot) drag(city, "wire", street[spot]!);
  }
}

/** Zones a part of a block, or all of it. */
export function zone(city: City, block: Block, kind: Zone, from = 0, columns = INNER) {
  const first = corner(block) + at(1 + from, 1);
  drag(city, kind, first, first + at(columns - 1, INNER - 1));
}

type Bought = "police" | "fire" | "coal" | "nuclear" | "stadium" | "seaport" | "airport";
/** The tile to point at for a building whose top left is `i`. */
const pointAt = (kind: Bought, i: number) => i + Math.floor((SIDES[kind] - 1) / 2) * (WIDTH + 1);
/** Puts buildings side by side into a block, and parks in what is left. */
export function civic(city: City, block: Block, kinds: Bought[]) {
  let first = corner(block) + at(1, 1);
  for (const kind of kinds) {
    if (city.tiles[first] !== CIVIC_TILES[kind]) drag(city, kind, pointAt(kind, first));
    first += SIDES[kind];
  }
  // A building that is still to come, or to come back, needs its place.
  if (kinds.some((kind) => !inner(block).some((i) => city.tiles[i] === CIVIC_TILES[kind]))) return;
  for (const i of inner(block)) {
    if (!isLand(city, i)) continue;
    if (city.funds >= PARKS_FROM) drag(city, "park", i);
    // Wires will do for now, to carry power from street to street.
    else if (isCross(i)) drag(city, "wire", i);
  }
}

/** Parks fill the space around a building only while there is this much money. */
const PARKS_FROM = 3_000;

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

export type Habits = {
  /** Every second street running east is a railway. */
  rail?: boolean;
  /** Police and fire stations. */
  police?: boolean;
  fire?: boolean;
  /** A small park in every block of Homes and Shops. */
  parks?: boolean;
  /** Rebuilds what is lost. */
  repairs?: boolean;
  /** Stadium, seaport and airport, and money saved for them. */
  saves?: boolean;
  /** Homes and Works don't touch. */
  tidy?: boolean;
  /** Always this tax, in place of one that follows demand. */
  tax?: number;
  /** Percent of the money that roads and rail ask for. */
  roads?: number;
};
/** Looks after everything. */
export const CAREFUL: Habits = {
  rail: true,
  police: true,
  fire: true,
  parks: true,
  repairs: true,
  saves: true,
  tidy: true,
};
/** Only zones, roads and power. */
export const CARELESS: Habits = {};
export const GREEDY: Habits = { ...CAREFUL, tax: 20 };

/** What it keeps in hand, the share of power it leaves spare, and how many blocks share a police or fire station. */
const [RESERVE, SPARE_POWER, BLOCKS_PER_STATION] = [[500, 300, 100], 0.9, 12] as const;
/** What it adds to the tax rate that neither draws people nor keeps them away, while the city is wanted. */
const [NEUTRAL_TAX, EXTRA_TAX] = [7, 2];
/** It zones more of a kind once the lots it has hold this share of what they could. */
const FULL = 0.45;
/** The fewest lots worth starting a block for. `repair` fills in the rest. */
const FEWEST = 11;
/** It starts to save for a stadium and the like at this share of the cap. */
const SAVE_FROM = 0.9;
/** It leaves a block alone if less of it than this is land. */
const LEAST_LAND = 0.7;
/** How many blocks a bridge may span. */
const LEAP = 3;
const PARK_SIDE = 2;
/** A city this big keeps money for bad days. */
const SAVES_FROM = 10_000;
/** It looks for damage every quarter. */
const REPAIR_STEPS = 3 * STEPS_IN_MONTH;
/** Rail costs twice as much, so a small town does without. */
const RAIL_FROM = 5_000;
/** It starts where the most blocks are closer than this. */
const ROOM = 5;

/** `jobs` is half Shops and half Works, for a start. */
type Use = Bought | Zone | "jobs" | "stations" | "parks";
const DIRTY: Use[] = ["works", "coal", "seaport", "airport"];

/** Plays one city, a month at a time. Call `wake` first, and `makeLand` before that for land that isn't flat. */
export function robot(city: City, habits: Habits = { ...CAREFUL }) {
  const used = new Map<Block, Use>();
  const fits = new Set(
    BLOCKS.filter((b) => inner(b).filter((i) => isLand(city, i)).length >= LEAST_LAND * INNER ** 2),
  );
  const [middle, toWorks] = startOf(fits);
  const along = (n: number) =>
    BLOCKS.find((b) => apart(b, [middle[0] + n * toWorks, middle[1]]) === 0)!;
  const worksMiddle: Block = [middle[0] + 3 * toWorks, middle[1]];

  const paveNow = (block: Block) =>
    pave(city, block, { rail: habits.rail && city.people > RAIL_FROM });
  function lay(block: Block, use: Use) {
    paveNow(block);
    if (use === "stations") {
      const kinds = (["police", "fire"] as const).filter((kind) => habits[kind]);
      return civic(city, block, kinds);
    }
    if (use === "parks") return civic(city, block, []);
    if (use === "seaport") return;
    if (use === "jobs") {
      const half = INNER / 2;
      zone(city, block, "shops", toWorks > 0 ? 0 : half, half);
      return zone(city, block, "works", toWorks > 0 ? half : 0, half);
    }
    if (use !== "homes" && use !== "shops" && use !== "works") return civic(city, block, [use]);
    if (habits.parks && use !== "works")
      for (let n = 0; n < PARK_SIDE ** 2; n++) {
        const i = corner(block) + at(1 + (n % PARK_SIDE), 1 + Math.floor(n / PARK_SIDE));
        if (city.tiles[i] !== Tile.Park && isLand(city, i)) drag(city, "park", i);
      }
    // A poor city starts with a cross, which carries power from street to street, and fills in the rest later.
    if (city.funds > INNER ** 2 * (PRICES[use] + CLEARING_PRICE)) return zone(city, block, use);
    const lots = inner(block).sort((a, b) => Number(isCross(b)) - Number(isCross(a)));
    for (const i of lots) if (city.tiles[i] !== ZONE_TILES[use]) drag(city, use, i);
  }

  const isNext = (b: Block) => BLOCKS.some((u) => used.has(u) && apart(u, b) === 1);
  /** Lays and returns the best free block that touches the city, for this use. */
  function take(use: Use): Block | undefined {
    const goal = DIRTY.includes(use) ? worksMiddle : middle;
    const clash = (a: Use, b: Use) =>
      (a === "homes" && DIRTY.includes(b)) || (b === "homes" && DIRTY.includes(a));
    const free = [...fits]
      .filter(
        (b) =>
          !used.has(b) &&
          (!habits.tidy || ![...used].some(([u, what]) => apart(u, b) < 2 && clash(use, what))),
      )
      .sort((a, b) => apart(a, goal) - apart(b, goal));
    const best = free.find(isNext) ?? free.find(bridgeTo);
    if (!best) return;
    used.set(best, use);
    lay(best, use);
    return best;
  }
  /** Reaches a block over the water, by a bridge with a wire beside it. */
  function bridgeTo(block: Block): boolean {
    for (const [dx, dy, step] of [
      [1, 0, 1],
      [-1, 0, 1],
      [0, 1, WIDTH],
      [0, -1, WIDTH],
    ] as const)
      for (let n = 2; n <= LEAP; n++) {
        const from = [...used.keys()].find(
          (u) => u[0] === block[0] + dx * n && u[1] === block[1] + dy * n,
        );
        if (!from) continue;
        const first = dx + dy > 0 ? block : from;
        const last = dx + dy > 0 ? from : block;
        const across = step === 1 ? WIDTH : 1;
        for (const street of [0, BLOCK]) {
          const [a, b] = [corner(first) + BLOCK * step, corner(last)].map(
            (i) => i + street * across,
          );
          const road = planBuild(city, "road", a!, b!);
          if (road.problem) continue;
          for (const side of [1, 2, 3, 4, 5, 6]) {
            const wire = planBuild(
              city,
              "wire",
              corner(first) + INNER * step + side * across,
              corner(last) + step + side * across,
            );
            if (wire.problem || wire.cost + road.cost > city.funds) continue;
            return build(city, road) && build(city, wire);
          }
        }
      }
    return false;
  }

  /** Money it won't zone with: next January's loss, and the big building it will need soon. */
  function savings() {
    if (!habits.saves) return 0;
    const { full, tax } = forecast(city);
    const loss = Math.max(0, Object.values(full).reduce((sum, n) => sum + n, 0) - tax);
    const soon = ZONES.filter(
      (z) => city.count[z] > CAPS[z] * SAVE_FROM && !city.tiles.includes(CIVIC_TILES[CAP_LIFTS[z]]),
    );
    return loss + Math.max(0, ...soon.map((z) => PRICES[CAP_LIFTS[z]]));
  }
  /** A city that has something to lose keeps enough for a new power plant, unless it can't grow without a big building. */
  const reserve = () =>
    habits.saves &&
    city.people > SAVES_FROM &&
    !Object.values(city.needs).includes(true) &&
    city.power.used < city.power.made * SPARE_POWER
      ? PRICES.coal
      : RESERVE[city.difficulty];
  const canPay = (cost: number, kept = 0) =>
    city.funds >= cost + Math.max(kept, reserve()) + BLOCK * 3 * PRICES.road;
  /** False if there is no money or no room. */
  function buy(use: Use, kinds: Bought[]) {
    if (!canPay(kinds.reduce((sum, kind) => sum + PRICES[kind], 0))) return false;
    return use === "seaport" ? buildPort() : take(use) !== undefined;
  }
  /** On the free shore closest to the works. It needs no road or power. */
  function buildPort() {
    const far = (i: number) =>
      Math.hypot((i % WIDTH) / BLOCK - worksMiddle[0], i / WIDTH / BLOCK - worksMiddle[1]);
    const spot = BLOCKS.filter((b) => !used.has(b))
      .flatMap((b) =>
        inner(b).filter((i) => (i % WIDTH) % BLOCK < 4 && i / WIDTH / BLOCK - b[1] < 4 / BLOCK),
      )
      .sort((a, b) => far(a) - far(b))
      .find(
        (i) => !planBuild(city, "seaport", pointAt("seaport", i), pointAt("seaport", i)).problem,
      );
    if (spot === undefined) return false;
    fits.delete(BLOCKS.find((b) => inner(b).includes(spot))!);
    return drag(city, "seaport", pointAt("seaport", spot));
  }

  /** Homes, then jobs, then the power plant, side by side. */
  function start() {
    for (const [n, use] of (["homes", "jobs", "coal"] as const).entries()) {
      used.set(along(n), use);
      lay(along(n), use);
    }
    spreadPower(city);
  }

  function grow() {
    if (!used.size) start();
    while (used.size < fits.size) {
      const { power } = city;
      // The city checks its needs once a month, and this may just have built one.
      const needs = (big: "stadium" | "seaport" | "airport") =>
        habits.saves && city.needs[big] && !city.tiles.includes(CIVIC_TILES[big]);
      const stations = [...used.values()].filter((use) => use === "stations").length;
      const kinds = (["police", "fire"] as const).filter((kind) => habits[kind]);
      if (power.used + INNER ** 2 > power.made * SPARE_POWER) {
        if (!(power.made && buy("nuclear", ["nuclear"])) && !buy("coal", ["coal"])) return;
      } else if (needs("stadium")) {
        if (!buy("stadium", ["stadium"])) return;
      } else if (needs("seaport") && canPlacePort) {
        if (!canPay(PRICES.seaport)) return;
        canPlacePort = buy("seaport", ["seaport"]);
      } else if (needs("airport")) {
        if (!buy("airport", ["airport"])) return;
      } else if (kinds.length && used.size > (stations + 0.5) * BLOCKS_PER_STATION) {
        if (!buy("stations", kinds)) return;
      } else {
        const { units, lots } = census(city);
        const isFull = (z: Zone) => units[z] >= lots[z] * LOT_UNITS[z][TOP_LEVEL] * FULL;
        const kind = ZONES.filter((z) => city.demand[z] > 0 && isFull(z)).sort(
          (a, b) => city.demand[b] - city.demand[a],
        )[0];
        if (!kind || !canPay(FEWEST * PRICES[kind], savings())) return;
        if (take(kind)) continue;
        // Works are in the way of Homes, so stations or parks go between.
        if (stations || !kinds.length || !buy("stations", kinds)) if (!take("parks")) return;
      }
      spreadPower(city);
    }
  }
  let canPlacePort = true;

  const isLost = (i: number) =>
    isLand(city, i) && (city.tiles[i] === Tile.Rubble || city.tiles[i] === Tile.Empty);
  /** Builds again what a block has lost, once nothing burns there. */
  function repair() {
    // Streets and wires first, as they are cheap and the rest is no use without them.
    for (const block of used.keys()) if (street(block).some(isLost)) paveNow(block);
    const isZoned = (use: Use) => use in ZONE_TILES || use === "jobs";
    const order = [...used].sort((a, b) => Number(isZoned(b[1])) - Number(isZoned(a[1])));
    for (const [block, use] of order) {
      const tiles = [...inner(block), ...street(block)].filter((i) => isLand(city, i));
      if (tiles.some((i) => city.tiles[i] === Tile.Fire || city.tiles[i] === Tile.Flood)) continue;
      if (tiles.some(isLost)) lay(block, use);
    }
  }
  return (months: number) => {
    for (let n = 0; n < months; n++) {
      const wanted = ZONES.reduce((sum, z) => sum + city.demand[z], 0) > 0;
      city.taxRate = habits.tax ?? NEUTRAL_TAX + (wanted ? EXTRA_TAX : 0);
      city.autoBudget = true;
      // Stations wait when there is no money, so that there is some for repairs.
      const forStations = habits.repairs && city.funds < RESERVE[2] ? 0 : 100;
      city.funding = { roads: habits.roads ?? 100, police: forStations, fire: forStations };
      if (habits.repairs && stepOf(city) % REPAIR_STEPS === 0) repair();
      grow();
      run(city, 1);
    }
  };
}

const street = (block: Block) =>
  Array.from({ length: BLOCK + 1 }, (_, n) => [
    corner(block) + n,
    corner(block) + n + BLOCK * WIDTH,
    corner(block) + n * WIDTH,
    corner(block) + n * WIDTH + BLOCK,
  ]).flat();

/** The block with the most others close to it and two free on one side, and which side that is: 1 for east, -1 for west. */
function startOf(fits: Set<Block>): [Block, number] {
  const room = (b: Block) =>
    [...fits].filter((other) => apart(b, other) < ROOM).length -
    apart(b, [ACROSS / 2, DOWN / 2]) / ACROSS;
  const isFree = ([x, y]: Block) => [...fits].some((b) => b[0] === x && b[1] === y);
  return [1, -1]
    .flatMap((side) =>
      [...fits]
        .filter(([x, y]) => isFree([x + side, y]) && isFree([x + 2 * side, y]))
        .map((b): [Block, number] => [b, side]),
    )
    .sort((a, b) => room(b[0]) - room(a[0]))[0]!;
}

/** One line about a city, for a measuring script. */
export function describe(city: City) {
  const { homes, shops, works } = city.count;
  const { lots, units } = census(city);
  const { landValue, crime, pollution, traffic } = averages(city);
  const share = (z: Zone) =>
    Math.round((units[z] / (lots[z] * LOT_UNITS[z][TOP_LEVEL] || 1)) * 100);
  let [empty, twos, threes, dark] = [0, 0, 0, 0];
  city.tiles.forEach((tile, i) => {
    if (city.plot[i] !== i || !conducts(tile)) return;
    if (isZone(tile)) {
      if (!city.level[i]) empty++;
      if (city.side[i] === 2) twos++;
      if (city.side[i] === 3) threes++;
      if (!city.powered[i]) dark++;
    }
  });
  return {
    year: city.years.length,
    people: city.people,
    funds: city.funds,
    "R/C/I": [homes, shops, works].map(Math.round).join("/"),
    lots: [lots.homes, lots.shops, lots.works].join("/"),
    "full %": ZONES.map(share).join("/"),
    "empty %": Math.round((empty / (lots.homes + lots.shops + lots.works || 1)) * 100),
    dark,
    "2x2": twos,
    "3x3": threes,
    demand: ZONES.map((z) => city.demand[z].toFixed(1)).join("/"),
    tax: city.lastBudget?.tax,
    spent: city.lastBudget && city.lastBudget.roads + city.lastBudget.police + city.lastBudget.fire,
    score: city.report?.score,
    value: Math.round(landValue),
    crime: Math.round(crime),
    dirt: Math.round(pollution),
    cars: Math.round(traffic),
  };
}
