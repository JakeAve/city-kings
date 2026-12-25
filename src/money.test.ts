import { expect, test } from "vite-plus/test";
import { DAYS_IN_MONTH, HOLDS, MOST_OWED, PARK_UPKEEP, PRICES, START_FUNDS } from "./balance";
import { areaOf, build, tally, undo, type Tool } from "./build";
import { newMoney, ZONES, type City, type Zone } from "./city";
import { fromFiles, toFiles, type Files } from "./kings";
import { landOf } from "./land";
import { change, dollars, expected, total } from "./money";
import { demand, outlook, tick } from "./simulate";
import { cityOf, streets } from "./test-city";

const land = (width: number, height: number) =>
  cityOf(...Array<string>(height).fill(".".repeat(width)));
const drag = (city: City, tool: Tool, [c1, r1, c2, r2]: [number, number, number, number]) =>
  build(city, tool, areaOf(city, tool, { col: c1, row: r1 }, { col: c2, row: r2 }));
const people = (city: City) => demand(city).homes.has;
const next = (city: City) => total(expected(city, demand(city)));
function months(city: City, count: number, each = (_month: number) => {}) {
  for (let month = 0; month < count; month++) {
    for (let day = 0; day < DAYS_IN_MONTH; day++) tick(city);
    each(month);
  }
}

/** A block of 6 by 6 lots with roads above and to the left of it: 13 lots of road and 36 of a zone. */
function block(city: City, at: number, zone: Zone) {
  const [col, row] = [(at % 9) * 7, Math.floor(at / 9) * 7];
  if (city.money.funds < 13 * PRICES.road + 36 * PRICES[zone]) return false;
  drag(city, "road", [col, row, col + 6, row]);
  drag(city, "road", [col, row + 1, col, row + 6]);
  return !!drag(city, zone, [col + 1, row + 1, col + 6, row + 6]);
}
const MIX = ["homes", "homes", "shops", "works"] as const;

/**
 * Someone who builds a block when what they have is half full, and keeps three months of upkeep in hand. Works start at
 * one end of the land and everything else at the other.
 */
function careful(years: number, tax = 10) {
  const city = land(63, years * 14);
  city.money.tax = tax;
  const built = { homes: 0, shops: 0, works: 0 };
  const down = years * 2;
  const free = Array.from({ length: 9 * down }, (_, at) => (at % down) * 9 + Math.floor(at / down));
  let blocks = 0;
  let [forMoney, forPeople, lowest] = [0, 0, Infinity];
  const plan = () => {
    const before = blocks;
    for (;;) {
      const now = demand(city);
      const wanted = ZONES.filter(
        (zone) =>
          now[zone].has >= built[zone] * 36 * HOLDS[zone][3] * 0.5 &&
          (now[zone].has < now[zone].wants || !built[zone]),
      ).sort((a, b) => built[a] / HOLDS[a][3] - built[b] / HOLDS[b][3]);
      if (!wanted.length) {
        if (blocks === before) forPeople++;
        return;
      }
      const reserve = 3 * -(city.money.last?.roads ?? 0);
      const at = free.at(wanted[0] === "works" ? -1 : 0)!;
      if (city.money.funds < 1340 + reserve || !block(city, at, wanted[0]!)) {
        forMoney++;
        return;
      }
      free.splice(free.indexOf(at), 1);
      built[wanted[0]!]++;
      blocks++;
    }
  };
  plan();
  months(city, years * 12, () => {
    lowest = Math.min(lowest, city.money.funds);
    plan();
  });
  return { city, blocks, forMoney, forPeople, lowest };
}

test("a month's lines always add up to the change in funds", () => {
  const city = land(20, 20);
  drag(city, "road", [0, 9, 19, 9]);
  drag(city, "homes", [0, 6, 9, 12]);
  drag(city, "works", [10, 6, 19, 8]);
  let had = START_FUNDS;
  months(city, 48, (month) => {
    const { funds, last } = city.money;
    expect(funds - had).toBe(total(last!));
    expect(Object.values(last!).every(Number.isInteger)).toBe(true);
    had = funds;
    if (month === 3) drag(city, "shops", [10, 10, 19, 12]);
    if (month === 7) city.money.tax = 13;
    if (month === 9) drag(city, "park", [2, 6, 2, 7]);
    // A great many roads, so that funds reach the most a city can owe.
    if (month === 12) {
      for (let row = 13; row < 20; row++) drag(city, "road", [0, row, 19, row]);
      had -= city.money.funds - 200;
      city.money.funds = 200;
    }
    if (month === 40) drag(city, "bulldoze", [0, 13, 19, 19]);
  });
});

test("each day counts, so taxes raised for the last day of a month bring in one day's worth", () => {
  const month = (lastDay: number) => {
    const city = streets(20, "HHSW");
    city.sizes = city.tiles.map((each) => (each === "road" ? 0 : 2));
    for (let day = 0; day < DAYS_IN_MONTH; day++) {
      if (day === DAYS_IN_MONTH - 1) city.money.tax = lastDay;
      tick(city);
    }
    const { homes, shops, works } = city.money.last!;
    return homes + shops + works;
  };
  expect(month(20) / month(10)).toBeGreaterThan(1.02);
  expect(month(20) / month(10)).toBeLessThan(1.05);
});

test("a build costs its price for each lot it changes, and isn't built if funds are short", () => {
  const city = cityOf("H.#.", "....");
  city.money.funds = 150;
  expect(tally(city, "homes", { left: 0, top: 0, right: 3, bottom: 1 }).cost).toBe(180);
  expect(drag(city, "homes", [0, 0, 3, 1])).toBe(null);
  expect([city.tiles.join(), city.money.funds]).toEqual([
    "homes,empty,road,empty,empty,empty,empty,empty",
    150,
  ]);
  expect(drag(city, "homes", [0, 0, 3, 0])).toMatchObject({ cost: 60 });
  expect(drag(city, "road", [0, 1, 3, 1])).toMatchObject({ cost: 80 });
  expect(city.money.funds).toBe(10);
});

test("undo gives back what a build cost, however late, and bulldozing gives back nothing", () => {
  const city = land(10, 10);
  const roads = drag(city, "road", [0, 0, 9, 0])!;
  const homes = drag(city, "homes", [0, 1, 9, 2])!;
  expect(city.money.funds).toBe(START_FUNDS - 800);
  months(city, 2);
  const had = city.money.funds;
  undo(city, homes);
  undo(city, roads);
  expect(city.money.funds).toBe(had + 800);
  months(city, 1);
  expect(city.money.last).toMatchObject({ building: 800, roads: 0, parks: 0 });

  drag(city, "homes", [0, 1, 9, 2]);
  const spent = city.money.funds;
  const cleared = drag(city, "bulldoze", [0, 0, 9, 9])!;
  expect(city.money.funds).toBe(spent);
  undo(city, cleared);
  expect(city.money.funds).toBe(spent);
});

test("in debt you can't build, but you can still clear", () => {
  const city = cityOf("##..");
  city.money.funds = -1;
  expect(drag(city, "homes", [2, 0, 3, 0])).toBe(null);
  expect(drag(city, "bulldoze", [0, 0, 1, 0])).not.toBe(null);
});

test("a park costs its upkeep every month until it is cleared", () => {
  const city = land(10, 10);
  drag(city, "park", [0, 0, 2, 0]);
  expect(city.money.funds).toBe(START_FUNDS - 3 * PRICES.park);
  months(city, 1);
  expect(city.money.last!.parks).toBe(-3 * PARK_UPKEEP);
  drag(city, "bulldoze", [0, 0, 2, 0]);
  months(city, 1);
  expect(city.money.last!.parks).toBe(0);
});

test("undoing and rebuilding a town every year earns less than leaving it", () => {
  const play = (undoes: boolean) => {
    const city = land(28, 7);
    const start = () => MIX.map((zone, at) => block(city, at, zone));
    start();
    for (let year = 0; year < 4; year++) {
      months(city, 12);
      if (!undoes) continue;
      city.money.funds += 4 * 1340;
      city.tiles.fill("empty");
      city.sizes.fill(0);
      start();
    }
    return city.money.funds;
  };
  expect(play(true)).toBeLessThan(0.8 * play(false));
});

test("a careful city pays its way, and waits for money about as often as for people", () => {
  const { city, blocks, forMoney, forPeople, lowest } = careful(5);
  expect(lowest).toBeGreaterThan(0);
  expect(people(city)).toBeGreaterThan(20_000);
  // The land isn't full yet, so there is still something to choose.
  expect(blocks).toBeLessThan(90);
  for (const waits of [forMoney, forPeople]) {
    expect(waits).toBeGreaterThan(10);
    expect(waits).toBeLessThan(45);
  }
});

test("a careless city runs short, and clearing roads gets it out of debt within a year", () => {
  const city = land(63, 7);
  for (let at = 0; block(city, at, "homes"); at++);
  let broke = 0;
  months(city, 36, (month) => {
    if (city.money.funds < 0) broke ||= month;
  });
  expect(broke).toBeGreaterThan(3);
  expect(broke).toBeLessThan(18);
  expect(city.money.funds).toBe(-MOST_OWED);
  expect(city.money.last!.letOff).toBeGreaterThan(0);
  expect(next(city)).toBe(0);
  drag(city, "bulldoze", [0, 0, 62, 6]);
  months(city, 11);
  expect(city.money.funds).toBeGreaterThan(0);
});

test("spending everything at once on a balanced town is close, but it recovers", () => {
  const city = land(63, 7);
  for (let at = 0; block(city, at, MIX[at % 4]!); at++);
  let lowest = Infinity;
  months(city, 24, () => (lowest = Math.min(lowest, city.money.funds)));
  expect(lowest).toBeLessThan(1000);
  expect(city.money.funds).toBeGreaterThan(3000);
});

test("no tax rate is best: high taxes fill the coffers and slow the city, and low ones the other way", () => {
  const [low, usual, high] = [4, 10, 13].map((tax) => careful(3, tax).city) as [City, City, City];
  expect(people(high)).toBeLessThan(0.6 * people(usual));
  expect(high.money.funds).toBeGreaterThan(1.5 * usual.money.funds);
  expect(next(low)).toBeLessThan(next(usual));
});

test("a settled town pays more at 13% than at 10%, and much less at 20%", () => {
  const taxes = (rate: number) => {
    const city = streets(20, "HHSW");
    months(city, 48);
    city.money.tax = rate;
    let sum = 0;
    months(city, 36, () => {
      const { homes, shops, works } = city.money.last!;
      sum += homes + shops + works;
    });
    return sum;
  };
  const [usual, more, most] = [10, 13, 20].map(taxes) as [number, number, number];
  expect(more).toBeGreaterThan(1.1 * usual);
  expect(most).toBeLessThan(usual);
});

test("a lot says when taxes are why it isn't growing", () => {
  const say = (sizes: number[], tax: number) => {
    const city = cityOf("HHHHHHHHHHHH", "############");
    city.sizes = [...sizes, ...Array(24 - sizes.length).fill(0)];
    city.money.tax = tax;
    return outlook(city, 0, "homes", demand(city).homes, landOf(city)(0).value);
  };
  const high = "taxes are too high. Lower them in the budget.";
  // 90 people, where 100 would come at the usual rate.
  expect(say([2, 2, 2], 10)).toBe("Wanted. It will grow soon.");
  expect(say([2, 2, 2], 20)).toBe(`Shrinking: ${high}`);
  expect(say([2, 2, 2], 15)).toBe(`Not growing: ${high}`);
  expect(say([2, 2, 2, 2, 2, 2], 20)).toBe("Shrinking: not enough jobs. Add Shops or Works.");
});

const older = (city: City): City => {
  const { "money.kings": _, ...files } = toFiles(city);
  const text = Object.entries(files).map(([name, body]) => [
    name,
    body!.replace(/"format": \d+/, '"format": 3'),
  ]);
  return fromFiles(Object.fromEntries(text) as Files, "Old");
};

test("cities from before money open with enough to carry on", () => {
  const settled = streets(64, "HHSW");
  settled.sizes = settled.tiles.map((each) => (each === "road" ? 0 : 3));
  expect(older(settled).money).toEqual(newMoney());

  // Nothing built yet on a whole map of streets, which costs more than anyone starts with now.
  for (const [zones, size, years] of [
    ["HHSW", 64, 3],
    ["H", 32, 2],
  ] as const) {
    const city = older(streets(size, zones));
    expect(city.money.funds).toBeGreaterThan(START_FUNDS);
    months(city, years * 12, () => expect(city.money.funds).toBeGreaterThan(0));
  }
});

test("amounts of money", () => {
  expect([dollars(0), dollars(12345), dollars(-250)]).toEqual(["$0", "$12,345", "−$250"]);
  expect([change(0), change(1250), change(-72)]).toEqual(["$0", "+$1,250", "−$72"]);
});
