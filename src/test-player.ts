import {
  DAYS_IN_MONTH,
  HOLDS,
  PRICES,
  SIDES,
  STATION_REACH,
  TRAFFIC_NOTICE,
  UNCOVERED_SIZE,
} from "./balance";
import { build, type Tool } from "./build";
import { isIn, STATIONS, ZONES, type Big, type City, type Station, type Zone } from "./city";
import { biggest, landOf, type LandValue } from "./land";
import { priceOf } from "./money";
import { powerOf } from "./power";
import { demand, jamsIn, tick } from "./simulate";
import { around } from "./stations";
import { cityOf } from "./test-city";
import { trafficOf } from "./traffic";

export const people = (city: City) => demand(city).homes.has;

/** Lets months go by, and says when each one ends. */
export function months(city: City, count: number, each = (_month: number) => {}) {
  for (let month = 0; month < count; month++) {
    for (let day = 0; day < DAYS_IN_MONTH; day++) tick(city);
    each(month);
  }
}

export const drag = (city: City, tool: Tool, [left, top, right, bottom]: number[]) =>
  build(city, tool, { left: left!, top: top!, right: right!, bottom: bottom! });

type Stations = "where they help" | "never" | "everywhere";

/** The map is 9 by 9 blocks of 6 by 6 lots, each with a road above it and one to its left. */
const ACROSS = 9;
const STEP = 7;
const BLOCK = 13 * PRICES.road + 36 * PRICES.homes;

/**
 * Someone who starts with an empty 64x64 map. They build a block when what they have is half full, buy a plant when
 * less than an eighth of their power is left, and keep three months of upkeep in hand. Homes and Shops go in the upper
 * six rows of blocks, Works and plants in the lower three. Once the map is full they swap blocks a zone has too many of
 * for one that is short, and add a park to each block of Homes and Shops.
 *
 * `stations` says when they buy one: where it helps at least 60 lots, never, or for any lot at all. `streets` says whether every
 * street leads to the Works or a single one does, and `widen` whether they turn full roads into main roads.
 */
export function careful(
  years: number,
  {
    tax = 10,
    plant = "coal" as Big,
    stations = "where they help" as Stations,
    streets = "joined" as "joined" | "one link",
    widen = false,
  } = {},
) {
  const city = cityOf(...Array<string>(64).fill(".".repeat(64)));
  city.money.tax = tax;
  const columns = (rows: number[]) =>
    Array.from({ length: ACROSS }, (_, col) => rows.map((row) => row * ACROSS + col)).flat();
  // Each column goes from the Works up, so every street leads there. With one link, the row next to them fills last.
  const clean =
    streets === "joined"
      ? columns([5, 4, 3, 2, 1, 0])
      : [...columns([4, 3, 2, 1, 0]), ...columns([5])];
  const dirty = columns([6, 7, 8]);
  /** What each block is for, in the order they were built. */
  const used = new Map<number, Zone | "plants">();
  const built = (zone: Zone) => [...used.values()].filter((each) => each === zone).length;
  /** Where the next plants fit, in blocks already cleared for them. */
  const spots: number[][] = [];
  const corner = (at: number) => [(at % ACROSS) * STEP, Math.floor(at / ACROSS) * STEP] as const;
  const inside = (at: number) => {
    const [col, row] = corner(at);
    return [col + 1, row + 1, col + 6, row + 6];
  };
  const roads = (at: number) => {
    const [col, row] = corner(at);
    drag(city, "road", [col, row, col + 6, row]);
    drag(city, "road", [col, row + 1, col, row + 6]);
  };
  const result = {
    city,
    blocks: 0,
    plants: 0,
    /** The month the first station of each kind went up, and the people there were. */
    first: {} as Partial<Record<Station, { month: number; people: number }>>,
    forMoney: 0,
    forPeople: 0,
    lowest: Infinity,
    full: 0,
  };

  function buyPlant() {
    if (!spots.length) {
      const now = demand(city);
      const spare = [...ZONES].sort(
        (a, b) => now[b].has / now[b].wants - now[a].has / now[a].wants,
      )[0]!;
      const at =
        dirty.shift() ?? clean.pop() ?? [...used].findLast(([, zone]) => zone === spare)![0];
      roads(at);
      drag(city, "bulldoze", inside(at));
      used.set(at, "plants");
      const [left, top] = inside(at) as [number, number];
      const side = SIDES[plant];
      for (let row = top; row + side <= top + 6; row += side)
        for (let col = left; col + side <= left + 6; col += side)
          spots.push([col, row, col + side - 1, row + side - 1]);
    }
    if (!drag(city, plant, spots.shift()!)) throw new Error("No room for a plant");
    result.plants++;
  }

  /** Whether a station would do something for a lot that it doesn't have yet. */
  const helps: Record<Station, (at: number, land: LandValue) => boolean> = {
    fire: (at, { covered, value }) => {
      const zone = city.tiles[at]!;
      if (zone !== "homes" && zone !== "shops") return false;
      return (
        !covered && city.sizes[at]! >= UNCOVERED_SIZE && biggest(zone, value, true) > UNCOVERED_SIZE
      );
    },
    police: (at, { crime, policed, value, calm }) => {
      const zone = city.tiles[at]!;
      if (zone !== "homes" && zone !== "shops") return false;
      if (policed || !crime) return false;
      return stations === "everywhere" || biggest(zone, value, true) < biggest(zone, calm, true);
    },
  };

  /** The station that helps the most lots, if it is enough of them. Their squares go side by side. */
  function nextStation() {
    if (stations === "never") return null;
    const landAt = landOf(city);
    const least = stations === "everywhere" ? 1 : 60;
    for (const [place, kind] of STATIONS.entries()) {
      const lots = city.tiles.flatMap((_, at) => (helps[kind](at, landAt(at)) ? [at] : []));
      const best = [1, 4, 7]
        .flatMap((row) => [1, 4, 7].map((col) => row * ACROSS + col))
        .filter((block) => used.has(block) && used.get(block) !== "plants")
        .map((block) => {
          const [left, top] = corner(block).map((edge) => edge + 1 + place * 4) as [number, number];
          const area = { left, top, right: left + 1, bottom: top + 1 };
          const square = around(city, area, STATION_REACH);
          const count = lots.filter((at) => isIn(square, at % 64, Math.floor(at / 64))).length;
          return { kind, area: [left, top, left + 1, top + 1], count };
        })
        .sort((a, b) => b.count - a.count)[0];
      if (best && best.count >= least) return best;
    }
    return null;
  }

  function plan() {
    const { last } = city.money;
    const reserve = last ? -3 * (last.roads + last.parks + last.power + last.stations) : 0;
    const canPay = (cost: number) => city.money.funds >= cost + reserve;
    if (widen) {
      const traffic = trafficOf(city);
      if (jamsIn(city, landOf(city, traffic), traffic).held >= TRAFFIC_NOTICE)
        for (const [at, full] of traffic.full.entries())
          if (full >= 1 && canPay(PRICES.main)) {
            const [col, row] = [at % 64, Math.floor(at / 64)];
            drag(city, "main", [col, row, col, row]);
          }
    }
    for (let turns = 0; ; turns++) {
      const now = demand(city);
      const { needs, makes } = powerOf(city);
      if (people(city) > 150 && makes - needs < Math.max(30, needs / 8)) {
        if (!canPay(priceOf(city.money, plant))) return result.forMoney++;
        buyPlant();
        continue;
      }
      const station = nextStation();
      if (station) {
        if (!canPay(PRICES[station.kind])) return result.forMoney++;
        drag(city, "bulldoze", station.area);
        if (!drag(city, station.kind, station.area)) throw new Error("No room for a station");
        result.first[station.kind] ??= {
          month: Math.floor(city.day / DAYS_IN_MONTH),
          people: people(city),
        };
        continue;
      }
      const full = (zone: Zone) => built(zone) * 36 * HOLDS[zone][3];
      const [zone] = ZONES.filter(
        (each) =>
          !built(each) || (now[each].has >= full(each) / 2 && now[each].has < now[each].wants),
      ).sort((a, b) => built(a) / HOLDS[a][3] - built(b) / HOLDS[b][3]);
      if (!clean.length && !dirty.length) return improve(canPay);
      if (!zone) return turns || result.forPeople++;
      if (!canPay(BLOCK)) return result.forMoney++;
      const at =
        zone === "works" ? (dirty.shift() ?? clean.pop()!) : (clean.shift() ?? dirty.pop()!);
      roads(at);
      drag(city, zone, inside(at));
      used.set(at, zone);
      result.blocks++;
    }
  }

  /** What to do with a full map: a swap at most twice a year, and parks. */
  function improve(canPay: (cost: number) => boolean) {
    result.full ||= Math.ceil(city.day / DAYS_IN_MONTH);
    const now = demand(city);
    const short = ZONES.find(
      (zone) =>
        now[zone].has < now[zone].wants * 0.97 &&
        now[zone].has > built(zone) * 36 * HOLDS[zone][3] * 0.85,
    );
    const over = ZONES.find(
      (zone) => zone !== short && now[zone].has >= now[zone].wants && built(zone) > 4,
    );
    if (short && over && canPay(BLOCK) && (city.day / DAYS_IN_MONTH) % 6 === 0) {
      const blocks = [...used].filter(([, zone]) => zone === over);
      const [at] = short === "works" ? blocks.at(-1)! : blocks[0]!;
      drag(city, "bulldoze", inside(at));
      drag(city, short, inside(at));
      used.set(at, short);
    }
    for (const [at, zone] of used) {
      const [col, row] = corner(at);
      if ((zone === "homes" || zone === "shops") && canPay(5000))
        drag(city, "park", [col + 3, row + 3, col + 3, row + 3]);
    }
  }

  // Joins the first Homes to the first Works across the row left empty between them.
  drag(city, "road", [0, 35, 0, 42]);
  plan();
  months(city, years * 12, () => {
    result.lowest = Math.min(result.lowest, city.money.funds);
    plan();
  });
  return result;
}
