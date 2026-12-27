import { expect, test } from "vite-plus/test";
import { QUICK } from "../../bench/quick";
import { act, type City, newCity, pack, report, step, unpack, Use } from "./index";

/** More land for Shops than the homes can fill, and too few Works for their people. */
function town(): City {
  const city = newCity({ name: "Test", seed: 3, map: "empty", funds: 1e6, rules: QUICK });
  for (const action of [
    { do: "road", kind: "road", from: [10, 40], to: [80, 40] },
    { do: "build", type: "coal", at: [82, 40] },
    { do: "zone", use: "homes", density: "medium", from: [10, 38], to: [39, 42] },
    { do: "zone", use: "shops", density: "medium", from: [40, 38], to: [69, 42] },
    { do: "zone", use: "works", density: "light", from: [70, 38], to: [74, 42] },
    { do: "park", from: [40, 43], to: [69, 47] },
    { do: "park", from: [40, 33], to: [69, 37] },
  ] as const)
    expect(act(city, action as Parameters<typeof act>[1])).toMatchObject({ ok: true });
  return city;
}
const kindsOf = (city: City) =>
  [...city.use.keys()]
    .filter((i) => city.use[i] === Use.Shops && city.level[i])
    .map((i) => [i, city.office[i] ? "offices" : "shops"] as const);

test("a lot without shoppers opens as an office, keeps its kind, and a file keeps it too", () => {
  const city = town();
  const other = town();
  let changes = 0;
  let before = new Map(kindsOf(city));
  for (let week = 0; week < 80; week++) {
    step(city);
    step(other);
    const now = new Map(kindsOf(city));
    for (const [i, kind] of now) if (before.has(i) && before.get(i) !== kind) changes++;
    before = now;
  }
  // Only one of them was looked at all the time.
  expect(pack(city)).toBe(pack(other));
  expect(changes).toBe(0);
  const kinds = [...before.values()];
  expect(kinds).toContain("shops");
  expect(kinds).toContain("offices");
  const { filled, budget } = report(city);
  expect(filled.offices).toBeGreaterThan(100);
  expect(budget.brings.offices).toBeGreaterThan(0);

  const opened = unpack(pack(city));
  step(opened);
  step(city);
  expect(pack(opened)).toBe(pack(city));
});

test("a file from before there were offices opens with only Shops", () => {
  const city = town();
  for (let week = 0; week < 60; week++) step(city);
  const file = JSON.parse(pack(city));
  delete file.city.office;
  let sum = 0x811c9dc5;
  for (const each of JSON.stringify(file.city))
    sum = Math.imul(sum ^ each.charCodeAt(0), 0x01000193);
  file.checksum = sum >>> 0;
  const opened = unpack(JSON.stringify(file));
  expect(report(opened).filled.offices).toBe(0);
  step(opened);
});
