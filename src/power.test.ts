import { expect, test } from "vite-plus/test";
import {
  DAYS_IN_YEAR,
  MOST_OWED,
  PLANTS,
  POWER_USE,
  PRICES,
  ROAD_REACH,
  START_FUNDS,
} from "./balance";
import { bigBuildings, isZone, ZONES, type City } from "./city";
import { Game } from "./game.svelte";
import { fromFiles, toFiles } from "./kings";
import { landOf } from "./land";
import { expected, total } from "./money";
import { GOES_WITHOUT, NOT_JOINED, POWERED, powerOf, type Power } from "./power";
import { demand, outlook, tick } from "./simulate";
import { cityOf, powered, streets } from "./test-city";
import { careful, drag, months, people } from "./test-player";

const net = (city: City) => total(expected(city, demand(city)));
const days = (city: City, count: number, each = () => {}) => {
  let busy = 0;
  for (let day = 0; day < count; day++) {
    if (tick(city)) busy++;
    each();
  }
  return busy;
};
/** One digit for each lot, row by row: what it gets. */
const lotsOf = ({ width, height }: City, { lots }: Power) =>
  Array.from({ length: height }, (_, row) => lots.slice(row * width, (row + 1) * width).join(""));

test("roads carry power to every lot within 3 of them, as far as they join up", () => {
  const city = cityOf(
    "CCC.........",
    "CCC.........",
    "CCC.........",
    "............",
    "............",
    "#####.######",
    "............",
  );
  const power = powerOf(city);
  expect(power.makes).toBe(PLANTS.coal.makes);
  expect(lotsOf(city, power)).toEqual([
    "000000000000",
    "000000000000",
    ...Array<string>(5).fill("222222220000"),
  ]);
  expect(
    power.carries
      .slice(5 * 12, 6 * 12)
      .map((each) => (each ? 1 : 0))
      .join(""),
  ).toBe("111110000000");
  // The road goes on, so everything beyond it is joined too.
  city.tiles[5 * 12 + 5] = "road";
  expect(lotsOf(city, powerOf(city))[6]).toBe("2".repeat(12));
});

test("a plant no road reaches makes nothing and still costs its upkeep", () => {
  const city = cityOf("CCC", "CCC", "CCC", "...", "...", "...", "###");
  expect(powerOf(city)).toMatchObject({ makes: 0, needs: 0, spare: 0, short: false });
  expect(expected(city, demand(city)).power).toBe(-PLANTS.coal.upkeep);
  city.tiles[5 * 3] = "road";
  expect(powerOf(city).makes).toBe(PLANTS.coal.makes);
});

test("who has power matches the rule written the slow way, and the farthest by road go without", () => {
  let mix = 7;
  const next = (below: number) => (mix = (mix * 48271) % 2147483647) % below;
  let [short, cut] = [0, 0];
  for (let turn = 0; turn < 60; turn++) {
    const size = 24;
    const city = cityOf(
      ...Array.from({ length: size }, () =>
        Array.from({ length: size }, () => "##H##S##W"[next(9)]).join(""),
      ),
    );
    const biggest = { homes: 4, shops: 4, works: 3 };
    city.sizes = city.tiles.map((land) => (isZone(land) ? biggest[land] : 0));
    // One plant in a corner. Cheap ways to clear room for it.
    for (let row = 0; row < 3; row++)
      for (let col = 0; col < 3; col++) {
        city.tiles[row * size + col] = "coal";
        city.sizes[row * size + col] = 0;
      }
    const far = Array<number>(size * size).fill(Infinity);
    const spot = (at: number) => [at % size, Math.floor(at / size)] as const;
    const apart = (a: number, b: number) =>
      Math.max(Math.abs(spot(a)[0] - spot(b)[0]), Math.abs(spot(a)[1] - spot(b)[1]));
    const roads = city.tiles.flatMap((land, at) => (land === "road" ? [at] : []));
    for (const at of roads)
      if (spot(at)[0] < 3 + ROAD_REACH && spot(at)[1] < 3 + ROAD_REACH) far[at] = 0;
    for (let changed = true; changed;) {
      changed = false;
      for (const at of roads)
        for (const to of [at - 1, at + 1, at - size, at + size]) {
          if (city.tiles[to] !== "road" || apart(at, to) !== 1) continue;
          if (far[at]! + 1 < far[to]!) [far[to], changed] = [far[at]! + 1, true];
        }
    }
    const nearest = city.tiles.map((_, at) =>
      Math.min(...roads.filter((road) => apart(at, road) <= ROAD_REACH).map((road) => far[road]!)),
    );
    const power = powerOf(city);
    nearest.forEach((distance, at) =>
      expect(power.lots[at] === NOT_JOINED).toBe(distance === Infinity),
    );
    const on = nearest.filter((_, at) => power.lots[at] === POWERED);
    const off = nearest.filter((_, at) => power.lots[at] === GOES_WITHOUT);
    expect(Math.max(...on)).toBeLessThanOrEqual(Math.min(...off));
    const used = city.tiles.reduce(
      (sum, land, at) =>
        sum + (isZone(land) && power.lots[at] === POWERED ? POWER_USE[land].at(-1)! : 0),
      0,
    );
    expect(used).toBeLessThanOrEqual(power.makes);
    // The header tells a shortage from a missing road by this.
    if (off.length) expect(power.spare).toBe(0);
    if (power.short) short++;
    if (off.length) cut++;
  }
  // Both kinds of city came up.
  expect(short).toBeGreaterThan(20);
  expect(cut).toBeGreaterThan(5);
}, 60_000);

test("a coal plant pollutes the land around it, and a solar farm doesn't", () => {
  const dirt = (kind: "coal" | "solar") => {
    const city = cityOf(...Array<string>(12).fill(".".repeat(12)));
    drag(city, kind, kind === "coal" ? [0, 0, 2, 2] : [0, 0, 3, 3]);
    return landOf(city)(4 * 12 + 4).pollution;
  };
  expect(dirt("coal")).toBeGreaterThan(15);
  expect(dirt("solar")).toBe(0);
});

test("without a plant a city stops at the smallest size, and never empties", () => {
  const city = streets(32, "HHSW");
  days(city, 3 * DAYS_IN_YEAR);
  expect(Math.max(...city.sizes)).toBe(1);
  expect(people(city)).toBeGreaterThan(300);

  const grown = powered(streets(32, "HHSW"));
  days(grown, 8 * DAYS_IN_YEAR);
  const before = grown.sizes.filter((size) => size > 0).length;
  const had = people(grown);
  for (const farm of bigBuildings(grown)!)
    drag(grown, "bulldoze", [farm.left, farm.top, farm.left, farm.top]);
  days(grown, 30);
  // Slow enough to do something about it.
  expect(people(grown)).toBeGreaterThan(0.9 * had);
  days(grown, 12 * DAYS_IN_YEAR);
  expect(Math.max(...grown.sizes)).toBe(1);
  expect(grown.sizes.filter((size) => size > 0).length).toBeGreaterThan(0.6 * before);
});

/** A whole small map that would like far more power than one plant makes. */
function hungry(plants: number): City {
  const city = streets(43, "HHSWHW", true);
  city.money.funds = 1e9;
  for (let at = 0; at < plants; at++) {
    const top = 1 + at * 7;
    expect(drag(city, "coal", [36, top, 38, top + 2])).not.toBe(null);
  }
  return city;
}

test("a city that outgrows its plants stops growing, and growing never leaves anyone without", () => {
  for (const seed of [1, 2, 3]) {
    const city = { ...hungry(1), seed };
    days(city, 8 * DAYS_IN_YEAR, () => {
      const { short, needs, makes } = powerOf(city);
      if (short || needs > makes) throw new Error(`Short on day ${city.day}`);
    });
    expect(powerOf(city).needs).toBeGreaterThan(0.95 * PLANTS.coal.makes);
    const had = people(city);
    expect(days(city, 2 * DAYS_IN_YEAR)).toBeLessThan(10);
    expect(people(city)).toBeGreaterThanOrEqual(had);
    // One more plant and it carries on.
    drag(city, "coal", [36, 8, 38, 10]);
    days(city, 2 * DAYS_IN_YEAR);
    expect(people(city)).toBeGreaterThan(1.15 * had);
  }
});

test("a city that loses half its plants shrinks to what the rest can carry, once, and settles", () => {
  const city = hungry(4);
  days(city, 9 * DAYS_IN_YEAR);
  const had = people(city);
  expect(powerOf(city).needs).toBeGreaterThan(1.2 * 2 * PLANTS.coal.makes);
  drag(city, "bulldoze", [36, 1, 36, 8]);
  expect(powerOf(city).short).toBe(true);
  let last = [...city.sizes];
  const shrank = new Set<number>();
  let back = 0;
  days(city, 12 * DAYS_IN_YEAR, () => {
    city.sizes.forEach((size, at) => {
      if (size < last[at]!) shrank.add(at);
      if (size > last[at]! && shrank.has(at)) back++;
    });
    last = [...city.sizes];
  });
  const power = powerOf(city);
  expect(power.short).toBe(false);
  expect(power.needs).toBeGreaterThan(0.95 * power.makes);
  expect(people(city)).toBeGreaterThan(0.4 * had);
  expect(shrank.size).toBeGreaterThan(50);
  expect(back).toBeLessThan(0.02 * shrank.size);
  expect(days(city, 3 * DAYS_IN_YEAR)).toBeLessThan(10);
});

test("a lot does what it says when power is short", () => {
  const city = hungry(2);
  days(city, 4 * DAYS_IN_YEAR);
  const said = new Set<string>();
  const watch = (count: number) => {
    for (let day = 0; day < count; day++) {
      const [today, land, power] = [demand(city), landOf(city), powerOf(city)];
      const before = [...city.sizes];
      const says = city.tiles.map((on, at) =>
        isZone(on) ? outlook(city, at, on, today[on], land(at).value, power) : "",
      );
      tick(city);
      city.sizes.forEach((size, at) => {
        if (size > before[at]!) expect(says[at]).toBe("Wanted. It will grow soon.");
        if (size < before[at]!) expect(says[at]).toMatch(/^Shrinking/);
      });
      for (const each of says) said.add(each);
    }
  };
  watch(200);
  expect(said).toContain("Not growing: no power to spare. Build another plant.");
  drag(city, "bulldoze", [36, 1, 36, 1]);
  watch(100);
  expect(said).toContain("Shrinking: not enough power. Build another plant.");
  drag(city, "bulldoze", [36, 8, 36, 8]);
  watch(100);
  expect(said).toContain("Shrinking: no power. Build a plant beside a road.");
  expect(said).toContain("Not growing: bigger ones need power. Build a plant beside a road.");
});

test("a lot that no road joins to a plant says so, though there is one", () => {
  const city = cityOf("CCC......H", "CCC......#", "CCC......#", "###......#");
  city.sizes[9] = 2;
  const say = () => outlook(city, 9, "homes", demand(city).homes, 50, powerOf(city));
  expect(say()).toBe("Shrinking: no power. Join it by road to a plant.");
  city.sizes[9] = 1;
  expect(say()).toBe("Not growing: bigger ones need power. Join it by road to a plant.");
});

test("a careful city can afford power, grows, and has far less left over", () => {
  const { city, lowest, plants, full } = careful(15);
  expect(lowest).toBeGreaterThan(500);
  expect(people(city)).toBeGreaterThan(80_000);
  expect(plants).toBeGreaterThan(15);
  expect(full).toBeLessThan(9 * 12);
  const { homes, shops, works, power } = city.money.last!;
  const share = -power / (homes + shops + works);
  expect(share).toBeGreaterThan(0.2);
  expect(share).toBeLessThan(0.35);
  // The same player without power had more than a million.
  expect(city.money.funds).toBeLessThan(600_000);
  expect(net(city)).toBeGreaterThan(3000);
});

/** The same half map with about the same power, one kind of plant or the other, in one of two places. */
function standing(kind: "coal" | "solar", col: number): City {
  const city = streets(43, "HSW", true);
  const side = kind === "coal" ? 2 : 3;
  const plants = kind === "coal" ? 4 : 5;
  city.money.funds = 1e9;
  for (let at = 0; at < plants; at++) {
    const top = 2 + at * 7;
    expect(drag(city, kind, [col, top, col + side, top + side])).not.toBe(null);
  }
  city.money.funds = 100_000 - plants * PRICES[kind];
  return city;
}

test("neither plant is best every time: coal wins by the Works for years, and solar among the Homes", () => {
  const [byWorks, amongHomes] = [36, 1].map((col) => {
    const [coal, solar] = [standing("coal", col), standing("solar", col)];
    for (const city of [coal, solar]) months(city, 5 * 12);
    return { coal, solar };
  }) as [Record<"coal" | "solar", City>, Record<"coal" | "solar", City>];
  expect(byWorks.coal.money.funds).toBeGreaterThan(1.05 * byWorks.solar.money.funds);
  expect(people(byWorks.coal)).toBeGreaterThan(0.95 * people(byWorks.solar));
  expect(amongHomes.solar.money.funds).toBeGreaterThan(1.05 * amongHomes.coal.money.funds);
  expect(people(amongHomes.solar)).toBeGreaterThan(1.15 * people(amongHomes.coal));
});

test("a town that can't pay for its plants gets out of debt by clearing them, and can build one again", () => {
  const city = cityOf(...Array<string>(12).fill(".".repeat(42)));
  city.money.funds = 1e6;
  drag(city, "road", [0, 7, 41, 7]);
  drag(city, "homes", [0, 4, 12, 6]);
  drag(city, "shops", [14, 4, 19, 6]);
  drag(city, "works", [24, 4, 29, 6]);
  for (const left of [28, 31, 34, 37]) drag(city, "coal", [left, 8, left + 2, 10]);
  months(city, 12);
  city.money.funds = 0;
  months(city, 12);
  expect(city.money.funds).toBe(-MOST_OWED);
  expect(drag(city, "coal", [38, 1, 40, 3])).toBe(null);
  // All of them, the one it needs as well.
  drag(city, "bulldoze", [28, 8, 39, 8]);
  expect(bigBuildings(city)).toEqual([]);
  let waited = 0;
  while (city.money.funds < 0 && waited++ < 120) months(city, 1);
  expect(waited).toBeLessThan(12);
  while (city.money.funds < PRICES.coal && waited++ < 120) months(city, 1);
  expect(waited).toBeLessThan(5 * 12);
  drag(city, "coal", [28, 8, 30, 10]);
  months(city, 4 * 12);
  expect(people(city)).toBeGreaterThan(1500);
  expect(city.money.funds).toBeGreaterThan(0);
});

/** The city as the release before power would have saved it. */
function before(city: City): City {
  const old = Object.entries(toFiles(city)).map(([name, text]) => {
    const { power: _, ...month } = city.money.month;
    const fields = { ...JSON.parse(text), format: 5, ...(name === "money.kings" && { month }) };
    return [name, JSON.stringify(fields)];
  });
  return fromFiles(Object.fromEntries(old), "Old");
}

test("a city from before power opens with what the plants it needs would cost, and out of debt", () => {
  const city = streets(32, "HHSW");
  expect(before(city).money.funds).toBe(START_FUNDS);
  city.sizes = city.tiles.map((land) => (isZone(land) ? 3 : 0));
  const { needs, makes, short } = powerOf(city);
  expect([makes, short]).toEqual([0, true]);
  const help = Math.ceil(needs / PLANTS.coal.makes) * PRICES.coal;
  expect(before(city).money).toMatchObject({ funds: START_FUNDS + help, month: { power: 0 } });
  city.money.funds = -300;
  const poor = before(city);
  expect(poor.money.funds).toBe(help);
  // Only once.
  expect(fromFiles(toFiles(poor), "Old").money.funds).toBe(help);

  const had = people(poor);
  months(poor, 1);
  expect(people(poor)).toBeGreaterThan(0.93 * had);
});

test("a city that is short of power opens paused", () => {
  const quiet = { changed: () => {}, aged: () => {} };
  const city = streets(16, "HHSW");
  expect(new Game(city, quiet).speed).toBe(1);
  city.sizes = city.tiles.map((land) => (isZone(land) ? 2 : 0));
  const game = new Game(city, quiet);
  expect(game.speed).toBe(0);
  game.pause();
  expect(game.speed).toBe(1);
});

test("power use has a number for every size, and only the smallest needs none", () => {
  for (const zone of ZONES) {
    const [none, smallest, ...rest] = POWER_USE[zone];
    expect([none, smallest]).toEqual([0, 0]);
    for (const [at, use] of rest.entries()) expect(use).toBeGreaterThan(at ? rest[at - 1]! : 0);
  }
});
