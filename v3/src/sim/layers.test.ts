import { expect, test } from "vite-plus/test";
import { act, type Action, type City, explain, layers, newCity, pack, report, step } from "./index";

/** Two rows of homes with Works, far from each other. Only the left one may have Shops. */
function twoTowns(more: Action[] = []): City {
  const city = newCity({ name: "Test", seed: 3, map: "empty", funds: 1e6 });
  for (const action of [
    { do: "road", kind: "road", from: [5, 10], to: [30, 10] },
    { do: "road", kind: "road", from: [80, 80], to: [110, 80] },
    { do: "zone", use: "homes", density: "light", from: [5, 11], to: [15, 12] },
    { do: "zone", use: "works", density: "light", from: [16, 11], to: [22, 12] },
    { do: "zone", use: "homes", density: "light", from: [80, 81], to: [90, 82] },
    { do: "zone", use: "works", density: "light", from: [91, 81], to: [98, 82] },
    { do: "build", type: "gas", at: [26, 12] },
    { do: "build", type: "gas", at: [101, 82] },
    ...more,
  ] as Action[])
    expect(act(city, action)).toMatchObject({ ok: true });
  // Until both towns have settled: while they grow, the Shops lack shoppers in some weeks only.
  for (let n = 0; n < 60; n++) step(city);
  return city;
}

test("homes without a Shop in reach stand out from other homes and from land without people", () => {
  const city = twoTowns([
    { do: "zone", use: "shops", density: "light", from: [5, 7], to: [30, 9] },
  ]);
  const lived = [...city.level.keys()].filter((i) => city.use[i] === 2 && city.level[i]);
  const { homesWithoutShop: shop, homesWithoutWork: work } = layers(city);
  const of = (isLeft: boolean) =>
    lived.filter((i) => i % 120 < 60 === isLeft).map((i) => Math.round(shop![i]!));
  expect(Math.min(...of(true))).toBeLessThan(50);
  expect(new Set(of(false))).toEqual(new Set([100]));
  expect(shop!.filter((n) => !Number.isNaN(n)).length).toBe(lived.length);
  expect(work!.filter((n) => !Number.isNaN(n)).length).toBe(lived.length);

  // Empty Shops lots that lack shoppers say where they are, and no other lot does.
  const said = [...city.use.keys()]
    .filter((i) => city.use[i] === 3 && !city.level[i])
    .map((i) => explain(city, i).lot!)
    .filter(({ next }) => next.find(({ ok }) => !ok)?.need === "shoppers")
    .map(({ needs }) => needs);
  expect(said.length).toBeGreaterThan(0);
  for (const needs of said)
    expect(needs).toMatch(/\. Most people without a Shop in reach live around (8\d|90), 8[12]$/);
  expect(explain(city, lived[0]!).lot!.needs).not.toContain("without a Shop");
});

test("asking about a city never changes what happens next", () => {
  const [asked, left] = [twoTowns(), twoTowns()];
  for (let n = 0; n < 20; n++) {
    report(asked);
    layers(asked);
    for (const i of asked.use.keys()) if (asked.use[i]) explain(asked, i);
    step(asked);
    step(left);
  }
  expect(pack(asked)).toBe(pack(left));
});
