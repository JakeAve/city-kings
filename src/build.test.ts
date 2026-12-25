import { expect, test } from "vite-plus/test";
import { DAYS_IN_YEAR, PRICES } from "./balance";
import { areaOf, build, canUndo, tally, undo, type Tool } from "./build";
import { cityOf as city } from "./test-city";
import type { City } from "./city";
import { toFiles } from "./kings";

const rows = (from: City): string[] => JSON.parse(toFiles(from)["map.kings"]!).tiles;

/** Drags a tool from one tile to another, each written as [col, row]. */
function drag(on: City, tool: Tool, [c1, r1]: number[], [c2, r2]: number[]) {
  const area = areaOf(tool, { col: c1!, row: r1! }, { col: c2!, row: r2! });
  return { ...tally(on, tool, area), before: build(on, tool, area) };
}

test("a road is a straight line, the way the drag went farther", () => {
  const on = city("....", "....", "....");
  drag(on, "road", [0, 1], [3, 2]);
  drag(on, "road", [2, 2], [1, 0]);
  expect(rows(on)).toEqual(["..#.", "####", "..#."]);
});

test("a zone fills a rectangle from any corner to any other, and goes around roads", () => {
  const drags = [
    { from: [0, 0], to: [2, 2] },
    { from: [2, 2], to: [0, 0] },
    { from: [2, 0], to: [0, 2] },
  ];
  for (const { from, to } of drags) {
    const on = city("....", "####", "SW..");
    expect(drag(on, "homes", from, to)).toMatchObject({ changed: 6, roads: 3 });
    expect(rows(on)).toEqual(["HHH.", "####", "HHH."]);
  }
});

test("a road goes over anything", () => {
  const on = city(".HSW#");
  expect(drag(on, "road", [0, 0], [4, 0])).toMatchObject({ changed: 4, roads: 0 });
  expect(rows(on)).toEqual(["#####"]);
});

test("bulldoze clears everything in its rectangle and nothing outside it", () => {
  const on = city("HS#", "W.#", "###");
  expect(drag(on, "bulldoze", [0, 0], [1, 1])).toMatchObject({ changed: 3, roads: 0 });
  expect(rows(on)).toEqual(["..#", "..#", "###"]);
});

test("a park goes on anything but roads, and zones go around it", () => {
  const on = city(".HW#", "...P");
  on.sizes = [0, 3, 0, 0, 0, 0, 0, 0];
  const { before, ...park } = drag(on, "park", [0, 0], [3, 0]);
  expect(park).toMatchObject({ changed: 3, cleared: 1, roads: 1, cost: 3 * PRICES.park });
  expect([rows(on), on.sizes]).toEqual([["PPP#", "...P"], Array(8).fill(0)]);
  expect(drag(on, "homes", [0, 0], [3, 1])).toMatchObject({ changed: 3, roads: 1, parks: 4 });
  expect(rows(on)).toEqual(["PPP#", "HHHP"]);
  expect(drag(on, "road", [0, 0], [3, 0])).toMatchObject({ changed: 3, clearedParks: 3 });
  expect(drag(on, "bulldoze", [3, 1], [3, 1])).toMatchObject({
    changed: 1,
    cost: 0,
    clearedParks: 1,
  });
  expect(rows(on)).toEqual(["####", "HHH."]);

  const back = city(".HW#", "...P");
  back.sizes = [0, 3, 0, 0, 0, 0, 0, 0];
  const funds = back.money.funds;
  undo(back, drag(back, "park", [0, 0], [3, 0]).before!);
  expect([rows(back), back.sizes[1], back.money.funds]).toEqual([[".HW#", "...P"], 3, funds]);
  expect(before!.cost).toBe(3 * PRICES.park);
});

test("a build that changes nothing leaves nothing to undo", () => {
  const on = city("##", "HH");
  expect(drag(on, "homes", [0, 0], [1, 1])).toMatchObject({ changed: 0, roads: 2, before: null });
});

test("undoing every build, latest first, brings back the city", () => {
  const start = ["H.#.", ".SW.", "...#"];
  const on = city(...start);
  const done = [
    drag(on, "road", [0, 0], [0, 2]),
    drag(on, "shops", [0, 0], [3, 2]),
    drag(on, "bulldoze", [1, 1], [3, 2]),
  ];
  expect(rows(on)).not.toEqual(start);
  for (const { before } of done.reverse()) undo(on, before!);
  expect(rows(on)).toEqual(start);
});

test("a zone goes around another zone's buildings, and changes the empty lots between them", () => {
  const on = city("HHHS#");
  on.sizes = [0, 2, 0, 3, 0];
  expect(drag(on, "works", [0, 0], [4, 0])).toMatchObject({
    changed: 2,
    cleared: 0,
    roads: 1,
    buildings: 2,
  });
  expect([rows(on), on.sizes]).toEqual([["WHWS#"], [0, 2, 0, 3, 0]]);
});

test("marking a zone again leaves its buildings alone", () => {
  const on = city("HH");
  on.sizes = [1, 3];
  expect(drag(on, "homes", [0, 0], [1, 0])).toMatchObject({ changed: 0, buildings: 0 });
  expect(on.sizes).toEqual([1, 3]);
});

test("roads and bulldozing clear buildings, and undo brings them back", () => {
  for (const tool of ["road", "bulldoze"] as const) {
    const on = city("HSW.");
    on.sizes = [1, 0, 3, 0];
    const { cleared, before } = drag(on, tool, [0, 0], [3, 0]);
    expect([cleared, on.sizes]).toEqual([2, [0, 0, 0, 0]]);
    undo(on, before!);
    expect([rows(on), on.sizes]).toEqual([["HSW."], [1, 0, 3, 0]]);
  }
});

test("undo leaves every lot the build didn't change as time has made it", () => {
  const on = city("H.");
  const { before } = drag(on, "homes", [0, 0], [1, 0]);
  on.sizes = [2, 1];
  undo(on, before!);
  expect([rows(on), on.sizes]).toEqual([["H."], [2, 0]]);
});

test("a build can be undone for a year", () => {
  const on = city("..");
  on.day = 100;
  const { before } = drag(on, "homes", [0, 0], [1, 0]);
  on.day += DAYS_IN_YEAR;
  expect(canUndo(on, before!)).toBe(true);
  on.day++;
  expect(canUndo(on, before!)).toBe(false);
});
