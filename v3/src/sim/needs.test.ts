import { expect, test } from "vite-plus/test";
import { build, type LotKind } from "../../bench/pen";
import { QUICK } from "../../bench/quick";
import { act, explain, RULES, step, Use } from "./index";
import { taxLeaves } from "./income";
import { desireWords } from "./needs";

test("the note on a low desire says what would raise it, the most first", () => {
  const rises = [
    { part: "safe", by: 0.125 },
    { part: "tax", by: 0.1 },
    { part: "calm", by: 0.004 },
  ];
  expect(desireWords("homes", rises)).toBe(
    "It would rise by up to 12 with less crime and 10 with a lower tax",
  );
  expect(desireWords("works", [{ part: "trade", by: 0.24 }])).toBe(
    "It would rise by up to 24 with airports and seaports",
  );
  expect(desireWords("shops", [])).toBeNull();
});

test("tax: low incomes mind it last and then at once, high ones little until it is steep", () => {
  const left = (who: "low" | "middle" | "high", rate: number) => taxLeaves(RULES, who, rate, 0);
  expect([left("low", 9), left("middle", 8), left("high", 10)]).toEqual([1, 1, 1]);
  expect(left("low", 11)).toBeLessThan(0.5);
  expect(left("middle", 11)).toBeGreaterThan(0.6);
  expect(left("high", 14)).toBeGreaterThan(0.8);
  expect([left("low", 12), left("middle", 14), left("high", 18)]).toEqual([0, 0, 0]);
});

test("a park raises the desire for a home", () => {
  const lot: LotKind = ["homes", "medium"];
  const city = build(
    "Test",
    (pen) => {
      pen.grid(20, 20, 3, 3, () => lot);
      // Without power only low incomes come, and they do not ask for parks.
      pen.put("gas", 42, 20);
    },
    1,
    QUICK,
  );
  act(city, { do: "taxes", rates: { low: 9, middle: 9, high: 9 } });
  for (let week = 0; week < 5; week++) step(city);
  const i = city.use.findIndex(
    (use, at) => use === Use.Homes && explain(city, at).lot!.desire!.parts.green === 0,
  );
  const before = explain(city, i).lot!;
  const { x, y } = explain(city, i);
  for (const at of [
    [x - 1, y],
    [x + 1, y],
  ] as const) {
    act(city, { do: "clear", what: "surface", from: [...at], to: [...at] });
    act(city, { do: "park", from: [...at], to: [...at] });
  }
  const rise = explain(city, i).lot!.desire!.parts.green! - before.desire!.parts.green!;
  expect(rise).toBeGreaterThan(0);
});
