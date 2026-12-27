import { expect, test } from "vite-plus/test";
import { newCity, type City } from "./city";
import { CLOSEST, farthest, openView, reveal, settle, tileAt, zoomAt, type View } from "./view";

const cities: City[] = [
  { width: 64, height: 64 },
  { width: 256, height: 256 },
  { width: 90, height: 30 },
  { width: 4, height: 4 },
].map((size) => ({ ...newCity("Test"), ...size }));
const screens = [
  { width: 1254, height: 708 },
  { width: 500, height: 900 },
  { width: 2540.5, height: 1300.25 },
];

/** Every city on every screen, over a spread of zooms and pans, including far past the limits. */
function* situations() {
  for (const city of cities)
    for (const screen of screens)
      for (const scale of [0, 7.3, 23.17, 40, 200])
        for (const x of [-1e5, -613.4, 0, 1e5])
          for (const y of [-1e5, -207.9, 1e5])
            yield { city, screen, view: settle({ x, y, scale }, city, screen) };
}

const middleOf = (view: View, col: number, row: number) => ({
  x: view.x + (col + 0.5) * view.scale,
  y: view.y + (row + 0.5) * view.scale,
});

test("pointing at any part of a tile picks that tile", () => {
  for (const { city, view } of situations())
    for (const col of [0, 1, city.width >> 1, city.width - 1])
      for (const row of [0, 1, city.height >> 1, city.height - 1])
        for (const part of [0.01, 0.5, 0.99]) {
          const at = {
            x: view.x + (col + part) * view.scale,
            y: view.y + (row + part) * view.scale,
          };
          expect(tileAt(view, at, city)).toEqual({ col, row });
        }
});

test("pointing past any edge of the map picks nothing", () => {
  for (const { city, view } of situations()) {
    const inside = middleOf(view, 0, 0);
    const right = view.x + city.width * view.scale;
    const bottom = view.y + city.height * view.scale;
    for (const x of [view.x - 0.1, right + 0.1])
      expect(tileAt(view, { ...inside, x }, city)).toBeNull();
    for (const y of [view.y - 0.1, bottom + 0.1])
      expect(tileAt(view, { ...inside, y }, city)).toBeNull();
  }
});

test("the map always fills the screen up to its margin, or sits in the middle", () => {
  for (const { city, screen, view } of situations())
    for (const [at, land, room] of [
      [view.x, city.width * view.scale, screen.width],
      [view.y, city.height * view.scale, screen.height],
    ] as const) {
      const after = room - at - land;
      if (land + 200 <= room) expect(at).toBeCloseTo(after);
      else {
        expect(at).toBeLessThanOrEqual(100);
        expect(after).toBeLessThanOrEqual(100.0001);
      }
    }
});

test("zoom stays between the whole map and the closest view", () => {
  for (const { city, screen, view } of situations()) {
    expect(view.scale).toBeGreaterThanOrEqual(farthest(city, screen));
    expect(view.scale).toBeLessThanOrEqual(CLOSEST);
  }
  for (const city of cities)
    for (const screen of screens) {
      const { scale } = settle({ x: 0, y: 0, scale: 0 }, city, screen);
      expect(city.width * scale).toBeLessThanOrEqual(screen.width);
      expect(city.height * scale).toBeLessThanOrEqual(screen.height);
    }
});

test("zooming keeps the point under the pointer still", () => {
  const city = cities[0]!;
  const screen = screens[0]!;
  const at = { x: 311.5, y: 502.25 };
  let view = openView(city, screen);
  const under = () => [(at.x - view.x) / view.scale, (at.y - view.y) / view.scale];
  const [col, row] = under();
  for (const by of [1.1, 1.3, 1.9, 0.7, 0.9]) {
    view = zoomAt(view, by, at, city, screen);
    expect(under()[0]).toBeCloseTo(col!);
    expect(under()[1]).toBeCloseTo(row!);
  }
});

test("a city opens on its middle", () => {
  for (const city of cities)
    for (const screen of screens) {
      const view = openView(city, screen);
      expect(view.x + (city.width * view.scale) / 2).toBeCloseTo(screen.width / 2);
      expect(view.y + (city.height * view.scale) / 2).toBeCloseTo(screen.height / 2);
    }
});

test("following a tile brings all of it on screen, and leaves the view alone if it already is", () => {
  for (const { city, screen, view } of situations())
    for (const tile of [
      { col: 0, row: 0 },
      { col: city.width - 1, row: city.height - 1 },
      { col: city.width >> 1, row: city.height >> 1 },
    ]) {
      const moved = reveal(view, tile, city, screen);
      const { x, y } = middleOf(moved, tile.col, tile.row);
      const half = moved.scale / 2 - 0.001;
      expect(x).toBeGreaterThan(half);
      expect(x).toBeLessThan(screen.width - half);
      expect(y).toBeGreaterThan(half);
      expect(y).toBeLessThan(screen.height - half);
      expect(reveal(moved, tile, city, screen)).toEqual(moved);
    }
});
