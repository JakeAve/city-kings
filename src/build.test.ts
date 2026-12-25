import { expect, test } from "vite-plus/test";
import { areaOf, build, tally, undo, type Tool } from "./build";
import { newCity, type City } from "./city";
import { toFiles } from "./kings";

/** A small city from rows of letters, as `map.kings` writes them. */
function city(...rows: string[]): City {
  const lands = { ".": "empty", "#": "road", H: "homes", S: "shops", W: "works" } as const;
  const tiles = rows
    .join("")
    .split("")
    .map((letter) => lands[letter as keyof typeof lands]);
  return { ...newCity("Test"), width: rows[0]!.length, height: rows.length, tiles };
}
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

test("a build that changes nothing leaves nothing to undo", () => {
  const on = city("##", "HH");
  expect(drag(on, "homes", [0, 0], [1, 1])).toEqual({ changed: 0, roads: 2, before: null });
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
