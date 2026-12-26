// One plausible way to win each scenario, for tests and for measuring the balance. The game itself never uses it.

import {
  HEIGHT,
  PRICES,
  SCENARIO_RULES,
  STEPS_IN_MONTH,
  STEPS_IN_YEAR,
  TICKS_IN_STEP,
  WIDTH,
} from "../../balance";
import { build, planBuild, type Tool, toolSide } from "../build";
import {
  at,
  type City,
  CIVIC_TILES,
  hasRail,
  hasRoad,
  hasWire,
  SIZE,
  Tile,
  xOf,
  yOf,
  type Zone,
  ZONE_TILES,
} from "../city";
import { tick } from "../tick";
import { type ScenarioId, startScenario } from ".";

/** Acts at the start of each month. */
type Player = (city: City, month: number) => void;
type Civic = Exclude<Tool, "road" | "rail" | "wire" | Zone | "bulldoze">;

/** Plays until it is decided. Without a player, nobody lifts a finger. */
export function play(id: ScenarioId, player: Player = () => {}, watch: Player = () => {}): City {
  const city = startScenario(id);
  const months = (SCENARIO_RULES[id].years * STEPS_IN_YEAR) / STEPS_IN_MONTH + 1;
  for (let month = 0; month < months && !city.outcome; month++) {
    player(city, month);
    for (let n = 0; n < STEPS_IN_MONTH * TICKS_IN_STEP; n++) tick(city);
    watch(city, month + 1);
  }
  return city;
}

const drag = (city: City, tool: Tool, from: number, to = from) =>
  build(city, planBuild(city, tool, from, to));
/** The tile to point at for a building whose top left is `i`. */
const pointAt = (tool: Civic, i: number) => i + Math.floor((toolSide(tool) - 1) / 2) * (WIDTH + 1);

/** Builds it on the free place closest to x, y. */
function nearest(city: City, tool: Civic, x: number, y: number): boolean {
  const side = toolSide(tool);
  const spots: number[] = [];
  for (let i = 0; i < SIZE; i++)
    if (xOf(i) <= WIDTH - side && yOf(i) <= HEIGHT - side) spots.push(i);
  const far = (i: number) => Math.hypot(xOf(i) - x, yOf(i) - y);
  const spot = spots
    .sort((a, b) => far(a) - far(b))
    .find((i) => !planBuild(city, tool, pointAt(tool, i), pointAt(tool, i)).problem);
  return spot !== undefined && drag(city, tool, pointAt(tool, spot));
}

/** Clears a square and builds on it. */
function replace(city: City, tool: Civic, x: number, y: number) {
  const last = toolSide(tool) - 1;
  if (city.funds < PRICES[tool] * 1.2) return false;
  drag(city, "bulldoze", at(x, y), at(x + last, y + last));
  return drag(city, tool, pointAt(tool, at(x, y)));
}

/** Rebuilds what was lost since it first looked: streets and wires, then buildings, then lots. */
function rebuilder(): (city: City) => void {
  let tiles: Uint8Array | undefined;
  let plot: Uint16Array | undefined;
  return (city) => {
    if (!tiles || !plot) {
      [tiles, plot] = [city.tiles.slice(), city.plot.slice()];
      return;
    }
    const lost = [...tiles.keys()].filter(
      (i) =>
        tiles![i]! >= Tile.Road &&
        city.tiles[i] !== tiles![i] &&
        city.tiles[i]! <= Tile.Rubble &&
        ![i - 1, i + 1, i - WIDTH, i + WIDTH].some((next) => city.tiles[next] === Tile.Fire),
    );
    for (const i of lost) {
      if (hasRoad(tiles[i]!)) drag(city, "road", i);
      if (hasRail(tiles[i]!)) drag(city, "rail", i);
      if (hasWire(tiles[i]!)) drag(city, "wire", i);
    }
    for (const [name, tile] of Object.entries(CIVIC_TILES))
      if (name in PRICES)
        for (const i of lost)
          if (tiles[i] === tile && plot[i] === i)
            drag(city, name as Civic, pointAt(name as Civic, i));
    for (const [name, tile] of Object.entries(ZONE_TILES))
      for (const i of lost) if (tiles[i] === tile) drag(city, name as Zone, i);
  };
}

/** Lays out blocks of 6x6 lots in the fields, a street at a time, with what is wanted most. */
function builder([x0, y0]: readonly [number, number], across: number, down: number): Player {
  const BLOCK = 7;
  let used = 0;
  const street = (city: City, from: number, to: number) => {
    drag(city, "bulldoze", from, to);
    drag(city, "road", from, to);
  };
  return (city) => {
    if (city.funds < 1_500 || used >= across * down) return;
    const share = (zone: Zone) => {
      const lots = [...city.tiles.keys()].filter((i) => city.tiles[i] === ZONE_TILES[zone]);
      return lots.filter((i) => !city.level[city.plot[i]!]).length / (lots.length || 1);
    };
    const wanted = (["homes", "shops", "works"] as const)
      .filter((zone) => city.demand[zone] > 0 && share(zone) < 0.3)
      .sort((a, b) => city.demand[b] - city.demand[a])[0];
    if (!wanted) return;
    const [x, y] = [x0 + (used % across) * BLOCK, y0 + Math.floor(used / across) * BLOCK];
    used++;
    for (const side of [0, BLOCK]) {
      street(city, at(x, y + side), at(x + BLOCK, y + side));
      street(city, at(x + side, y), at(x + side, y + BLOCK));
    }
    drag(city, "wire", at(x + 3, y - 3), at(x + 3, y + 1));
    drag(city, "wire", at(x - 1, y + 3), at(x + 1, y + 3));
    drag(city, wanted, at(x + 1, y + 1), at(x + BLOCK - 1, y + BLOCK - 1));
  };
}

/** Builds each of these near a place, as soon as there is money and, if asked, a need for it. */
function shopper(
  list: [tool: Civic, x: number, y: number, when?: (city: City) => boolean][],
): Player {
  const left = [...list];
  return (city) => {
    // A copy, as what is built comes off the list.
    for (const each of left.slice()) {
      const [tool, x, y, when] = each;
      if (city.funds < PRICES[tool] * 1.1 || (when && !when(city))) continue;
      if (nearest(city, tool, x, y)) left.splice(left.indexOf(each), 1);
    }
  };
}

const short = (city: City) => city.power.used > city.power.made * 0.9;

export const PLAYERS: Record<ScenarioId, () => Player> = {
  // Streets and lots, wherever people want them.
  drowsyHollow() {
    const grow = builder([57, 64], 7, 4);
    const shop = shopper([
      ["coal", 91, 53, short],
      ["police", 64, 60, (city) => city.people > 10_000],
      ["stadium", 90, 60, (city) => city.needs.stadium],
      ["seaport", 53, 62, (city) => city.needs.seaport],
    ]);
    return (city, month) => {
      shop(city, month);
      // Homes stop growing without a stadium, so the price of one is never spent on anything else.
      const kept = city.tiles.includes(Tile.Stadium) ? 0 : PRICES.stadium;
      if (!short(city) && city.funds > kept + 1_500) grow(city, month);
    };
  },
  // Power from a new place first, then fire stations, then the rest.
  shaleRidge() {
    const rebuild = rebuilder();
    return (city, month) => {
      rebuild(city);
      if (month !== 1) return;
      nearest(city, "coal", 50, 3);
      drag(city, "wire", at(52, 6), at(52, 12));
      for (const [x, y] of [
        [40, 22],
        [66, 28],
        [28, 40],
      ] as const)
        nearest(city, "fire", x, y);
    };
  },
  // Rebuild after each flood, and sell more by river.
  threeWeirs() {
    const rebuild = rebuilder();
    const shop = shopper([["seaport", 70, 78, (city) => city.needs.seaport]]);
    return (city, month) => {
      rebuild(city);
      shop(city, month);
    };
  },
  // Rails instead of the streets in the middle.
  cartwheel: () => (city, month) => {
    if (month !== 0) return;
    for (let i = 0; i < SIZE; i++) {
      const far = Math.max(Math.abs(xOf(i) - 88), Math.abs(yOf(i) - 58));
      if (city.tiles[i] !== Tile.Road || far > 15) continue;
      drag(city, "bulldoze", i);
      drag(city, "rail", i);
    }
  },
  // Repairs, police, and parks where the smoke is.
  portBarbel() {
    const rebuild = rebuilder();
    const shop = shopper([
      ["police", 80, 84],
      ["police", 50, 68],
      ["police", 96, 78],
      ["fire", 60, 74],
    ]);
    return (city, month) => {
      rebuild(city);
      shop(city, month);
    };
  },
  // Police in every row of streets, then what the city has outgrown.
  boltham: () => (city, month) => {
    if (month === 0)
      for (const [x, y] of [
        [20, 65],
        [44, 75],
        [20, 80],
        [38, 80],
        [40, 65],
      ] as const)
        replace(city, "police", x, y);
    if (month === 1) nearest(city, "seaport", 56, 80);
    if (month > 1 && city.needs.stadium) nearest(city, "stadium", 12, 66);
  },
  // Light first, from somewhere the ground is still clean.
  everlight() {
    const rebuild = rebuilder();
    return (city, month) => {
      rebuild(city);
      if (month !== 1) return;
      for (const x of [88, 92]) drag(city, "coal", pointAt("coal", at(x, 37)));
      drag(city, "wire", at(89, 41), at(89, 46));
      drag(city, "wire", at(88, 90), at(92, 90));
    };
  },
  // Half the road money, and no pay for stations that a town this size can do without.
  pennywhistle: () => (city) => {
    city.taxRate = 7;
    city.funding = { roads: 50, police: 0, fire: 0 };
  },
};
