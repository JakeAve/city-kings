import { expect, test } from "vite-plus/test";
import {
  act,
  type Action,
  type At,
  type City,
  explain,
  newCity,
  quote,
  report,
  RULES,
  tileAt,
  WIDTH,
} from "./index";
import { fill, tilesOf } from "./sites";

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
