// The map with a made-up full city, to look at and to time. Only for development: the build never sees it.
// The address sets the view: ?x=60&y=50&zoom=24&yaw=0.7&pitch=0.7&time=night&layer=crime.
// &robot=600 shows a real city instead, that the robot player has built for so many months. Drag to move, right-drag to turn.

import { HEIGHT, WIDTH } from "../src/balance";
import {
  type ActorKind,
  at,
  type City,
  Ground,
  hasRoad,
  newCity,
  place,
  put,
  SIZE,
  Tile,
} from "../src/sim/city";
import { createRenderer, drawMiniMap, drawMiniView, type Layer, type Scene } from "../src/draw";
import { robot } from "../src/sim/robot";
import { makeLand } from "../src/sim/terrain";
import { tick } from "../src/sim/tick";

const params = new URLSearchParams(location.search);
const number = (key: string, or: number) => Number(params.get(key) ?? or);

let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const dice = (n: number) => Math.floor(random() * n);

function sample(): City {
  const city = newCity("Sample", number("seed", 12));
  makeLand(city);
  const dry = (x: number, y: number) => city.ground[at(x, y)] === Ground.Land;
  const free = (x: number, y: number, side: number) => {
    if (x + side > WIDTH || y + side > HEIGHT) return false;
    for (let dy = 0; dy < side; dy++)
      for (let dx = 0; dx < side; dx++) {
        const i = at(x + dx, y + dy);
        if (!dry(x + dx, y + dy) || city.tiles[i]! > Tile.Trees) return false;
      }
    return true;
  };
  for (let y = 0; y < HEIGHT; y++)
    for (let x = 0; x < WIDTH; x++) {
      const [across, down] = [y % 7 === 3, x % 9 === 4];
      if (!(across || down) || (across && down && !dry(x, y))) continue;
      if (!dry(x, y) && !(across ? y % 14 === 3 : x % 18 === 4)) continue;
      put(city, at(x, y), Tile.Road);
    }
  for (let y = 0; y < HEIGHT; y++) {
    const i = at(66, y);
    put(city, i, hasRoad(city.tiles[i]!) ? Tile.RoadRail : Tile.Rail);
  }
  for (let x = 0; x < WIDTH; x++) {
    const i = at(x, 48);
    if (city.tiles[i] === Tile.Rail) put(city, i, Tile.RailWire);
    else put(city, i, hasRoad(city.tiles[i]!) ? Tile.RoadWire : Tile.Wire);
  }
  const civics = [
    [Tile.Airport, 6],
    [Tile.Coal, 4],
    [Tile.Nuclear, 4],
    [Tile.Stadium, 4],
    [Tile.Police, 3],
    [Tile.FireStation, 3],
    [Tile.Police, 3],
    [Tile.FireStation, 3],
    [Tile.Coal, 4],
  ] as const;
  for (const [tile, side] of civics)
    for (let tries = 0; tries < 4000; tries++) {
      const [x, y] = [30 + dice(60), 25 + dice(50)];
      if (!free(x, y, side)) continue;
      place(city, at(x, y), tile, side, dice(256));
      break;
    }
  const full = number("full", 1);
  for (let y = 0; y < HEIGHT; y++)
    for (let x = 0; x < WIDTH; x++) {
      const i = at(x, y);
      if (!free(x, y, 1) || (city.tiles[i] === Tile.Trees && random() < 0.4 + (1 - full))) continue;
      const far = Math.hypot(x - 60, y - 50) / 60;
      const roll = random();
      if (roll < 0.03) {
        place(city, i, Tile.Park, 1, dice(256));
        continue;
      }
      const block = (Math.floor(x / 9) * 7 + Math.floor(y / 7) * 13) % 10;
      const kind = block < 5 ? Tile.Homes : block < 8 ? Tile.Shops : Tile.Works;
      const level =
        roll < 0.07 ? 0 : Math.max(1, Math.min(4, Math.round(4.4 - far * 4 + random() * 1.4)));
      place(city, i, kind, 1, dice(256), level);
    }
  for (let i = 0; i < SIZE; i++) {
    const [x, y] = [i % WIDTH, Math.floor(i / WIDTH)];
    city.powered[i] = x < 20 && y < 24 ? 0 : 1;
  }
  for (const field of Object.values(city.fields))
    field.data.forEach((_, i) => {
      const [x, y] = [(i % field.w) * field.cell, Math.floor(i / field.w) * field.cell];
      const wave = Math.sin(x / 11 + field.cell) * Math.cos(y / 9) * 0.5 + 0.5;
      field.data[i] = Math.max(
        0,
        255 * (1.05 - Math.hypot(x - 60, y - 50) / 62) * (0.45 + wave * 0.55),
      );
    });
  for (const [k, tile] of [
    Tile.Fire,
    Tile.Fire,
    Tile.Fire,
    Tile.Rubble,
    Tile.Rubble,
    Tile.Flood,
    Tile.Radiation,
  ].entries())
    put(city, at(50 + (k % 4), 44 + Math.floor(k / 4)), tile);
  const actors: [ActorKind, number, number, number][] = [
    ["train", 66.5, 40, 0],
    ["plane", 58, 42, 3],
    ["helicopter", 63, 45, 1.6],
    ["monster", 70, 52, 0],
    ["tornado", 74, 44, 0],
    ["ship", 40, 40, 0],
  ];
  for (const [kind, x, y, z] of actors)
    city.actors.push({
      id: city.nextActor++,
      kind,
      x,
      y,
      z,
      fromX: x,
      fromY: y,
      heading: 0.6,
      age: 0,
      memo: [],
    });
  return city;
}

function robots(months: number): City {
  // Bare land, because the robot can't clear trees.
  const city = newCity("Robot", number("seed", 12));
  city.funds = 5_000_000;
  city.disasters = false;
  robot(city, { rail: true })(months);
  return city;
}

const canvas = document.querySelector<HTMLCanvasElement>("#map")!;
const mini = document.querySelector<HTMLCanvasElement>("#mini")!;
const renderer = createRenderer(canvas);
const scene: Scene = {
  city: number("robot", 0) ? robots(number("robot", 0)) : sample(),
  view: {
    x: number("x", 60),
    y: number("y", 50),
    zoom: number("zoom", 24),
    yaw: number("yaw", 0.7),
    pitch: number("pitch", 0.7),
  },
  time: (params.get("time") ?? "day") as Scene["time"],
  layer: params.get("layer") as Layer | null,
  between: 0,
};
const fit = () => {
  const density = devicePixelRatio;
  renderer.resize(Math.round(innerWidth * density), Math.round(innerHeight * density), density);
};
addEventListener("resize", fit);
fit();

/** What a timing script can change: things to do before each frame. */
const dev = {
  scene,
  renderer,
  before: null as ((now: number) => void) | null,
  draws: [] as number[],
  put,
  place,
  at,
};
Object.assign(window, { dev });
let miniAt = 0;
const live = number("robot", 0) > 0;
let owed = 0;
let lastFrame = 0;
function frame(now: number) {
  dev.before?.(now);
  const start = performance.now();
  renderer.draw(scene, now);
  dev.draws.push(performance.now() - start);
  if (dev.draws.length > 2000) dev.draws.length = 0;
  if (live) {
    // The real thing at the third speed.
    owed += Math.min(100, now - lastFrame) / 25;
    for (; owed >= 1; owed--) tick(scene.city);
    scene.between = owed;
    scene.city.news.length = 0;
  } else if (!dev.before) {
    const ticks = now / 100;
    scene.city.tick = Math.floor(ticks);
    scene.between = ticks % 1;
    for (const actor of scene.city.actors) actor.age = Math.floor(ticks);
  }
  lastFrame = now;
  if (now - miniAt > 500) {
    miniAt = now;
    const pen = mini.getContext("2d")!;
    drawMiniMap(pen, scene.city, scene.layer);
    drawMiniView(pen, scene.view, innerWidth, innerHeight);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

canvas.addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener("pointermove", (e) => {
  const { view } = scene;
  scene.hover = renderer.tileAt(view, e.offsetX, e.offsetY);
  if (e.buttons & 2) {
    view.yaw += e.movementX * 0.008;
    view.pitch = Math.max(0.35, Math.min(Math.PI / 2, view.pitch + e.movementY * 0.006));
  } else if (e.buttons & 1) {
    const [from, to] = [
      renderer.placeAt(view, e.offsetX - e.movementX, e.offsetY - e.movementY),
      renderer.placeAt(view, e.offsetX, e.offsetY),
    ];
    view.x += from.x - to.x;
    view.y += from.y - to.y;
  }
});
canvas.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    scene.view.zoom = Math.max(6, Math.min(160, scene.view.zoom * Math.exp(-e.deltaY / 300)));
  },
  { passive: false },
);
