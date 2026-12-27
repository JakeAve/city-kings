import { expect, test } from "vite-plus/test";
import { QUICK } from "../../bench/quick";
import {
  act,
  type Action,
  type At,
  type City,
  explain,
  newCity,
  pack,
  quote,
  report,
  step,
  tileAt,
  TOOLS,
  unpack,
} from "./index";

const [FROM, TO]: At[] = [
  [40, 37],
  [62, 43],
];
/** A small town whose lots are all between `FROM` and `TO`. */
function town(): City {
  const city = newCity({ name: "Test", seed: 3, map: "empty", funds: 1e6, rules: QUICK });
  for (const action of [
    { do: "road", kind: "road", from: [40, 40], to: [66, 40] },
    { do: "zone", use: "homes", density: "medium", from: FROM, to: [51, 43] },
    { do: "zone", use: "shops", density: "medium", from: [52, 37], to: [56, 43] },
    { do: "zone", use: "works", density: "medium", from: [57, 37], to: TO },
    { do: "build", type: "gas", at: [66, 41] },
    { do: "build", type: "tower", at: [66, 38] },
  ] as Action[])
    expect(act(city, action)).toMatchObject({ ok: true });
  return pass(city, 12);
}
function pass(city: City, weeks: number): City {
  for (let i = 0; i < weeks; i++) step(city);
  return city;
}
const mark = (on: boolean, from = FROM, to = TO): Action => ({ do: "heritage", on, from, to });
const taxes = (n: number): Action => ({
  do: "taxes",
  rates: { low: n, middle: n, high: n, shops: n, works: n },
});
const sizes = (city: City) => report(city).heritage.map(({ level }) => level);
const used = (city: City) => report(city).heritage.reduce((sum, each) => sum + each.used, 0);

test("a heritage site keeps its size, stands empty when people leave, and fills again", () => {
  const city = town();
  const twin = unpack(pack(city));
  expect(act(city, mark(true))).toMatchObject({ ok: true, price: 0 });
  const [kept, kinds] = [sizes(city), city.kind.slice()];
  expect(new Set(report(city).heritage.map(({ is }) => is))).toEqual(
    new Set(["homes", "shops", "works"]),
  );
  // Some could still grow, and in the twin they do.
  expect(Math.min(...kept)).toBeLessThan(3);
  pass(twin, 30);
  pass(city, 30);
  const over = report(city).heritage.filter(({ level, used }) => used > level);
  expect(over).toEqual([]);
  const { x, y } = report(city).heritage.find(({ level }) => level < 3)!;
  expect(explain(city, tileAt(x, y)).lot?.next.at(0)?.need).toBe("heritage");
  expect(twin.level.some((level, i) => level > (city.heritage[i] || 9))).toBe(true);

  act(city, taxes(20));
  pass(city, 120);
  expect(used(city)).toBe(0);
  expect(sizes(city)).toEqual(kept);
  // Nothing may take the empty sites, and the file remembers them.
  const opened = unpack(pack(city));
  expect(sizes(opened)).toEqual(kept);
  act(opened, taxes(7));
  pass(opened, 60);
  expect(used(opened)).toBeGreaterThan(kept.reduce((sum, n) => sum + n, 0) / 2);
  expect(sizes(opened)).toEqual(kept);
  expect(opened.kind).toEqual(kinds);
});

test("no tool changes a heritage site, also when it is empty", () => {
  const city = town();
  act(city, mark(true));
  const { x, y } = report(city).heritage[0]!;
  const i = tileAt(x, y);
  for (const level of [city.level[i]!, 0]) {
    city.level[i] = level;
    const now = () => [city.use[i], city.kind[i], city.level[i], city.heritage[i]];
    const before = now();
    for (const { name, drag, action } of TOOLS) {
      if (name === "heritage: end") continue;
      act(city, action([x, y], drag === "line" ? [x, y - 1] : [x, y]));
      expect([name, ...now()]).toEqual([name, ...before]);
    }
  }
  for (const next of [
    { do: "clear", what: "surface", from: FROM, to: TO },
    { do: "zone", use: "shops", density: "heavy", from: [x, y], to: [x, y] },
    { do: "road", kind: "road", from: [x, y], to: [x, y] },
    { do: "build", type: "police1", at: [x, y] },
    { do: "powerLine", from: [x, y], to: [x, y] },
    { do: "track", kind: "rail", from: [x, y], to: [x, y] },
  ] as Action[])
    expect(quote(city, next).why).toContain(`heritage site is in the way at ${x}, ${y}`);

  expect(act(city, mark(false)).ok).toBe(true);
  expect(report(city).heritage).toEqual([]);
  expect(act(city, { do: "clear", what: "surface", from: FROM, to: TO }).ok).toBe(true);
  expect(act(city, mark(true)).why).toContain("no homes, Shops or Works");
});

test("a mark can be undone later, and undoing its end brings a building back to the size it kept", () => {
  const city = town();
  act(city, mark(true));
  const kept = sizes(city);
  pass(city, 3);
  expect(act(city, { do: "undo" }).ok).toBe(true);
  expect(sizes(city)).toEqual([]);

  act(city, mark(true));
  act(city, mark(false));
  expect(act(city, { do: "undo" }).ok).toBe(true);
  expect(sizes(city).length).toBeGreaterThanOrEqual(kept.length);
  const [then, before] = [sizes(city), city.heritage.slice()];
  act(city, mark(false));
  pass(city, 30);
  expect(city.level.some((level, i) => before[i]! && level > before[i]!)).toBe(true);
  expect(act(city, { do: "undo" }).ok).toBe(true);
  expect(sizes(city)).toEqual(then);
  expect(city.level.some((level, i) => before[i]! && level > before[i]!)).toBe(false);
});
