import { expect, test } from "vite-plus/test";
import { HEIGHT, WIDTH } from "../balance";
import type { View } from "../draw";
import { at, Ground, newCity } from "../sim/city";
import { makeLand } from "../sim/terrain";
import { bestLand, farthest, nearestTile, openView, pan, settle, zoomAt } from "./view";

const opening = openView(newCity("Test", 1));
const screen = { width: 1280, height: 720 };
/** A flat map turned by `yaw` and squashed by the tilt, as the renderer has it. */
const lens = {
  placeAt(view: View, x: number, y: number) {
    const across = (x - screen.width / 2) / view.zoom;
    const deep = (y - screen.height / 2) / view.zoom / Math.sin(view.pitch);
    const [cos, sin] = [Math.cos(view.yaw), Math.sin(view.yaw)];
    return { x: view.x + across * cos + deep * sin, y: view.y - across * sin + deep * cos };
  },
};

test("zooming keeps what is under the pointer there", () => {
  const view = { ...opening, yaw: 2, x: 50, y: 40 };
  const at = { x: 900, y: 200 };
  const was = lens.placeAt(view, at.x, at.y);
  const is = lens.placeAt(zoomAt(lens, view, screen, 1.5, at), at.x, at.y);
  expect(is.x).toBeCloseTo(was.x);
  expect(is.y).toBeCloseTo(was.y);
});

test("a pan goes the way of the screen, whichever way the map is turned", () => {
  const view = { ...opening, yaw: 1 };
  const there = pan(lens, view, screen, 100, 0);
  const target = lens.placeAt(view, screen.width / 2 + 100, screen.height / 2);
  expect(there.x).toBeCloseTo(target.x);
  expect(there.y).toBeCloseTo(target.y);
});

test("the map can't be lost, however far a move goes", () => {
  const far = pan(lens, opening, screen, 1e6, -1e6);
  expect(far.x).toBeGreaterThanOrEqual(0);
  expect(far.x).toBeLessThanOrEqual(WIDTH);
  expect(far.y).toBeGreaterThanOrEqual(0);
  expect(far.y).toBeLessThanOrEqual(HEIGHT);
  expect(settle({ ...opening, zoom: 0 }, screen).zoom).toBe(farthest(opening, screen));
  expect(nearestTile(lens, opening, { x: -1e6, y: -1e6 })).toBeLessThan(WIDTH * HEIGHT);
});

test("a new city opens over good land, not water or a small island", () => {
  expect(bestLand(newCity("Test", 1))).toEqual({ x: WIDTH / 2, y: HEIGHT / 2 });

  const lake = newCity("Test", 1);
  for (let y = 0; y < HEIGHT; y++)
    for (let x = 20; x < WIDTH; x++) lake.ground[at(x, y)] = Ground.Water;
  for (let y = 48; y < 54; y++) for (let x = 58; x < 64; x++) lake.ground[at(x, y)] = Ground.Land;
  expect(bestLand(lake).x).toBeLessThan(20);

  for (let seed = 1; seed <= 20; seed++) {
    const city = newCity("Test", seed);
    makeLand(city);
    const { x, y } = bestLand(city);
    for (const [dx, dy] of [
      [-4, -4],
      [3, -4],
      [-4, 3],
      [3, 3],
    ])
      expect(city.ground[at(Math.floor(x + dx!), Math.floor(y + dy!))]).toBe(Ground.Land);
  }
});
