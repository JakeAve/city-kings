import { expect, test } from "vite-plus/test";
import { act, type Action, type City, newCity, report, RULES, step, tileAt, Use } from "./index";
import { lifeOf } from "./world";

/** A street with Shops along a lake. The lake begins at row 45. */
function shore(...more: Action[]): City {
  const map = Array.from({ length: 40 * 10 }, (_, n) => tileAt(n % 40, 45 + Math.floor(n / 40)));
  const city = newCity({ name: "Test", seed: 5, map, funds: 1e6 });
  for (const action of [
    { do: "road", kind: "road", from: [5, 41], to: [30, 41] },
    { do: "zone", use: "homes", density: "medium", from: [5, 38], to: [18, 40] },
    { do: "zone", use: "shops", density: "medium", from: [19, 38], to: [30, 40] },
    { do: "build", type: "gas", at: [31, 41] },
    { do: "build", type: "tower", at: [31, 38] },
    ...more,
  ] as Action[])
    expect(act(city, action)).toMatchObject({ ok: true });
  for (let week = 0; week < 8; week++) step(city);
  return city;
}
const beach: Action = { do: "park", from: [18, 43], to: [27, 44] };
const wayOut: Action = { do: "road", kind: "road", from: [0, 41], to: [4, 41] };
const rail: Action = { do: "track", kind: "rail", from: [0, 36], to: [10, 36] };

test("visitors need something to come for and a way into the city, by road or rail", () => {
  expect(report(shore(wayOut)).visitors).toMatchObject({ wants: 0, come: 0 });
  const cutOff = report(shore(beach)).visitors;
  expect(cutOff).toMatchObject({ can: 0, come: 0 });
  expect(cutOff.for.beaches).toBeGreaterThan(0);
  // A track along the edge leads nowhere.
  const along: Action = { do: "track", kind: "rail", from: [0, 20], to: [0, 35] };
  expect(report(shore(beach, along)).visitors.can).toBe(0);
  const farBeach: Action = { do: "park", from: [0, 43], to: [2, 44] };
  expect(report(shore(farBeach, wayOut)).visitors.for.beaches).toBe(0);
  for (const way of [wayOut, rail]) {
    const { wants, can, come } = report(shore(beach, way)).visitors;
    expect(come).toBe(Math.min(wants, can));
    expect(come).toBeGreaterThan(0);
  }
});

test("every visitor shops once, in Shops near the beach", () => {
  const city = shore(beach, wayOut);
  const { visitors } = lifeOf(city).businesses;
  const shops = [...city.use.keys()].filter((i) => city.use[i] === Use.Shops && city.level[i]);
  const holds = RULES.land.holds.shops;
  const all = shops.reduce((sum, i) => sum + visitors[i]! * holds[city.level[i]!]!, 0);
  expect(all / report(city).visitors.come).toBeCloseTo(1, 3);
  expect(visitors[tileAt(20, 90)]).toBe(0);
});

test("dirty air empties a beach, heritage sites draw people too", () => {
  const clean = shore(beach, wayOut);
  const dirty = shore(beach, wayOut, { do: "airport", from: [28, 42], to: [38, 44] });
  expect(report(dirty).visitors.for.beaches).toBeLessThan(report(clean).visitors.for.beaches * 0.8);
  act(clean, { do: "heritage", on: true, from: [5, 38], to: [30, 40] });
  expect(report(clean).visitors.for.heritage).toBeGreaterThan(0);
});

test("at the highest price nobody comes, from elsewhere neither", () => {
  const city = shore(beach, wayOut, { do: "build", type: "stadium1", at: [20, 34] });
  expect(report(city).visitors.for.stadiums).toBeGreaterThan(0);
  act(city, { do: "price", business: "stadium", share: 1 });
  expect(report(city).visitors.for.stadiums).toBe(0);
});
