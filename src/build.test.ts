import { expect, test } from "vite-plus/test";
import { DAYS_IN_YEAR, PRICES, SIDES, START_FUNDS } from "./balance";
import { areaOf, build, canUndo, tally, TOOLS, undo, type Tool } from "./build";
import { cityOf as city } from "./test-city";
import { bigBuildings, isBig, type City } from "./city";
import { fromFiles, toFiles } from "./kings";

const rows = (from: City): string[] => JSON.parse(toFiles(from)["map.kings"]!).tiles;

/** Drags a tool from one tile to another, each written as [col, row]. */
function drag(on: City, tool: Tool, [c1, r1]: number[], [c2, r2]: number[]) {
  const area = areaOf(on, tool, { col: c1!, row: r1! }, { col: c2!, row: r2! });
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

/** Puts one down with a click, at the lot its middle would be on. */
const place = (on: City, tool: "coal" | "solar", at: number[]) => drag(on, tool, at, at);

test("a building of several lots goes down whole, wherever the drag ends, and never leaves the map", () => {
  const at = (tool: Tool, col: number, row: number) =>
    areaOf({ width: 9, height: 7 }, tool, { col: 0, row: 0 }, { col, row });
  expect(at("coal", 4, 3)).toEqual({ left: 3, top: 2, right: 5, bottom: 4 });
  expect(at("coal", 0, 0)).toEqual({ left: 0, top: 0, right: 2, bottom: 2 });
  expect(at("coal", 8, 6)).toEqual({ left: 6, top: 4, right: 8, bottom: 6 });
  expect(at("solar", 4, 3)).toEqual({ left: 3, top: 2, right: 6, bottom: 5 });
  expect(at("solar", 8, 6)).toEqual({ left: 5, top: 3, right: 8, bottom: 6 });

  const tiny = city("..", "..");
  expect(place(tiny, "coal", [0, 0])).toMatchObject({ blocked: true, changed: 0, before: null });
  expect(rows(tiny)).toEqual(["..", ".."]);
});

test("it costs one price, clears what grows there, and undo brings everything back", () => {
  const on = city("HP.#", "SW.#", "...#");
  on.sizes = [3, 0, 0, 0, 1, 2, 0, 0, 0, 0, 0, 0];
  on.money.freePlant = false;
  const [land, sizes, funds] = [rows(on), [...on.sizes], on.money.funds];
  const { before, ...result } = place(on, "coal", [1, 1]);
  expect(result).toMatchObject({ changed: 9, cleared: 3, clearedParks: 1, cost: PRICES.coal });
  expect(rows(on)).toEqual(["CCC#", "CCC#", "CCC#"]);
  expect([on.sizes, on.money.funds]).toEqual([Array(12).fill(0), funds - PRICES.coal]);
  undo(on, before!);
  expect([rows(on), on.sizes, on.money.funds]).toEqual([land, sizes, funds]);
});

test("a road or another big building in the way stops it, and so does a price that is too high", () => {
  for (const start of [
    ["...", "..#", "..."],
    ["....", "CCC.", "CCC.", "CCC."],
  ]) {
    const on = city(...start);
    expect(place(on, "coal", [1, 1])).toMatchObject({
      blocked: true,
      changed: 0,
      cost: 0,
      before: null,
    });
    expect(rows(on)).toEqual(start);
  }
  const poor = city("...", "...", "...");
  poor.money.freePlant = false;
  poor.money.funds = PRICES.coal - 1;
  expect(place(poor, "coal", [1, 1])).toMatchObject({ blocked: false, before: null });
  expect(rows(poor)).toEqual(["...", "...", "..."]);
});

test("everything but a bulldoze goes around it", () => {
  const start = [".....", ".CCC.", ".CCC.", ".CCC.", "....."];
  for (const [tool, letter] of [
    ["road", "#"],
    ["homes", "H"],
    ["park", "P"],
  ] as const) {
    const on = city(...start);
    const { changed, big } = drag(on, tool, [0, 2], [4, 2]);
    expect([changed, big.length]).toEqual([2, 1]);
    expect(rows(on)[2]).toBe(`${letter}CCC${letter}`);
  }
});

test("bulldozing any lot of it clears all of it and nothing else, and undo brings it back whole", () => {
  const start = ["HCCCCCC", ".CCCCCC", ".CCCCCC", "......."];
  for (let row = 0; row < 3; row++)
    for (const [col, left] of [
      [1, "....CCC"],
      [6, ".CCC..."],
    ] as const) {
      const on = city(...start);
      const { before, ...result } = drag(on, "bulldoze", [col, row], [col, row]);
      expect(result).toMatchObject({ changed: 9, cost: 0 });
      expect(result.big).toHaveLength(1);
      expect(rows(on)[1]).toBe(left);
      undo(on, before!);
      expect(rows(on)).toEqual(start);
    }
  // A drag over both clears both, and what else it covers.
  const on = city(...start);
  expect(drag(on, "bulldoze", [0, 0], [4, 0])).toMatchObject({ changed: 19 });
  expect(rows(on)).toEqual([".......", ".......", ".......", "......."]);
});

test("big buildings that touch are told apart, and one that isn't whole is found out", () => {
  const found = (...map: string[]) =>
    bigBuildings(city(...map))?.map(({ kind, left, top }) => `${kind} ${left},${top}`);
  expect(found("CCC....", "CCCCCC.", "CCCCCC.", "...CCC.")).toEqual(["coal 0,0", "coal 3,1"]);
  expect(found("CCCLLLL", "CCCLLLL", "CCCLLLL", "CCCLLLL", "CCC....", "CCC....")).toEqual([
    "coal 0,0",
    "solar 3,0",
    "coal 0,3",
  ]);
  for (const map of [
    ["CC", "CC"],
    ["CCC", "CCC"],
    [".CC", ".CC", ".CC"],
    ["CCC", "C.C", "CCC"],
    ["CCCC", "CCC.", "CCC."],
    ["CCCC", "CCCC", "CCCC"],
    ["LLL.", "LLL.", "LLL."],
  ]) {
    expect(found(...map)).toBe(undefined);
    const { "map.kings": text, ...files } = toFiles(city(...map));
    expect(() => fromFiles({ ...files, "map.kings": text! }, "Test")).toThrow(
      "map.kings can't be read.",
    );
  }
});

test("however builds follow each other, every big building stays whole, and undo goes all the way back", () => {
  const on = city(...Array<string>(20).fill(".".repeat(20)));
  on.money.funds = 1e9;
  const start = toFiles(on);
  const done = [];
  let mix = 1;
  const next = (below: number) => (mix = (mix * 48271) % 2147483647) % below;
  for (let turn = 0; turn < 600; turn++) {
    const tool = TOOLS[next(TOOLS.length)]!;
    const from = [next(20), next(20)];
    const { before } = drag(on, tool, from, [
      Math.min(19, from[0]! + next(5)),
      Math.min(19, from[1]! + next(5)),
    ]);
    if (before) done.push(before);
    const big = bigBuildings(on);
    expect(big).not.toBe(null);
    const lots = big!.reduce((sum, { kind }) => sum + SIDES[kind] ** 2, 0);
    expect(on.tiles.filter(isBig)).toHaveLength(lots);
  }
  expect(done.length).toBeGreaterThan(300);
  for (const before of done.reverse()) undo(on, before);
  const { "map.kings": map, "buildings.kings": sizes } = toFiles(on);
  expect([map, sizes, on.money.funds]).toEqual([start["map.kings"], start["buildings.kings"], 1e9]);
});

test("a main road goes over roads and all they go over, and only a bulldoze takes it away", () => {
  const on = city(".H##W");
  on.sizes = [0, 2, 0, 0, 0];
  const { before, ...wide } = drag(on, "main", [0, 0], [3, 0]);
  expect(wide).toMatchObject({ changed: 4, cleared: 1, cost: 4 * PRICES.main });
  expect(rows(on)).toEqual(["MMMMW"]);
  // A road across it leaves it whole.
  expect(drag(on, "road", [0, 0], [4, 0])).toMatchObject({ changed: 1, roads: 4 });
  expect(drag(on, "homes", [0, 0], [4, 0])).toMatchObject({ changed: 0, roads: 5 });
  expect(drag(on, "park", [0, 0], [4, 0])).toMatchObject({ changed: 0, roads: 5 });
  expect(rows(on)).toEqual(["MMMM#"]);
  expect(rows(fromFiles(toFiles(on), "Test"))).toEqual(["MMMM#"]);
  expect(drag(on, "bulldoze", [1, 0], [1, 0])).toMatchObject({ changed: 1, cost: 0 });
  expect(rows(on)).toEqual(["M.MM#"]);

  const back = city(".H##W");
  back.sizes = [0, 2, 0, 0, 0];
  undo(back, drag(back, "main", [0, 0], [3, 0]).before!);
  expect([rows(back), back.sizes[1], back.money.funds]).toEqual([[".H##W"], 2, START_FUNDS]);
  expect(before!.cost).toBe(4 * PRICES.main);
});
