import { expect, test } from "vite-plus/test";
import { build, type LotKind } from "../../bench/pen";
import { QUICK } from "../../bench/quick";
import { act, explain, step, Use } from "./index";
import { taxWords } from "./needs";

test("the note on a tax that is too high says why the limit is low, and what would raise it", () => {
  const rises = [
    { part: "safe", by: 2.25 },
    { part: "green", by: 2 },
    { part: "calm", by: 0.04 },
  ];
  expect(taxWords("homes", -3.46, rises)).toBe(
    "That is 3.4 lower than on an average lot, because people differ. It would rise by up to 2.2 with less crime and 2 with more parks or water nearby",
  );
  expect(taxWords("works", 1, [{ part: "trade", by: 4.8 }])).toBe(
    "It would rise by up to 4.8 with airports and seaports",
  );
  expect(taxWords("shops", 1, [])).toBeNull();
});

test("a park raises the tax limit of a home, and by no more than its note says", () => {
  const lot: LotKind = ["homes", "medium"];
  const city = build("Test", (pen) => pen.grid(20, 20, 3, 3, () => lot), 1, QUICK);
  act(city, { do: "taxes", rates: { low: 9, middle: 9, high: 9 } });
  for (let week = 0; week < 5; week++) step(city);
  const i = city.use.findIndex(
    (use, at) => use === Use.Homes && explain(city, at).lot!.needs.includes("parks or water"),
  );
  const before = explain(city, i).lot!;
  const most = Number(/([\d.]+) with more parks/.exec(before.needs)![1]);
  const { x, y } = explain(city, i);
  for (const at of [
    [x - 1, y],
    [x + 1, y],
  ] as const)
    act(city, { do: "park", from: [...at], to: [...at] });
  const rise = explain(city, i).lot!.putsUp.green! - before.putsUp.green!;
  expect(rise).toBeGreaterThan(0);
  expect(rise).toBeLessThanOrEqual(most + 0.1);
});
