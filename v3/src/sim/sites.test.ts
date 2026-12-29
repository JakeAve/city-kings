import { expect, test } from "vite-plus/test";
import {
  act,
  type Action,
  type At,
  type City,
  explain,
  HEIGHT,
  newCity,
  quote,
  report,
  RULES,
  step,
  tileAt,
  Use,
  WIDTH,
} from "./index";
import { fill, tilesOf } from "./sites";
import { lifeOf } from "./world";

/** Land with a street along row 40, and maybe a river from edge to edge below row 60. */
function land(hasRiver = false): City {
  const water = Array.from({ length: hasRiver ? WIDTH * 5 : 0 }, (_, n) => 60 * WIDTH + n);
  const city = newCity({ name: "Test", seed: 1, map: water, funds: 1e6 });
  act(city, { do: "road", kind: "road", from: [10, 40], to: [60, 40] });
  return city;
}
const mark = (city: City, what: "airport" | "seaport" | "park", from: At, to: At) =>
  act(city, { do: what, from, to }).fits;
const runways = (city: City) =>
  report(city).businesses.runway.can / RULES.business.sizes.runway.serves;
const piers = (city: City) => report(city).businesses.pier.can / RULES.business.sizes.pier.serves;

test("land says what will fit before it is paid, and that is what stands there", () => {
  const city = land();
  const ask = (from: At, to: At) => quote(city, { do: "airport", from, to });
  expect(ask([10, 41], [13, 44])).toMatchObject({
    ok: true,
    fits: "Too short for a runway. It needs 5 in a line",
  });
  expect(ask([10, 41], [30, 41]).fits).toContain("needs an apron");
  const three: Action = { do: "airport", from: [10, 41], to: [24, 45] };
  expect(quote(city, three)).toMatchObject({ fits: "3 runways", price: 75 * 125 });
  expect(act(city, three)).toMatchObject({ fits: "3 runways" });
  expect(runways(city)).toBe(3);
  expect(explain(city, tileAt(10, 41)).site).toMatchObject({ part: "runway", holds: "3 runways" });
});

test("an L shape works, land can be made bigger, and a street through it splits it", () => {
  const city = land();
  expect(mark(city, "airport", [10, 41], [12, 47])).toContain("Too small");
  expect(mark(city, "airport", [13, 45], [16, 47])).toBe("1 runway");
  expect(mark(city, "airport", [17, 41], [26, 47])).toMatch(/^[34] runways$/);
  // Half of it is cleared: the rest holds what fits there.
  act(city, { do: "clear", what: "surface", from: [17, 41], to: [26, 47] });
  expect(runways(city)).toBe(1);
  const city2 = land();
  mark(city2, "airport", [10, 41], [19, 45]);
  act(city2, { do: "clear", what: "surface", from: [14, 41], to: [14, 45] });
  expect(act(city2, { do: "road", kind: "road", from: [14, 41], to: [14, 45] }).ok).toBe(true);
  expect(runways(city2)).toBe(1);
  expect(act(city2, { do: "road", kind: "road", from: [15, 41], to: [15, 45] }).ok).toBe(false);
});

test("an airport without a street is of no use, and says so", () => {
  const city = land();
  expect(mark(city, "airport", [80, 80], [84, 84])).toContain("without a street");
  expect(runways(city)).toBe(0);
});

test("a low bridge halves a pier, and a high one doesn't", () => {
  const city = land(true);
  act(city, { do: "road", kind: "road", from: [30, 40], to: [30, 59] });
  expect(mark(city, "seaport", [31, 54], [34, 55])).toContain("at most 3 from water");
  expect(mark(city, "seaport", [31, 56], [34, 59])).toBe("1 pier");
  expect(piers(city)).toBe(1);
  act(city, { do: "road", kind: "road", from: [20, 59], to: [20, 65] });
  // Ships still come from the other side.
  expect(piers(city)).toBe(1);
  act(city, { do: "road", kind: "road", from: [40, 59], to: [40, 65] });
  expect(piers(city)).toBe(0.5);
  expect(report(city).sites[0]).toMatchObject({ units: 1, works: 0.5, blocked: 1 });
  act(city, { do: "road", kind: "avenue", from: [40, 59], to: [40, 65] });
  expect(piers(city)).toBe(1);
});

test("a lake that ships can't reach is no place for a pier", () => {
  const city = newCity({ name: "Test", seed: 1, map: [tileAt(50, 50), tileAt(51, 50)] });
  expect(mark(city, "seaport", [48, 46], [53, 49])).toContain("No room for a pier");
});

test("touching park tiles are one park, and a bigger one is felt farther", () => {
  const [small, big] = [land(), land()];
  expect(mark(small, "park", [20, 20], [21, 21])).toBe("A park of 4 tiles, felt 4 tiles away");
  mark(big, "park", [20, 20], [21, 29]);
  expect(mark(big, "park", [22, 20], [29, 29])).toBe("A park of 100 tiles, felt 10 tiles away");
  const parks = (city: City, x: number) => {
    act(city, { do: "zone", use: "homes", density: "light", from: [x, 21], to: [x, 21] });
    return explain(city, tileAt(x, 21)).lot!.valueParts.parks;
  };
  expect(parks(small, 23)).toBeGreaterThan(0);
  expect(parks(small, 27)).toBe(0);
  expect(parks(big, 38)).toBeGreaterThan(0);
  expect(parks(big, 40)).toBe(0);
});

test("parts never overlap or leave their land, one part can serve many units, and big land fills fast", () => {
  const tiles: number[] = [];
  for (let y = 5; y < 95; y++)
    for (let x = 5; x < 115; x++) if ((x * 7 + y * 3) % 23) tiles.push(tileAt(x, y));
  const farm = {
    house: { long: 2, wide: 2, serves: 12, shore: 0 },
    field: { long: 3, wide: 2, serves: 1, shore: 0 },
  };
  for (const recipe of [RULES.sites.airport, RULES.sites.seaport, farm]) {
    const start = performance.now();
    const { parts, units } = fill(tiles, recipe, (i) => i % WIDTH < 8);
    expect(performance.now() - start).toBeLessThan(500);
    const used = parts.flatMap(tilesOf);
    expect(new Set(used).size).toBe(used.length);
    expect(used.every((i) => tiles.includes(i))).toBe(true);
    if (recipe !== farm) continue;
    expect(units).toBeGreaterThan(500);
    expect(parts.filter(({ name }) => name === "house").length).toBe(Math.ceil(units / 12));
  }
});

test("rules that make no sense don't stop the game", () => {
  const city = land();
  const runway = { long: 0, wide: 0, serves: 0 };
  act(city, { do: "rules", changes: { sites: { airport: { runway } } } });
  mark(city, "airport", [10, 41], [20, 50]);
  expect(Number.isFinite(report(city).businesses.runway.can)).toBe(true);
});

/** The part of its work that a station can do in the middle of homes this many tiles to each side. */
function share(side: number, type: "police1" | "police3" | "fire1" | "fire3") {
  const city = newCity({ name: "Test", seed: 1, map: "empty", funds: 1e6 });
  for (let y = 50 - side; y <= 50 + side; y += 4)
    act(city, { do: "road", kind: "road", from: [60 - side, y], to: [60 + side, y] });
  act(city, { do: "build", type, at: [59, 51 - side + Math.floor(side / 4) * 4] });
  const [from, to]: [At, At] = [
    [60 - side, 50 - side],
    [60 + side, 50 + side],
  ];
  act(city, { do: "zone", use: "homes", density: "heavy", from, to });
  city.use.forEach((use, i) => use === Use.Homes && (city.level[i] = 5));
  const { serves, people } = report(city).stations[0]!;
  return Math.min(1, serves / people);
}
test("a small station is enough for a town, and in a big city it thins more than a large one", () => {
  for (const kind of ["police", "fire"] as const) {
    expect(share(3, `${kind}1`)).toBe(1);
    expect(share(24, `${kind}1`)).toBeLessThan(0.5);
    expect(share(24, `${kind}3`)).toBeGreaterThan(2 * share(24, `${kind}1`));
  }
  // Tall buildings go without a small one, and not without a large one.
  expect(share(24, "fire1")).toBeLessThan(RULES.growth.fireCover);
  expect(share(24, "fire3")).toBeGreaterThan(RULES.growth.fireCover);
});
test("police and fire stations are 1, 2 and 3 tiles a side, and a larger one reaches farther and is cheaper for each person", () => {
  const { buildings, cover } = RULES;
  for (const kind of ["police", "fire"] as const) {
    const all = ([1, 2, 3] as const).map((n) => ({
      ...buildings[`${kind}${n}`],
      ...cover[`${kind}${n}`],
    }));
    expect(all.map(({ size }) => size)).toEqual([1, 2, 3]);
    // Both kinds work alike.
    expect(all.map(({ reach }) => reach)).toEqual(
      ([1, 2, 3] as const).map((n) => cover[`police${n}`].reach),
    );
    // Most of a big city: a large one in the middle of the map reaches both its long sides.
    expect(all[2]!.reach).toBeGreaterThan(HEIGHT / 2);
    for (const n of [1, 2]) {
      const [smaller, larger] = [all[n - 1]!, all[n]!];
      expect(larger.reach).toBeGreaterThan(smaller.reach);
      expect(larger.price).toBeGreaterThan(smaller.price);
      expect(larger.upkeep).toBeGreaterThan(smaller.upkeep);
      expect(larger.upkeep / larger.serves).toBeLessThan(smaller.upkeep / smaller.serves);
      expect(larger.price / larger.serves).toBeLessThan(smaller.price / smaller.serves);
    }
  }
});

test("a big stadium is cheaper for each fan, and costs a town more than a small one", () => {
  const { buildings, business } = RULES;
  const each = (n: 1 | 2 | 3) =>
    buildings[`stadium${n}`].upkeep / business.sizes[`stadium${n}`].serves;
  expect(each(1)).toBeGreaterThan(each(2));
  expect(each(2)).toBeGreaterThan(each(3));
  expect(buildings.stadium1.upkeep).toBeLessThan(buildings.stadium2.upkeep);
});

test("a stadium makes people want to live here more, and fills Shops near it", () => {
  const start = () => {
    const city = land();
    act(city, { do: "zone", use: "homes", density: "light", from: [10, 41], to: [30, 42] });
    act(city, { do: "zone", use: "shops", density: "light", from: [31, 41], to: [34, 42] });
    act(city, { do: "zone", use: "shops", density: "light", from: [56, 41], to: [59, 42] });
    for (let i = 0; i < 30; i++) step(city);
    return city;
  };
  const [without, city] = [start(), start()];
  act(city, { do: "build", type: "stadium1", at: [35, 41] });
  const fun = (each: City) => explain(each, tileAt(12, 41)).lot!.desire!.parts.fun!;
  expect(fun(without)).toBe(0);
  expect(fun(city)).toBeGreaterThan(0.05);
  const busy = (each: City, x: number) => lifeOf(each).businesses.visitors[tileAt(x, 41)]!;
  expect(busy(city, 33)).toBeGreaterThan(0);
  expect(busy(city, 58)).toBe(0);
});

test("an airport can be undone at once, and also after it was of use", () => {
  const city = land();
  const { funds } = city;
  mark(city, "airport", [10, 41], [14, 45]);
  expect(act(city, { do: "undo" }).ok).toBe(true);
  expect([city.funds, report(city).sites.length]).toEqual([funds, 0]);
  mark(city, "airport", [10, 41], [14, 45]);
  step(city);
  const { price } = act(city, { do: "undo" });
  expect([price, report(city).sites.length]).toEqual([-25 * RULES.land.airport.price, 0]);
});
