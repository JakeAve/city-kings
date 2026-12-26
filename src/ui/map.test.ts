import { expect, test, vi } from "vite-plus/test";
import type { Renderer, View } from "../draw";
import { at, newCity, Tile } from "../sim/city";
import { Game } from "./game.svelte";
import { MapState } from "./map.svelte";

/** A map seen from straight above, 10 pixels a tile, with (60, 50) in the middle of a screen of 800 by 600. */
function open() {
  const city = newCity("Test", 1);
  const map = new MapState(new Game(city, { changed: vi.fn(), aged: vi.fn() }));
  const placeAt = (view: View, x: number, y: number) => ({
    x: view.x + (x - 400) / 10,
    y: view.y + (y - 300) / 10,
  });
  const tileAt = (view: View, x: number, y: number) => {
    const place = placeAt(view, x, y);
    return at(Math.floor(place.x), Math.floor(place.y));
  };
  map.renderer = { placeAt, tileAt } as unknown as Renderer;
  map.screen = { width: 800, height: 600 };
  map.view = { x: 60, y: 50, zoom: 10, yaw: 0, pitch: 1 };
  const built = () => city.tiles.reduce((n, tile) => n + (tile === Tile.Homes ? 1 : 0), 0);
  return { map, built };
}

test("keys pressed during a drag move the map but not what the drag points at", () => {
  const { map, built } = open();
  map.pick("homes");
  map.pointer = { x: 105, y: 105 };
  map.begin();
  map.pointer = { x: 115, y: 105 };
  expect(map.hold("KeyD")).toBe(true);
  map.letGo("KeyD");
  map.use();
  expect(map.aim).toEqual(map.pointer);
  map.finish();
  expect(built()).toBe(2);
});

test("with the keys alone, a build goes from the middle to where the map is moved", () => {
  const { map, built } = open();
  map.pick("homes");
  map.use();
  map.hold("KeyD");
  map.view = { ...map.view, x: 63 };
  map.use();
  expect(built()).toBe(4);
});
