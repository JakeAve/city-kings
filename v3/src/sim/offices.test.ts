import { expect, test } from "vite-plus/test";
import { QUICK } from "../../bench/quick";
import { RULES } from "../balance";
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

/** Homes beside Retail and Office land, with parks around both and a few Works. */
function town(use: "offices" | "shops" = "offices"): City {
  const city = newCity({ name: "Test", seed: 3, map: "empty", funds: 1e6, rules: QUICK });
  for (const action of [
    { do: "road", kind: "road", from: [10, 40], to: [80, 40] },
    { do: "build", type: "coal", at: [82, 40] },
    { do: "zone", use: "homes", density: "medium", from: [10, 38], to: [39, 42] },
    { do: "zone", use: "shops", density: "medium", from: [40, 38], to: [54, 42] },
    { do: "zone", use, density: "medium", from: [55, 38], to: [69, 42] },
    { do: "zone", use: "works", density: "light", from: [70, 38], to: [74, 42] },
    { do: "park", from: [40, 43], to: [69, 47] },
    { do: "park", from: [40, 33], to: [69, 37] },
  ] as const)
    expect(act(city, action as Parameters<typeof act>[1])).toMatchObject({ ok: true });
  return city;
}
const lotsOn = (city: City, from: number, to: number) =>
  [...city.use.keys()].filter(
    (i) => city.use[i] === Use.Shops && xOf(i) >= from && xOf(i) <= to && yOf(i) !== 40,
  );
const grow = (city: City, weeks: number) => {
  for (let week = 0; week < weeks; week++) step(city);
};

test("a lot only opens as what it was zoned for, and a file keeps it", () => {
  const city = town();
  grow(city, 80);
  expect(lotsOn(city, 40, 54).every((i) => !city.office[i])).toBe(true);
  expect(lotsOn(city, 55, 69).every((i) => city.office[i])).toBe(true);
  const { filled, budget } = report(city);
  expect(filled.shops).toBeGreaterThan(0);
  expect(filled.offices).toBeGreaterThan(0);
  expect(budget.brings.offices).toBeGreaterThan(0);
  expect(explain(city, tileAt(42, 39)).is).toBe("shops");
  expect(explain(city, tileAt(60, 39)).is).toBe("offices");

  const opened = unpack(pack(city));
  step(opened);
  step(city);
  expect(pack(opened)).toBe(pack(city));
});

test("offices have a tax of their own, and in an older file that of Shops", () => {
  const city = town();
  grow(city, 60);
  act(city, { do: "taxes", rates: { shops: 7 } });
  const { shops, offices } = report(city).budget.brings;
  act(city, { do: "taxes", rates: { offices: 0 } });
  const after = report(city).budget.brings;
  expect(offices).toBeGreaterThan(0);
  expect(after).toMatchObject({ shops, offices: 0 });
  delete (city.taxes as Partial<City["taxes"]>).offices;
  expect(unpack(pack(city)).taxes).toMatchObject({ shops: 7, offices: 7 });
});

test("a city without people of high or middle income has no work for offices", () => {
  const city = town();
  const officeWorkers = { middle: 0, high: 0 };
  const changes = { ...QUICK, growth: { ...QUICK.growth, officeWorkers } };
  expect(act(city, { do: "rules", changes })).toMatchObject({ ok: true });
  grow(city, 60);
  expect(report(city).filled.offices).toBe(0);
  expect(explain(city, tileAt(56, 39)).lot!.needs).toContain("people of high or middle income");
});

test("offices that open together on a new street keep to the limit too", () => {
  const officeWorkers = { middle: 0.02, high: 0.02 };
  const city = town();
  act(city, { do: "rules", changes: { ...QUICK, growth: { ...QUICK.growth, officeWorkers } } });
  act(city, { do: "road", kind: "road", from: [10, 60], to: [80, 60] });
  act(city, { do: "road", kind: "road", from: [10, 40], to: [10, 60] });
  act(city, { do: "zone", use: "offices", density: "medium", from: [12, 58], to: [69, 62] });
  let most = 0;
  for (let week = 0; week < 60; week++) {
    step(city);
    const jobs = [...city.use.keys()].reduce(
      (sum, i) => sum + (city.office[i] ? RULES.land.holds.shops[city.level[i]!]! : 0),
      0,
    );
    most = Math.max(most, jobs - report(city).people * 0.02);
  }
  expect(report(city).filled.offices).toBeGreaterThan(0);
  expect(most).toBeLessThan(6);
});

test("offices close a few at a time when the people for them leave", () => {
  const city = town();
  grow(city, 80);
  const before = report(city).filled.offices;
  const officeWorkers = { middle: 0, high: 0 };
  act(city, { do: "rules", changes: { ...QUICK, growth: { ...QUICK.growth, officeWorkers } } });
  grow(city, 5);
  expect(report(city).filled.offices).toBeGreaterThan(0);
  grow(city, 150);
  expect(report(city).filled.offices).toBeLessThan(before / 4);
});

test("a building stays when its land is zoned for the other", () => {
  const city = town();
  grow(city, 80);
  const [built] = lotsOn(city, 55, 69).filter((i) => city.level[i]);
  const at = [xOf(built!), yOf(built!)] as const;
  act(city, { do: "zone", use: "shops", density: "medium", from: at, to: at });
  expect(city.office[built!]).toBe(1);
  expect(city.level[built!]).toBeGreaterThan(0);
});

test("undo gives the land back what it was, and offices built since go", () => {
  const city = town("shops");
  const zoneOffices = {
    do: "zone",
    use: "offices",
    density: "medium",
    from: [55, 38],
    to: [69, 42],
  } as const;
  const isRetail = () => lotsOn(city, 55, 69).every((i) => !city.office[i]);
  act(city, zoneOffices);
  expect(isRetail()).toBe(false);
  act(city, { do: "undo" });
  expect(isRetail()).toBe(true);
  act(city, zoneOffices);
  grow(city, 10);
  expect(lotsOn(city, 55, 69).some((i) => city.level[i])).toBe(true);
  expect(act(city, { do: "undo" })).toMatchObject({ ok: true });
  expect(isRetail()).toBe(true);
  expect(lotsOn(city, 55, 69).every((i) => !city.level[i])).toBe(true);
});
