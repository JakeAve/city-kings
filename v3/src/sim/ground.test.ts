import { expect, test } from "vite-plus/test";
import { QUICK } from "../../bench/quick";
import {
  act,
  type Action,
  type At,
  type City,
  explain,
  Ground,
  newCity,
  pack,
  quote,
  report,
  ROAD_KINDS,
  RULES,
  step,
  tileAt,
  unpack,
} from "./index";

/** A river from north to south, 5 tiles wide from x = 50. */
const RIVER = Array.from({ length: 500 }, (_, n) => tileAt(50 + (n % 5), Math.floor(n / 5)));
const start = (map: "empty" | number[] = RIVER, actions: Action[] = []) => {
  const city = newCity({ name: "Test", seed: 5, map, funds: 1e6, rules: QUICK });
  for (const action of [{ do: "fare", dollars: 0 } as const, ...actions])
    expect(act(city, action)).toMatchObject({ ok: true });
  return city;
};
const dredge = (from: At, to: At): Action => ({ do: "dredge", from, to });
const fill = (from: At, to: At): Action => ({ do: "fill", from, to });
const clear = (from: At, to: At): Action => ({ do: "clear", what: "surface", from, to });
const isWet = (city: City, x: number, y: number) => city.ground[tileAt(x, y)] === Ground.Water;
/** Refused with this reason, by the quote too, and nothing changes. */
function refuses(city: City, action: Action, why: string) {
  const before = pack(city);
  expect(quote(city, action).why).toContain(why);
  expect(act(city, action).ok).toBe(false);
  expect(pack(city)).toBe(before);
}

test("a lake and an island cost what the quote says, are saved, and undo gives the ground back", () => {
  const city = start();
  const before = pack(city);
  for (const [action, price] of [
    [dredge([20, 20], [24, 23]), 20 * RULES.land.dredge],
    [fill([51, 20], [53, 22]), 9 * RULES.land.fill],
  ] as const) {
    expect(quote(city, action)).toMatchObject({ ok: true, price, upkeep: 0 });
    act(city, action);
  }
  expect([isWet(city, 22, 21), isWet(city, 52, 21), isWet(city, 50, 21)]).toEqual([
    true,
    false,
    true,
  ]);
  expect(city.funds).toBe(1e6 - 20 * RULES.land.dredge - 9 * RULES.land.fill);
  expect(pack(unpack(pack(city)))).toBe(pack(city));
  act(city, { do: "undo" });
  act(city, { do: "undo" });
  expect(pack(city)).toBe(before);
});

test.each([dredge([20, 20], [24, 23]), fill([51, 20], [53, 22])])(
  "$do can be undone weeks later",
  (action) => {
    const city = start(RIVER, [action]);
    const { ground } = start(RIVER);
    step(city);
    expect(act(city, { do: "undo" }).ok).toBe(true);
    expect(city.ground).toEqual(ground);
  },
);

test("what stands on land or in water stays, and isn't paid for", () => {
  const city = start(RIVER, [
    { do: "zone", use: "homes", density: "light", from: [20, 20], to: [20, 20] },
    { do: "track", kind: "subway", from: [21, 20], to: [21, 20] },
    { do: "powerLine", from: [22, 20], to: [22, 20] },
    { do: "road", kind: "dirt", from: [23, 20], to: [23, 20] },
    { do: "road", kind: "road", from: [49, 40], to: [55, 40] },
    { do: "powerLine", from: [49, 41], to: [55, 41] },
    { do: "track", kind: "rail", from: [49, 42], to: [55, 42] },
    { do: "ferry", from: [50, 43], to: [54, 43] },
    { do: "build", type: "hydro", at: [50, 44] },
  ]);
  expect(quote(city, dredge([20, 20], [24, 20])).price).toBe(RULES.land.dredge);
  refuses(city, dredge([20, 20], [23, 20]), "no empty land");
  expect(quote(city, fill([50, 40], [54, 47])).price).toBe(4 * RULES.land.fill);
  refuses(city, fill([50, 40], [54, 43]), "no open water");
  refuses(city, dredge([50, 60], [54, 60]), "no empty land");
});

test("new water is like any other: a pump, a dam, a ferry, a bridge and a better view", () => {
  const homes: Action = {
    do: "zone",
    use: "homes",
    density: "light",
    from: [20, 26],
    to: [29, 26],
  };
  const city = start("empty", [{ do: "road", kind: "road", from: [20, 27], to: [29, 27] }, homes]);
  const pump: Action = { do: "build", type: "pump", at: [31, 20] };
  refuses(city, pump, "needs water");
  act(city, dredge([20, 20], [28, 21]));
  refuses(city, pump, `at least ${RULES.shore.least} tiles`);
  const view = () => explain(city, tileAt(24, 26)).lot!.valueParts.water;
  expect(view()).toBe(0);
  expect(quote(city, dredge([20, 22], [28, 24])).fits).toContain("45 tiles");
  act(city, dredge([20, 22], [28, 24]));
  expect(view()).toBeGreaterThan(0);
  for (const action of [
    pump,
    { do: "road", kind: "road", from: [19, 24], to: [29, 24] },
    { do: "ferry", from: [28, 20], to: [28, 22] },
    { do: "build", type: "hydro", at: [20, 20] },
  ] as Action[])
    expect(act(city, action)).toMatchObject({ ok: true });
});

test("new land is like any other: people live on a made island", () => {
  const city = start(RIVER, [
    fill([50, 20], [53, 29]),
    { do: "road", kind: "road", from: [40, 25], to: [53, 25] },
    { do: "zone", use: "homes", density: "light", from: [50, 22], to: [53, 28] },
    { do: "zone", use: "works", density: "light", from: [40, 22], to: [48, 28] },
    { do: "zone", use: "shops", density: "light", from: [40, 29], to: [48, 29] },
    { do: "build", type: "gas", at: [36, 24] },
  ]);
  for (let i = 0; i < 30; i++) step(city);
  expect(report(city).people).toBeGreaterThan(200);
  const levels = [50, 51, 52, 53].map((x) => explain(city, tileAt(x, 24)).lot!.level);
  expect(Math.max(...levels)).toBeGreaterThan(0);
});

test("a bridge keeps its banks and its length, and dredging beside it does no harm", () => {
  // Without land roads the banks are empty land.
  const city = start(RIVER, [{ do: "road", kind: "unpainted", from: [50, 50], to: [54, 50] }]);
  refuses(city, dredge([49, 50], [49, 50]), "The bridge at 50, 50");
  refuses(city, dredge([55, 45], [60, 55]), "The bridge at 50, 50");
  expect(quote(city, dredge([45, 51], [49, 55])).ok).toBe(true);
  // Also where every tile of it has land at both sides.
  const canal = start(
    [51, 52, 53].map((x) => tileAt(x, 50)),
    [{ do: "road", kind: "road", from: [51, 50], to: [53, 50] }],
  );
  refuses(canal, dredge([54, 50], [54, 50]), "The bridge at 51, 50");
  refuses(canal, clear([52, 50], [52, 50]), "from bank to bank");
});

test("a bridge is cleared whole, or not at all", () => {
  const city = start(RIVER, [{ do: "road", kind: "road", from: [48, 50], to: [56, 50] }]);
  refuses(city, clear([52, 50], [52, 50]), "from bank to bank");
  refuses(city, clear([40, 40], [52, 60]), "from bank to bank");
  expect(quote(city, clear([48, 50], [49, 50])).ok).toBe(true);
  expect(act(city, clear([50, 50], [54, 50])).ok).toBe(true);
});

test("a pump, a dam and a pier keep their water, however far away it is filled", () => {
  // A lake of 24 tiles, and a bay that a strait of 1 tile joins to the river.
  const lake = Array.from({ length: 24 }, (_, n) => tileAt(10 + (n % 6), 80 + Math.floor(n / 6)));
  const bay = Array.from({ length: 60 }, (_, n) => tileAt(20 + (n % 20), 20 + Math.floor(n / 20)));
  const strait = Array.from({ length: 10 }, (_, n) => tileAt(40 + n, 21));
  const city = start(
    [...RIVER, ...lake, ...bay, ...strait],
    [
      { do: "build", type: "pump", at: [8, 81] },
      { do: "seaport", from: [20, 23], to: [25, 26] },
    ],
  );
  refuses(city, fill([12, 80], [15, 83]), "The pump at 8, 81");
  expect(quote(city, fill([15, 80], [15, 83])).ok).toBe(true);
  refuses(city, fill([45, 21], [45, 21]), "The seaport at 20, 23");
  // The way round makes the strait free to fill.
  act(city, dredge([44, 22], [49, 22]));
  act(city, dredge([44, 21], [44, 21]));
  expect(act(city, fill([46, 21], [46, 21])).ok).toBe(true);

  const dam = start(lake, [{ do: "build", type: "hydro", at: [10, 80] }]);
  refuses(dam, fill([14, 80], [15, 83]), "The dam at 10, 80");
});

test("a city that owes money can't dredge or fill", () => {
  const city = start();
  city.funds = -1;
  refuses(city, dredge([20, 20], [20, 20]), "owes");
  refuses(city, fill([52, 20], [52, 20]), "owes");
});

/** Dollars once, and in ten years. */
const TEN_YEARS = 10;
const { roads, land, transit, buildings, water, shore } = RULES;
const cost = (price: number, upkeep: number) => price + TEN_YEARS * upkeep;
/** `wet` tiles of bridge and `filled` tiles of made land with a road on it, or Infinity if that bridge is too long. */
const crossing = (kind: (typeof ROAD_KINDS)[number], wet: number, filled = 0) =>
  wet > roads[kind].longest
    ? Infinity
    : cost(roads[kind].price, roads[kind].upkeep) * (wet * roads.bridge + filled) +
      filled * land.fill;

test("filling never beats a bridge or a ferry over a river", () => {
  for (let wide = 1; wide <= 100; wide++) {
    const ferry = cost(
      2 * transit.ferry.dock,
      2 * transit.ferry.dockUpkeep + wide * transit.ferry.upkeep,
    );
    expect(wide * land.fill).toBeGreaterThan(ferry);
    const bridges = ROAD_KINDS.map((kind) => crossing(kind, wide) / roads[kind].room);
    for (const kind of ROAD_KINDS) {
      // All of it filled costs more than the cheapest bridge that reaches.
      expect(crossing(kind, 0, wide)).toBeGreaterThan(
        Math.min(...ROAD_KINDS.map((each) => crossing(each, wide))),
      );
      // Making the water narrower for a cheaper bridge costs more for each person who can cross. In plain dollars it can save: 11 to 13 tiles, and from 17 on.
      for (let filled = 1; filled <= wide; filled++)
        expect(crossing(kind, wide - filled, filled) / roads[kind].room).toBeGreaterThan(
          Math.min(...bridges),
        );
    }
  }
});

test("a pump by a dug pond costs more than one by a river 90 tiles away", () => {
  expect(shore.least * land.dredge).toBeGreaterThan(90 * roads.road.price);
  // For little water, towers are cheaper.
  const towers = water.makes.pump / water.makes.tower;
  expect(shore.least * land.dredge + buildings.pump.price).toBeGreaterThan(
    towers * buildings.tower.price,
  );
});
