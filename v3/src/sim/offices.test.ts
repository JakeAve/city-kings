import { expect, test } from "vite-plus/test";
import { QUICK } from "../../bench/quick";
import {
  act,
  type City,
  explain,
  newCity,
  pack,
  report,
  step,
  tileAt,
  unpack,
  Use,
  xOf,
  yOf,
} from "./index";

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
  const empty = tileAt(40, 38);
  for (let week = 0; week < 80; week++) {
    // Both ask who would come to an empty lot, and the other town is never asked.
    report(city);
    explain(city, empty);
    step(city);
    step(other);
    const now = new Map(kindsOf(city));
    for (const [i, kind] of now) if (before.has(i) && before.get(i) !== kind) changes++;
    before = now;
  }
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

test("undo brings offices back or takes them away with their building", () => {
  const city = town();
  const grow = (weeks: number) => {
    for (let week = 0; week < weeks; week++) step(city);
  };
  const officesIn = (from: number, to: number) =>
    [...city.office.keys()].filter((i) => city.office[i] && xOf(i) >= from && xOf(i) <= to);
  const undo = () => expect(act(city, { do: "undo" })).toMatchObject({ ok: true });
  grow(40);
  const before = officesIn(40, 69);
  expect(before.length).toBeGreaterThan(0);

  // What was cleared comes back as it was.
  act(city, { do: "clear", what: "surface", from: [40, 38], to: [69, 39] });
  expect(officesIn(40, 69).length).toBeLessThan(before.length);
  const levels = city.level.slice();
  undo();
  expect(officesIn(40, 69)).toEqual(before);
  expect(city.level).not.toEqual(levels);

  // Another density keeps what stands there, also when it is taken back weeks later.
  act(city, { do: "zone", use: "shops", density: "heavy", from: [40, 38], to: [69, 42] });
  expect(officesIn(40, 69)).toEqual(before);
  grow(10);
  const later = officesIn(40, 69);
  undo();
  expect(officesIn(40, 69)).toEqual(later);
  expect(later.every((i) => city.level[i])).toBe(true);

  // Offices on land that turns back into what it was go with it.
  act(city, { do: "clear", what: "surface", from: [40, 38], to: [69, 39] });
  act(city, { do: "zone", use: "shops", density: "medium", from: [40, 38], to: [69, 39] });
  grow(40);
  const inRows = () => officesIn(40, 69).filter((i) => yOf(i) <= 39);
  expect(inRows().length).toBeGreaterThan(0);
  undo();
  expect(inRows()).toEqual([]);
  expect([...city.office.keys()].every((i) => !city.office[i] || city.level[i])).toBe(true);
});
