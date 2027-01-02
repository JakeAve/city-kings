import { expect, test, vi } from "vite-plus/test";
import { act, type Action, type At, type City, newCity, sites, tileAt, Use } from "../sim";
import { Camera } from "./camera.svelte";
import { Controls } from "./controls";
import designs from "./designs.json";
import { joined } from "./join";
import { facing, Look, PER_COPY, PER_SQUARE, place, tallAt } from "./place";

function cityWith(...actions: Action[]): City {
  const city = newCity({ name: "A", seed: 1, map: "empty", funds: 1e9 });
  for (const action of actions)
    expect(act(city, action), JSON.stringify(action)).toMatchObject({ ok: true });
  return city;
}
const partsOf = (city: City) => sites(city).flatMap(({ parts }) => parts);

function cameraAt(x: number, y: number) {
  const camera = new Camera();
  Object.assign(camera, { x, y, width: 800, height: 600, zoom: 50, turn: 0.7, tilt: 0.9 });
  return camera;
}

test("a place on the screen and the ground under it are the same, turned and tilted", () => {
  const camera = cameraAt(40, 30);
  const ground = camera.groundAt(130, 470);
  const [x, y] = camera.screenAt(...ground);
  expect(x).toBeCloseTo(130);
  expect(y).toBeCloseTo(470);
  // What the pointer holds stays under it.
  camera.zoomTo(90, 130, 470);
  camera.hold(ground, 200, 100);
  expect(camera.screenAt(...ground)[0]).toBeCloseTo(200);
  expect(camera.screenAt(...ground)[1]).toBeCloseTo(100);
});

test("from above and with north up the map lies as in the engine, x to the right and y down", () => {
  const camera = cameraAt(40, 30);
  camera.turn = camera.tilt = 0;
  expect(camera.screenAt(41, 32)).toEqual([450, 400]);
});

test("a tower stands in the middle of its lot and looks at the road, and a plant is a square with a name", () => {
  const city = cityWith(
    { do: "road", kind: "road", from: [10, 20], to: [30, 20] },
    { do: "build", type: "tower", at: [12, 18] },
    { do: "build", type: "tower", at: [16, 21] },
    { do: "build", type: "coal", at: [20, 21] },
  );
  const { copies, squares, tall, plain } = place(city, []);
  const towers = [...copies.values()].flatMap((all) => [...all]);
  expect(towers).toHaveLength(2 * PER_COPY);
  for (const copy of [
    [13, 19, 0],
    [17, 22, 2],
  ])
    expect(`,${towers.join()},`).toContain(`,${copy.join()},`);
  expect(tall.size).toBe(8);
  expect(plain).toEqual([expect.objectContaining({ x: 20, y: 21 })]);
  expect(squares).toHaveLength(PER_SQUARE);
  expect([...squares.slice(0, 2), squares[PER_SQUARE - 1]]).toEqual([20, 21, Look.Block]);
  const east = { name: "", x: 28, y: 18, across: 2, down: 1 };
  expect(facing(cityWith({ do: "road", kind: "road", from: [31, 10], to: [31, 30] }), east)).toBe(
    1,
  );
});

test("every farm part has a design that is in the file and fits it, and one that is gone has none", () => {
  const city = cityWith({ do: "farm", from: [10, 10], to: [30, 25] });
  const parts = partsOf(city);
  const sizes = new Map(Object.entries(designs.designs).map(([name, { size }]) => [name, size]));
  const landOf = (all: typeof parts) =>
    [...place(city, all).copies].reduce((sum, [name, copies]) => {
      const [across, down] = sizes.get(name)! as [number, number];
      return sum + (copies.length / PER_COPY) * across * down;
    }, 0);
  expect(parts.length).toBeGreaterThan(40);
  expect(landOf(parts)).toBe(parts.reduce((sum, { across, down }) => sum + across * down, 0));
  // The map is sent more often than the parts are counted.
  const [{ x, y, across, down }] = parts as [(typeof parts)[number]];
  const before = landOf(parts);
  city.use[tileAt(x, y)] = Use.Road;
  expect(landOf(parts)).toBe(before - across * down);
});

test("the top of a tower is the tower, not the land behind it", () => {
  const camera = cameraAt(13, 19);
  camera.turn = 0;
  const tall = new Map([12, 13].flatMap((x) => [18, 19].map((y) => [tileAt(x, y), "tower"])));
  const pick = ([px, py]: At) =>
    tallAt(
      tall,
      () => 2,
      3,
      (height) => camera.groundAt(px, py + camera.rise(height)),
    );
  const [x, y] = camera.screenAt(13, 19);
  const top: At = [x, y - camera.rise(1.9)];
  expect(camera.groundAt(...top)[1]).toBeLessThan(18);
  expect([tileAt(13, 18), tileAt(13, 19)]).toContain(pick(top));
  // In front of it is the ground.
  expect(pick(camera.screenAt(13.5, 21.5))).toBeNull();
});

test("keys move the map under a still pointer, and letting go of Cmd stops them", () => {
  const camera = cameraAt(40, 30);
  const point = vi.fn();
  const nothing = () => {};
  const canvas = { getBoundingClientRect: () => ({ left: 0, top: 0 }) };
  const controls = new Controls(canvas as unknown as HTMLCanvasElement, camera, {
    hasTool: () => true,
    choose: nothing,
    begin: nothing,
    drag: nothing,
    drop: nothing,
    cancel: nothing,
    point,
    wake: nothing,
  });
  controls.move({ clientX: 5, clientY: 6, pointerId: 1, pointerType: "mouse" } as PointerEvent);
  controls.press({ code: "KeyD" } as KeyboardEvent);
  const before = camera.x;
  expect(controls.step(0)).toBe(true);
  expect(camera.x).not.toBe(before);
  expect(point).toHaveBeenCalledTimes(2);
  expect(point).toHaveBeenLastCalledWith([5, 6]);
  // A Mac says nothing when D comes up before Cmd.
  controls.release({ code: "MetaLeft" } as KeyboardEvent);
  expect(controls.step(16)).toBe(false);
  controls.leave();
  controls.step(32);
  expect(point).toHaveBeenCalledTimes(3);
});

test("a field's soil and rows reach the sides of its lot, and there is no tractor on it", () => {
  for (const [name, { size, solids }] of Object.entries(designs.designs)) {
    if (!name.startsWith("wide_")) continue;
    const all = joined(name, solids);
    const shared = all.filter(({ isShared }) => isShared);
    expect(shared.length, name).toBeGreaterThan(3);
    // A row's ends have no width: they are at one side or the other.
    for (const { points } of shared)
      for (const x of points.filter((_, i) => i % 3 === 0)) expect([0, size[0]]).toContain(x);
    // Nothing outside the lot, and no color of the tractor.
    for (const { points } of all)
      for (const [i, n] of points.entries())
        if (i % 3 < 2) expect(n >= 0 && n <= size[i % 3]!, `${name} ${n}`).toBe(true);
    const colors = new Set(all.map(({ color }) => color));
    if (name === "wide_wheat") expect(colors.size).toBe(3);
  }
});
