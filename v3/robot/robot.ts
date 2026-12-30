// A simple player. It lays a grid of streets with blocks of 6 by 6 tiles between them, and fills it outward from the middle.
// It only has a `Seat`: the map, prices, and what the city says about itself.

import {
  type Action,
  type At,
  type BuildingType,
  HEIGHT,
  type LotUse,
  type Report,
  ROAD_KINDS,
  WIDTH,
} from "../src/sim";
import { PLOTS, type Thing } from "../bench/pen";
import type { Seat } from "./game";
import type { Habits } from "./habits";

/** Streets are this far apart, and the grid starts this far from the edge, so no street runs along it. */
const [BLOCK, EDGE] = [7, 4];
const INNER = BLOCK - 1;
const blocksIn = (length: number) => Math.floor((length - 1 - 2 * EDGE) / BLOCK);

/** It marks more land when people fill this part of what the homes can hold, or after so many months without growth. */
const [FULL, PATIENCE, GROWTH] = [0.45, 6, 1.03] as const;
/** With more people than this without work, it adds jobs and not homes. */
const TOO_JOBLESS = 0.12;
/** One who plans ahead has this much spare power and water, and always keeps this much money, or so many months of loss. */
const [SPARE, SPARE_SHARE, KEEPS, KEEPS_MONTHS] = [15, 0.15, 1_000, 24] as const;
/** One who doesn't acts when this many lots wait for the same thing. */
const LOUD = 20;
/** A plant may cost this part of the money, and make this much power beyond what the city uses twice over. */
const [PLANT_SHARE, PLANT_AHEAD] = [0.6, 700] as const;
/** It saves up for a plant whose power is this many times cheaper than what it can pay now. */
const WORTH_SAVING = 2;
/** Taxes go up a point while they hold back fewer lots than the first, and down while they hold back more than the second. */
const [TAX_UP, TAX_DOWN] = [0.12, 0.25] as const;
/** Stations: from this many people, one more for so many blocks of homes that none reaches, or half of them, or where one serves too many. */
const [STATIONS_FROM, BLOCKS_UNREACHED, OVERFULL] = [800, 8, 1.4] as const;
/** A station goes into a block for services only if that is this near to where it is needed, in blocks. */
const NEAR = 2;
/** What the city must still earn a month after paying for something new. */
const STILL_EARNS = 5;
/** A block needs this much land and this many street tiles. A side with more water than `GAP` gets no bridge. */
const [LEAST_LAND, LEAST_STREET, GAP] = [0.7, 12, 2] as const;
const [LONGEST_BRIDGE, WORKS_APART] = [28, 2] as const;
/** Months between looks at the streets, at the taxes, and between bus routes. */
const [LOOK_AT_STREETS, LOOK_AT_TAXES, LOOK_AT_BUSES] = [6, 3, 6] as const;
/** Buses come when more people without a car than this find no work. */
const STUCK = 0.25;
/** The city must earn this many times what a bus route costs. */
const BUS_SHARE = 10;
const MOST_PROJECTS = 12;
/** Blocks it adds when nothing grew for a while. */
const WHEN_STUCK = 3;
/** A town smaller than this is left to settle, whatever its numbers say. */
const SETTLED = 1_000;

/** It looks at the land of this many free blocks before it marks one for offices. */
const LOOKS = 12;

type Use = LotUse | "service";
interface Block {
  x: number;
  y: number;
  land: number;
}
type Line = { from: At; to: At; tiles: number[] };
export type Outcome = "built" | "nothing wanted" | "no money" | "no room";

const key = (x: number, y: number) => y * WIDTH + x;
const apart = (a: Block, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const corner = ({ x, y }: Block): At => [EDGE + x * BLOCK, EDGE + y * BLOCK];

/** Gives a function that plays one turn. Call it once a month. */
export function robot(seat: Seat, habits: Habits): (now: Report) => Outcome {
  const { rules } = seat;
  const used = new Map<Block, Use>();
  /** Every street tile it has laid. They are all joined. */
  const streets = new Set<number>();
  /** Those that carry power and water. */
  const paved = new Set<number>();
  const lines: Line[] = [];
  const blocks: Block[] = [];
  for (let y = 0; y < blocksIn(HEIGHT); y++)
    for (let x = 0; x < blocksIn(WIDTH); x++) {
      const block = { x, y, land: 0 };
      const [left, top] = corner(block);
      for (let n = 0; n < INNER ** 2; n++)
        if (!seat.isWater(left + 1 + (n % INNER), top + 1 + Math.floor(n / INNER))) block.land++;
      blocks.push(block);
    }
  const isGood = (block: Block) => block.land >= LEAST_LAND * INNER ** 2;
  const good = blocks.filter(isGood);
  /** The place with the most good land around it, and the side where Works have room. */
  const room = (at: { x: number; y: number }) => good.filter((b) => apart(b, at) < BLOCK).length;
  const middle = good.toSorted(
    (a, b) =>
      room(b) - room(a) ||
      apart(a, { x: blocksIn(WIDTH) / 2, y: blocksIn(HEIGHT) / 2 }) -
        apart(b, { x: blocksIn(WIDTH) / 2, y: blocksIn(HEIGHT) / 2 }),
  )[0]!;
  const sides = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ].map(([x, y]) => ({ x: middle.x + x! * WORKS_APART, y: middle.y + y! * WORKS_APART }));
  const worksMiddle = habits.tidy ? sides.sort((a, b) => room(b) - room(a))[0]! : middle;

  let funds = 0;
  let isShort = false;
  let isSaving = false;
  /** The last search for a place by the water found none. */
  let noShore = false;
  const holds = { homes: 0, shops: 0, offices: 0, works: 0 };
  let taxStep = 0;
  let month = 0;
  let [bestPeople, bestMonth] = [0, 0];
  let waysOut = 0;
  let keeps = 0;
  const busLanes = new Set<string>();

  function act(action: Action): boolean {
    const answer = seat.act(action);
    if (answer.ok) funds -= answer.price;
    return answer.ok;
  }
  /** Whether it can pay and still keep what it wants to keep. Remembers if it couldn't. */
  function canPay(price: number): boolean {
    const can = funds - price >= keeps;
    isShort ||= !can;
    return can;
  }

  // ---- Streets

  const line = (from: At, to: At): Line => {
    const tiles: number[] = [];
    for (let y = from[1]; y <= to[1]; y++)
      for (let x = from[0]; x <= to[0]; x++) tiles.push(key(x, y));
    return { from, to, tiles };
  };
  const isWet = (tile: number) => seat.isWater(tile % WIDTH, Math.floor(tile / WIDTH));
  /** The streets around a block. Where a side is mostly water, only its pieces on land. */
  function sidesOf(block: Block): Line[] {
    const [x, y] = corner(block);
    const [right, bottom] = [x + BLOCK, y + BLOCK];
    return [
      line([x, y], [right, y]),
      line([x, bottom], [right, bottom]),
      line([x, y], [x, bottom]),
      line([right, y], [right, bottom]),
    ].flatMap((side) => {
      const wet = side.tiles.filter(isWet).length;
      // A refused street has no price. One that ends in the water is refused.
      if (!wet || (wet <= GAP && seat.quote(roadFor(side)).price)) return [side];
      const pieces: number[][] = [[]];
      for (const tile of side.tiles)
        if (isWet(tile)) pieces.push([]);
        else pieces.at(-1)!.push(tile);
      const at = (tile: number): At => [tile % WIDTH, Math.floor(tile / WIDTH)];
      return pieces
        .filter((piece) => piece.length > 1)
        .map((piece) => line(at(piece[0]!), at(piece.at(-1)!)));
    });
  }
  /** Those of the sides that join the streets there are, or each other. */
  function joined(sides: Line[]): Line[] {
    const known = new Set(streets);
    const found: Line[] = [];
    let waiting = sides;
    if (!known.size) for (const tile of sides[0]?.tiles ?? []) known.add(tile);
    for (;;) {
      const next = waiting.filter(({ tiles }) => tiles.some((tile) => known.has(tile)));
      if (!next.length) return found;
      waiting = waiting.filter((each) => !next.includes(each));
      found.push(...next);
      for (const { tiles } of next) for (const tile of tiles) known.add(tile);
    }
  }
  const roadFor = ({ from, to }: Line, kind = habits.road): Action => ({
    do: "road",
    kind,
    from,
    to,
  });
  /** The cheapest road, from its usual one up, that reaches over the water of this line. */
  const kindOver = (over: Line) =>
    ROAD_KINDS.slice(ROAD_KINDS.indexOf(habits.road)).find(
      (kind) => seat.quote(roadFor(over, kind)).price,
    );
  function pave(sides: Line[], kind = habits.road) {
    for (const side of sides) {
      if (side.tiles.every((tile) => streets.has(tile)) || !act(roadFor(side, kind))) continue;
      for (const tile of side.tiles) {
        if (kind !== "dirt") paved.add(tile);
        streets.add(tile);
      }
      lines.push(side);
    }
  }
  const priceOf = (actions: Action[]) =>
    actions.reduce((sum, action) => sum + seat.quote(action).price, 0);

  /** A straight street over the water from the city to a block nothing joins yet. */
  function bridgeTo(block: Block): Line | null {
    const [x, y] = corner(block);
    for (const [cornerX, cornerY] of [
      [x, y],
      [x + BLOCK, y],
      [x, y + BLOCK],
      [x + BLOCK, y + BLOCK],
    ] as const) {
      if (seat.isWater(cornerX, cornerY)) continue;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const)
        for (let n = 1; n <= LONGEST_BRIDGE; n++) {
          const [a, b] = [cornerX + dx * n, cornerY + dy * n];
          if (a < 0 || b < 0 || a >= WIDTH || b >= HEIGHT) break;
          if (!streets.has(key(a, b))) continue;
          const over =
            dx + dy > 0 ? line([cornerX, cornerY], [a, b]) : line([a, b], [cornerX, cornerY]);
          if (kindOver(over)) return over;
          break;
        }
    }
    return null;
  }

  // ---- Land

  const interior = (block: Block): { from: At; to: At } => {
    const [x, y] = corner(block);
    return { from: [x + 1, y + 1], to: [x + INNER, y + INNER] };
  };
  const top = (use: LotUse) => {
    const { land } = rules;
    return land.holds[use === "offices" ? "shops" : use][land[habits.density[use]].top]!;
  };
  function actionsFor(block: Block, use: Use): Action[] {
    if (use === "service") return [];
    const all = interior(block);
    const actions: Action[] = [];
    if (use === "homes" && habits.parks) {
      // Two columns in the middle, where the way to the street is longest.
      const [x, y] = [all.from[0] + 2, all.from[1] + 3 - Math.ceil(habits.parks / 4)];
      const rows = Math.ceil(habits.parks / 2);
      actions.push({ do: "park", from: [x, y], to: [x + 1, y + rows - 1] });
    }
    return [...actions, { do: "zone", use, density: habits.density[use], ...all }];
  }

  /** Takes the nearest free block that joins the city. Over water if there is none. False without money or room. */
  function take(use: Use, goal: { x: number; y: number }): Block | null {
    const free = good.filter((b) => !used.has(b)).sort((a, b) => apart(a, goal) - apart(b, goal));
    let sides: Line[] = [];
    let block = free.find((b) => {
      sides = joined(sidesOf(b));
      return sides.reduce((sum, side) => sum + side.tiles.length, 0) >= LEAST_STREET;
    });
    if (!block) {
      let bridge: Line | null = null;
      block = free.find((b) => (bridge = bridgeTo(b)));
      if (!block || !bridge) return null;
      const kind = kindOver(bridge);
      if (!kind || !canPay(seat.quote(roadFor(bridge, kind)).price)) return null;
      pave([bridge], kind);
      sides = joined(sidesOf(block));
      if (!sides.length) return null;
    }
    const actions = actionsFor(block, use);
    if (!canPay(priceOf([...sides.map((side) => roadFor(side)), ...actions]))) return null;
    pave(sides);
    used.set(block, use);
    for (const action of actions) act(action);
    if (use !== "service") {
      const parks = use === "homes" ? habits.parks : 0;
      holds[use] += Math.max(0, block.land - parks) * top(use);
    }
    return block;
  }

  /** Side, price and upkeep of a building, or of the land for one runway or pier. */
  function needs(type: Thing): { size: number; price: number; upkeep: number } {
    if (type !== "runway" && type !== "pier") return rules.buildings[type];
    const { do: zone, size } = PLOTS[type];
    const { price, upkeep } = rules.land[zone];
    return { size, price: price * size ** 2, upkeep: upkeep * size ** 2 };
  }

  /** Puts a building into a block for services, or beside the water, or into a new block. */
  function place(type: Thing, goal: { x: number; y: number }): boolean {
    const { size, price } = needs(type);
    const plan = ([x, y]: At): Action =>
      type === "runway" || type === "pier"
        ? { do: PLOTS[type].do, from: [x, y], to: [x + size - 1, y + size - 1] }
        : { do: "build", type, at: [x, y] };
    if (!canPay(price)) return false;
    /** A pump that no paved street passes gives water to nobody. `more` are streets it would pave. */
    const isByStreet = ([x, y]: At, more: Set<number>) => {
      const { reach } = rules.water;
      for (let b = y - reach; b < y + size + reach; b++)
        for (let a = x - reach; a < x + size + reach; a++) {
          const tile = key(a, b);
          if (paved.has(tile) || more.has(tile)) return true;
        }
      return false;
    };
    const spotIn = (block: Block, more = new Set<number>()): At | null => {
      const [x, y] = interior(block).from;
      for (let n = 0; n < (BLOCK - size) ** 2; n++) {
        const at: At = [x + (n % (BLOCK - size)), y + Math.floor(n / (BLOCK - size))];
        const { ok, price: asked, fits } = seat.quote(plan(at));
        // Marked land leaves out what isn't free, and may be too small.
        if (!ok || asked !== price || !/^\d|^$/.test(fits ?? "")) continue;
        // The price tag of a pump says when pollution takes some of its water.
        if (type === "pump" && (fits?.includes(" of ") || !isByStreet(at, more))) continue;
        return at;
      }
      return null;
    };
    const near = (a: Block, b: Block) => apart(a, goal) - apart(b, goal);
    const mustBeNear = type in rules.cover;
    const open = blocks
      .filter((b) => (used.has(b) ? used.get(b) === "service" : type === "pump" && !isGood(b)))
      .filter((b) => !mustBeNear || apart(b, goal) <= NEAR)
      .sort(near);
    for (const block of open) {
      const at = spotIn(block);
      if (at) return act(plan(at));
    }
    if (type === "pump" || type === "pier") {
      // Water needs a paved street all the way.
      const kind = type === "pump" && habits.road === "dirt" ? "unpainted" : habits.road;
      let sides: Line[] = [];
      let at: At | null = null;
      const shore = good
        .filter((b) => !used.has(b))
        .sort(near)
        .find((b) => {
          sides = joined(sidesOf(b));
          const tiles = sides.flatMap((side) => side.tiles);
          if (type === "pump" && !tiles.some((tile) => paved.has(tile))) return false;
          at = spotIn(b, new Set(tiles.filter((tile) => !streets.has(tile))));
          return at !== null;
        });
      noShore = !shore;
      if (!shore || !at) return false;
      if (!canPay(price + priceOf(sides.map((side) => roadFor(side, kind))))) return false;
      used.set(shore, "service");
      pave(sides, kind);
      return act(plan(at));
    }
    const block = take("service", goal);
    const at = block && spotIn(block);
    return at ? act(plan(at)) : false;
  }

  // ---- What the city asks for

  function powerAndWater(now: Report) {
    for (const need of ["power", "water"] as const) {
      const { makes, uses } = now[need];
      const waiting = now.heldBack[need] ?? 0;
      const isLow = habits.plansAhead ? makes - uses < SPARE + makes * SPARE_SHARE : waiting > LOUD;
      if (!isLow || (need === "water" && !waiting && now.people < STATIONS_FROM)) continue;
      if (need === "water") {
        // A tower where there is no shore for a pump, not for want of money.
        noShore = false;
        if (!place("pump", middle) && noShore) place("tower", middle);
      } else {
        const most = uses * 2 + PLANT_AHEAD;
        const made = (type: BuildingType) =>
          rules.power.makes[type as keyof typeof rules.power.makes];
        const fitting = habits.plants.filter((type) => made(type) <= most);
        const plant =
          fitting.findLast((type) => rules.buildings[type].price < funds * PLANT_SHARE) ??
          habits.plants[0]!;
        const each = (type: BuildingType) => rules.buildings[type].price / made(type);
        const next = fitting.find(
          (type) => rules.buildings[type].price > rules.buildings[plant].price,
        );
        // A much better plant is worth waiting for, unless lots are waiting already. Until then it marks no land.
        isSaving =
          habits.plansAhead &&
          now.people > SETTLED &&
          waiting < LOUD &&
          !!next &&
          each(next) * WORTH_SAVING < each(plant);
        if (!isSaving) place(plant, worksMiddle);
      }
    }
  }

  /** Police and fire stations where many blocks of homes are out of reach, or where one serves too many. */
  function stations(now: Report) {
    if (now.people < STATIONS_FROM) return;
    for (const kind of ["police", "fire"] as const) {
      // Only tall buildings need fire cover, and the city says when it is missing. Crime above `even` lowers land value.
      const isAsked =
        kind === "fire" ? (now.heldBack.fire ?? 0) > LOUD : now.crime > rules.crime.even;
      if (!habits[kind] || !isAsked) continue;
      const mine = now.stations.filter(({ building }) => building.type.startsWith(kind));
      const type =
        now.people < rules.cover[`${kind}1`].serves ? (`${kind}1` as const) : (`${kind}2` as const);
      const upkeep = rules.buildings[type].upkeep / 12;
      if (now.budget.net < upkeep + STILL_EARNS) continue;
      const homes = [...used].filter(([, use]) => use === "homes").map(([block]) => block);
      const unreached = homes.filter((block) => {
        const [x, y] = corner(block).map((n) => n + BLOCK / 2) as [number, number];
        return !mine.some(
          ({ building, reach }) => Math.hypot(building.x - x, building.y - y) < reach,
        );
      });
      const isUnreached =
        unreached.length > 0 && unreached.length >= Math.min(BLOCKS_UNREACHED, homes.length / 2);
      const full = mine.filter(({ people, serves }) => people > serves * OVERFULL);
      // Those that share people were built for this, so all of them together have to be too full.
      const isFull =
        full.length > 0 && now.people > mine.reduce((sum, each) => sum + each.serves, 0) * OVERFULL;
      if (!isUnreached && !isFull) continue;
      const crowded = full.sort((a, b) => b.people - a.people)[0]?.building;
      const goal = isUnreached
        ? {
            x: unreached.reduce((sum, b) => sum + b.x, 0) / unreached.length,
            y: unreached.reduce((sum, b) => sum + b.y, 0) / unreached.length,
          }
        : { x: (crowded!.x - EDGE) / BLOCK, y: (crowded!.y - EDGE) / BLOCK };
      place(type, goal);
    }
  }

  function businesses(now: Report) {
    for (const [type, each] of Object.entries(habits.businesses) as [Thing, number][]) {
      const kind = type.startsWith("stadium") ? "stadium" : (type as "runway" | "pier");
      const { serves } = rules.business.sizes[type as keyof typeof rules.business.sizes];
      const has = now.businesses[kind].can / serves;
      const upkeep = needs(type).upkeep / 12;
      if (now.people >= each * (has + 1) && now.budget.net > upkeep + STILL_EARNS)
        place(type, kind === "stadium" ? middle : worksMiddle);
    }
  }

  function setTaxes(now: Report) {
    if (month % LOOK_AT_TAXES || now.people < SETTLED) return;
    const lots = Object.values(now.heldBack).reduce((sum, n) => sum + n, 0);
    const share = (now.heldBack.desire ?? 0) / Math.max(1, lots);
    const next = share < TAX_UP ? taxStep + 1 : share > TAX_DOWN ? taxStep - 1 : taxStep;
    const step = Math.max(-habits.taxSteps, Math.min(habits.taxSteps, next));
    if (step === taxStep) return;
    taxStep = step;
    const rates = Object.fromEntries(
      Object.entries(habits.taxes).map(([who, rate]) => [who, rate + step]),
    );
    act({ do: "taxes", rates });
  }

  /** Looks at its streets one by one, as a person would click them, and widens the full ones. */
  function widen(now: Report) {
    if (month % LOOK_AT_STREETS || !now.roads.full) return;
    for (const each of lines) {
      const half = each.tiles[Math.floor(each.tiles.length / 2)]!;
      const { road } = seat.explain(half % WIDTH, Math.floor(half / WIDTH));
      if (!road || road.traffic <= road.room) continue;
      // Lots can't use a highway, so an avenue is as wide as it gets.
      if (road.kind === "avenue") continue;
      const action: Action = { do: "road", kind: "avenue", from: each.from, to: each.to };
      if (canPay(seat.quote(action).price)) act(action);
    }
  }

  /** One bus route along a street that crosses the city, the busiest part first. */
  function addBus(now: Report) {
    if (month % LOOK_AT_BUSES || now.withoutCar.jobless < STUCK) return;
    const lanes = [...Array(blocksIn(WIDTH) + blocksIn(HEIGHT) + 2).keys()].map((n) =>
      n <= blocksIn(HEIGHT) ? { down: false, at: n } : { down: true, at: n - blocksIn(HEIGHT) - 1 },
    );
    const lane = lanes
      .filter(({ down, at }) => !busLanes.has(`${down}${at}`))
      .sort(
        (a, b) =>
          Math.abs(a.at - (a.down ? middle.x : middle.y)) -
          Math.abs(b.at - (b.down ? middle.x : middle.y)),
      )[0];
    if (!lane) return;
    const fixed = EDGE + lane.at * BLOCK;
    const length = lane.down ? HEIGHT : WIDTH;
    const tileOf = (n: number): At => (lane.down ? [fixed, n] : [n, fixed]);
    let from = -1;
    let isWaiting = false;
    for (let n = 0; n <= length; n++) {
      const isStreet = n < length && streets.has(key(...tileOf(n)));
      if (isStreet && from < 0) from = n;
      if (isStreet || from < 0) continue;
      const action: Action = { do: "bus", from: tileOf(from), to: tileOf(n - 1) };
      if (seat.quote(action).asks === "fare") act({ do: "fare", dollars: rules.money.fare });
      const { price, upkeep } = seat.quote(action);
      const isLong = n - from > BLOCK;
      const canRun = now.budget.net > upkeep * BUS_SHARE && canPay(price);
      if (isLong && !(canRun && act(action))) isWaiting = true;
      from = -1;
    }
    if (!isWaiting) busLanes.add(`${lane.down}${lane.at}`);
  }

  /** A street straight out of the map, from the end of one it has. */
  function leaveTown() {
    if (waysOut >= habits.waysOut) return;
    const open: Line[] = [];
    for (const tile of streets) {
      const [x, y] = [tile % WIDTH, Math.floor(tile / WIDTH)];
      if ((y - EDGE) % BLOCK === 0) open.push(line([0, y], [x, y]), line([x, y], [WIDTH - 1, y]));
      if ((x - EDGE) % BLOCK === 0) open.push(line([x, 0], [x, y]), line([x, y], [x, HEIGHT - 1]));
    }
    const way = open
      .filter(({ tiles }) => tiles.filter((tile) => !streets.has(tile)).length > 0)
      .map((each) => ({ each, quote: seat.quote(roadFor(each)) }))
      .filter(({ quote }) => quote.ok)
      .sort((a, b) => a.quote.price - b.quote.price)[0];
    if (!way || !canPay(way.quote.price) || !act(roadFor(way.each))) return;
    for (const tile of way.each.tiles) streets.add(tile);
    lines.push(way.each);
    waysOut++;
  }

  function nextUse(now: Report): LotUse {
    const { mix } = habits;
    const works = holds.works + holds.offices;
    const has = { ...holds, works };
    const least = (uses: (keyof typeof mix)[]) =>
      uses.reduce((a, b) => (has[b] / mix[b] < has[a] / mix[a] ? b : a));
    const isJobless = now.people > SETTLED && now.jobless > TOO_JOBLESS;
    const use = least(isJobless ? ["shops", "works"] : ["homes", "shops", "works"]);
    // More offices only while people fill those it has: the city has work in them for few of its people.
    const wantsOffices =
      use === "works" &&
      now.people > SETTLED &&
      holds.offices < works * habits.offices &&
      now.filled.offices >= holds.offices * FULL;
    return wantsOffices ? "offices" : use;
  }
  const goalFor = (use: LotUse) => (use === "works" ? worksMiddle : middle);
  /** The free block near the middle with the best land, if an office would open there. */
  function officeBlock(): Block | null {
    // Free land has no value yet, so it goes by the lots next to it, without the points that only homes get.
    const valueOf = (block: Block) => {
      const next = [...used.keys()].filter((b) => apart(b, block) === 1);
      const values = next.flatMap((b) => {
        const { lot } = seat.explain(...interior(b).from);
        if (!lot) return [];
        const { quiet, commute, shopping } = lot.valueParts;
        return [lot.landValue - quiet - commute - shopping];
      });
      return values.reduce((sum, n) => sum + n, 0) / Math.max(1, values.length);
    };
    const { needs, officeLand } = rules.growth;
    const least = needs.offices[1]! - officeLand[habits.density.offices];
    const [best] = good
      .filter((b) => !used.has(b))
      .sort((a, b) => apart(a, middle) - apart(b, middle))
      .slice(0, LOOKS)
      .map((block) => ({ block, value: valueOf(block) }))
      .sort((a, b) => b.value - a.value);
    return best && best.value >= least ? best.block : null;
  }

  function begin() {
    act({ do: "taxes", rates: habits.taxes });
    for (const use of ["homes", "shops", "works", "homes"] as const) take(use, goalFor(use));
  }

  return (now) => {
    funds = now.funds;
    isShort = isSaving = false;
    keeps = habits.plansAhead ? Math.max(KEEPS, -now.budget.net * KEEPS_MONTHS) : 0;
    if (!month) begin();
    if (now.people > bestPeople * GROWTH) [bestPeople, bestMonth] = [now.people, month];
    setTaxes(now);
    powerAndWater(now);
    stations(now);
    businesses(now);
    if (habits.widens) widen(now);
    if (habits.buses) addBus(now);
    if (habits.road === "dirt" && (now.heldBack.betterRoad ?? 0) > LOUD) repave();
    leaveTown();
    let outcome: Outcome = "nothing wanted";
    isShort = false;
    const isStuck = month - bestMonth >= PATIENCE;
    if (month && isStuck) bestMonth = month;
    if (isSaving) outcome = "no money";
    for (let n = 0; month && !isSaving && n < MOST_PROJECTS; n++) {
      if (now.people < holds.homes * FULL && !(isStuck && n < WHEN_STUCK)) break;
      const wanted = nextUse(now);
      const office = wanted === "offices" ? officeBlock() : null;
      const use = wanted === "offices" && !office ? "works" : wanted;
      if (!take(use, office ?? goalFor(use))) {
        if (!n) outcome = isShort ? "no money" : "no room";
        break;
      }
      outcome = "built";
    }
    month++;
    return outcome;
  };

  /** Dirt becomes a real street, a few at a time, once people ask for it. */
  function repave() {
    for (const { from, to } of lines) {
      const action: Action = { do: "road", kind: "road", from, to };
      const quote = seat.quote(action);
      if (quote.ok && canPay(quote.price) && act(action))
        for (const tile of line(from, to).tiles) paved.add(tile);
    }
  }
}
