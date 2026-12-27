import { expect, test } from "vite-plus/test";
import {
  act,
  type Action,
  type City,
  explain,
  newCity,
  pack,
  quote,
  report,
  type RuleChanges,
  step,
  tileAt,
  unpack,
  WIDTH,
} from "./index";
import { SLOW } from "../../bench/quick";
import { isOpen, Layer, node, travel } from "./network";
import { layoutOf } from "./world";

const FREE: Action = { do: "fare", dollars: 0 };
/** Homes in the west and Works in the east, too far apart to walk. */
const TOWN: Action[] = [
  { do: "road", kind: "road", from: [40, 40], to: [76, 40] },
  { do: "road", kind: "road", from: [58, 30], to: [58, 50] },
  { do: "zone", use: "homes", density: "medium", from: [40, 37], to: [50, 43] },
  { do: "zone", use: "works", density: "medium", from: [66, 37], to: [76, 43] },
  { do: "build", type: "gas", at: [78, 38] },
];
const BUS: Action = { do: "bus", from: [40, 40], to: [76, 40] };
const down: Action = { do: "bus", from: [58, 30], to: [58, 50] };

function build(map: "empty" | number[], actions: Action[], rules?: RuleChanges): City {
  const city = newCity({ name: "Test", seed: 7, map, funds: 1e6, rules });
  for (const action of actions)
    expect(act(city, action), JSON.stringify(action)).toMatchObject({ ok: true });
  return city;
}
function weeks(city: City, n: number): City {
  for (let i = 0; i < n; i++) step(city);
  return city;
}
/** People of all homes together, with every reason that is given. */
function onFoot(city: City) {
  const all = { people: 0, bus: 0, noWork: 0, why: new Set<string>() };
  for (let i = 0; i < city.use.length; i++) {
    const { withoutCar } = explain(city, i);
    if (!withoutCar) continue;
    all.people += withoutCar.people;
    all.bus += withoutCar.goBy.bus;
    all.noWork += withoutCar.noWork;
    if (withoutCar.whyNoWork) all.why.add(withoutCar.whyNoWork);
  }
  return all;
}

test("the first stop asks for a fare, once, and nothing is built or chosen before the answer", () => {
  const river = Array.from({ length: WIDTH * 4 }, (_, n) => 60 * WIDTH + n);
  const track: Action = { do: "track", kind: "subway", from: [40, 45], to: [50, 45] };
  const city = build(river, [...TOWN, track]);
  expect(city.fare).toBe(null);
  const before = pack(city);
  const stops: Action[] = [
    BUS,
    { do: "station", at: [45, 45] },
    { do: "ferry", from: [45, 60], to: [45, 63] },
  ];
  for (const action of stops) {
    const asked = quote(city, action);
    expect(asked).toMatchObject({ ok: false, asks: "fare" });
    expect(asked.price).toBeGreaterThan(0);
    // Only the quote says who could walk to it, and it does so before the fare is chosen too.
    expect(asked.serves !== undefined).toBe(action.do === "station");
    expect(act(city, action)).toEqual({ ...asked, serves: undefined });
  }
  expect(pack(city)).toBe(before);
  // A route without stops is no stop.
  expect(quote(city, { ...BUS, every: 0 } as Action).ok).toBe(true);
  act(city, FREE);
  const later = unpack(pack(city));
  expect(later.fare).toBe(0);
  for (const action of stops) expect(act(later, action).ok).toBe(true);
});

test("a bus that turns is one line, and routes that cross are two with a stop between them", () => {
  const made = build("empty", [...TOWN, FREE, BUS, down]);
  const { lines } = report(made);
  expect(lines.map(({ name }) => name).sort()).toEqual(["Bus column 58", "Bus row 40"]);
  expect(lines[0]!.changes).toEqual([lines[1]!.name]);
  expect(explain(made, tileAt(58, 40))).toMatchObject({ hasBusStop: true });
  // The stop is the only place to change.
  act(made, { do: "clear", what: "busStop", from: [54, 36], to: [62, 44] });
  expect(report(made).lines.map(({ changes }) => changes)).toEqual([[], []]);
  expect(explain(made, tileAt(58, 40)).bus!.why).toContain("cross here without a stop");
  expect(explain(made, tileAt(40, 40)).hasBusStop).toBe(true);

  const corner = build("empty", [
    ...TOWN,
    FREE,
    { do: "bus", from: [40, 40], to: [58, 40] },
    { do: "bus", from: [58, 40], to: [58, 50] },
  ]);
  expect(report(corner).lines).toMatchObject([{ kind: "bus", road: 29 }]);
});

test("ferries from one dock are lines of their own, and none sails the water of another", () => {
  const lake = Array.from({ length: 20 * WIDTH }, (_, n) => 50 * WIDTH + n);
  const ferry = (...[x0, y0, x1, y1]: [number, number, number, number]): Action => ({
    do: "ferry",
    from: [x0, y0],
    to: [x1, y1],
  });
  const city = build(lake, [
    FREE,
    ferry(50, 60, 60, 60),
    ferry(50, 60, 40, 60),
    ferry(50, 60, 50, 50),
  ]);
  const { lines, budget } = report(city);
  expect(lines).toHaveLength(3);
  expect(new Set(lines.map(({ id }) => id)).size).toBe(3);
  expect(lines[0]!.changes).toHaveLength(2);
  expect(lines.reduce((sum, { costs }) => sum + costs, 0)).toBeCloseTo(budget.costs.ferries, 6);
  expect(quote(city, ferry(50, 60, 55, 60)).why).toContain("already a ferry");
  expect(quote(city, ferry(45, 55, 45, 65)).ok).toBe(true);
});

test("a bus waits as long as the cars around it, whichever came first", () => {
  const city = build("empty", [...TOWN, FREE, BUS]);
  const { net } = layoutOf(city);
  const [car, bus] = [node(Layer.Car, tileAt(60, 40)), node(Layer.BusAcross, tileAt(60, 40))];
  const empty = net.now[bus]!;
  const cars = [{ count: 6_000, time: 0, path: [car] }];
  const riders = [{ count: 3_000, time: 0, path: [bus] }];
  travel(net, cars, 1);
  const delay = net.now[car]! - net.time[car]!;
  expect(delay).toBeGreaterThan(0);
  expect(net.now[bus]).toBe(empty + delay);
  travel(net, riders, 1);
  const both = net.now[bus]!;
  expect(both).toBeGreaterThan(empty + delay);
  travel(net, cars, -1);
  travel(net, riders, -1);
  expect(net.now[bus]).toBe(empty);
  travel(net, riders, 1);
  travel(net, cars, 1);
  expect(net.now[bus]).toBe(both);
});

test("a bus brings people without a car to work, and a home says why some have none", () => {
  const without = weeks(build("empty", TOWN, SLOW), 40);
  const [now, before] = [
    onFoot(weeks(build("empty", [...TOWN, FREE, BUS], SLOW), 40)),
    onFoot(without),
  ];
  expect(before.people).toBeGreaterThan(100);
  expect(before.bus).toBe(0);
  expect(before.noWork).toBe(before.people);
  expect([...before.why].join()).toContain("no bus stop, station or dock is near");
  expect(now.bus / now.people).toBeGreaterThan(0.5);
  expect(now.noWork / now.people).toBeLessThan(0.5);
  const { withoutCar } = report(without);
  expect(withoutCar.noWork.noStop).toBe(before.noWork);
});

test("another fare says about how many ride then, and changes nothing until it is agreed", () => {
  const city = weeks(build("empty", [...TOWN, { do: "fare", dollars: 50 }, BUS]), 40);
  const before = pack(city);
  const dear = quote(city, { do: "fare", dollars: 400 }).riders!;
  const free = quote(city, FREE).riders!;
  expect(pack(city)).toBe(before);
  expect(dear.now).toBe(report(city).fares);
  expect(dear.later).toBeLessThan(dear.now);
  expect(free.later).toBeGreaterThanOrEqual(free.now);
  expect(free.fares).toBe(0);
  act(city, { do: "fare", dollars: 400 });
  weeks(city, 12);
  const real = report(city).fares;
  expect(Math.abs(real - dear.later)).toBeLessThan(0.3 * dear.now);
});

test("a bus that no longer turns at a corner lets its riders look again at once", () => {
  const turning: Action[] = [
    { do: "bus", from: [40, 40], to: [58, 40] },
    { do: "bus", from: [58, 40], to: [58, 50] },
    { do: "zone", use: "works", density: "medium", from: [55, 47], to: [61, 50] },
  ];
  const city = weeks(build("empty", [...TOWN, FREE, ...turning]), 30);
  act(city, { do: "clear", what: "busStop", from: [58, 40], to: [58, 40] });
  act(city, { do: "bus", from: [58, 40], to: [76, 40], every: 0 });
  // Opening the file works the network out again, so both must know the same open routes.
  expect(pack(unpack(pack(city)))).toBe(pack(city));
  const { net } = layoutOf(city);
  for (const { routes } of city.work.values())
    for (const { path } of routes) expect(isOpen(net, path, true)).toBe(true);
});

const RIVER = Array.from({ length: WIDTH * 10 }, (_, n) => 45 * WIDTH + n);
/** Homes north of a river and Works south of it, with a bus to the dock. */
const BANKS: Action[] = [
  FREE,
  { do: "road", kind: "road", from: [40, 40], to: [60, 40] },
  { do: "road", kind: "road", from: [50, 40], to: [50, 44] },
  { do: "road", kind: "road", from: [40, 57], to: [60, 57] },
  { do: "road", kind: "road", from: [50, 55], to: [50, 57] },
  { do: "zone", use: "homes", density: "medium", from: [40, 37], to: [60, 43] },
  { do: "zone", use: "works", density: "medium", from: [40, 55], to: [60, 60] },
  { do: "build", type: "gas", at: [62, 38] },
  { do: "build", type: "gas", at: [62, 56] },
];
const FERRY: Action = { do: "ferry", from: [50, 45], to: [50, 54] };
/** So that nobody works on the bank where they live. */
const WORKS_ONLY: RuleChanges = { cityJobs: { gas: 0, busStop: 0, dock: 0 } };
/** One bus along the homes that turns to the dock, and one from the other dock along the Works. */
const BUSES: Action[] = [
  { do: "bus", from: [40, 40], to: [50, 40] },
  { do: "bus", from: [50, 40], to: [50, 44] },
  { do: "bus", from: [50, 55], to: [50, 57] },
  { do: "bus", from: [50, 57], to: [60, 57] },
];

test("a town grows by ferry, and people change between bus and ferry in one trip for one fare", () => {
  const apart = weeks(build(RIVER, BANKS), 40);
  const city = weeks(build(RIVER, [...BANKS, FERRY, ...BUSES], WORKS_ONLY), 40);
  const now = report(city);
  expect(now.people).toBeGreaterThan(2 * report(apart).people);
  const ferry = now.lines.find(({ kind }) => kind === "ferry")!;
  expect(ferry).toMatchObject({
    name: "Ferry column 50",
    water: 10,
    stops: 2,
    room: 3_000,
    why: null,
  });
  expect(ferry.changes).toHaveLength(2);
  // Everybody who rides crosses, so with one fare each they are as many as the ferry carries.
  const buses = now.lines.filter(({ kind }) => kind === "bus");
  expect(buses.map(({ riders }) => riders > 0)).toEqual([true, true]);
  expect(now.fares).toBe(ferry.riders);
  expect(explain(city, tileAt(50, 49)).ferry).toMatchObject({ riders: ferry.riders, stop: null });
});

test("a full ferry gets slower, and says how many it carries and has room for", () => {
  const narrow = { transit: { ferry: { room: 60 } } };
  const city = weeks(build(RIVER, [...BANKS, FERRY], narrow), 40);
  const { net } = layoutOf(city);
  const dock = node(Layer.FerryDown, tileAt(50, 45));
  expect(net.now[dock]).toBeGreaterThan(net.time[dock]!);
  const [ferry] = report(city).lines;
  expect(ferry!.most).toBeGreaterThan(30);
  expect(ferry!.crowd).toMatch(/^It carries [\d,]+ people a day and has room for 60/);
});
