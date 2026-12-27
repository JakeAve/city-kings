// Trains, ships, planes and helicopters. They follow the city and change nothing in it.
// All but trains follow a route: memo is their base's tile, the stage of the trip, how far along they are,
// ticks left to wait, then the route as x, y pairs about a tile apart.

import { HEIGHT, HELICOPTER, PLANE, SHIP, SIDES, TRAIN, WIDTH } from "../balance";
import {
  type Actor,
  type ActorKind,
  chance,
  type City,
  dice,
  Ground,
  hasRail,
  SIZE,
  tell,
  Tile,
  xOf,
  yOf,
} from "./city";
import { addActor, face, tileAt } from "./motion";
import { fallPlane } from "./rampage";

type Point = [x: number, y: number];
const count = (city: City, kind: ActorKind) =>
  city.actors.reduce((n, a) => n + (a.kind === kind ? 1 : 0), 0);
const stands = (city: City, base: number, tile: number) =>
  city.tiles[base] === tile && city.plot[base] === base;

// Routes

const ROUTE = 4;
const [OUT, BACK] = [0, 1];
const lastPoint = (memo: number[]) => (memo.length - ROUTE) / 2 - 1;

/** Moves along the route and faces the way it goes. The place is the average of the route for `smooth` tiles both
 * ways, which rounds the corners, and starts and stops gently from `-smooth` to `smooth` past the end. */
function follow(actor: Actor, speed: number, smooth: number, turn: number): boolean {
  const { memo } = actor;
  const last = lastPoint(memo);
  memo[2]! += speed;
  let [x, y] = [0, 0];
  for (let k = -smooth; k <= smooth; k++) {
    const s = Math.max(0, Math.min(last, memo[2]! + k));
    const i = ROUTE + 2 * Math.min(last - 1, Math.floor(s));
    const part = s - (i - ROUTE) / 2;
    x += memo[i]! + (memo[i + 2]! - memo[i]!) * part;
    y += memo[i + 1]! + (memo[i + 3]! - memo[i + 1]!) * part;
  }
  actor.x = x / (2 * smooth + 1);
  actor.y = y / (2 * smooth + 1);
  const [dx, dy] = [actor.x - actor.fromX, actor.y - actor.fromY];
  if (Math.hypot(dx, dy) > speed / 20) face(actor, Math.atan2(dy, dx), turn);
  return memo[2]! >= last + smooth;
}

function setRoute(memo: number[], stage: number, smooth: number, route: Point[]) {
  memo.splice(1, memo.length, stage, -smooth, 0, ...route.flat());
}
function routeOf(memo: number[]): Point[] {
  return Array.from({ length: lastPoint(memo) + 1 }, (_, k) => [
    memo[ROUTE + 2 * k]!,
    memo[ROUTE + 2 * k + 1]!,
  ]);
}

function line([x0, y0]: Point, [x1, y1]: Point): Point[] {
  const steps = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0)));
  return Array.from({ length: steps + 1 }, (_, k) => [
    x0 + ((x1 - x0) * k) / steps,
    y0 + ((y1 - y0) * k) / steps,
  ]);
}

// Trains. memo: tile, direction it came in, direction it leaves, how far through the tile (0 to 1).

/** East, south, west, north. */
const DIRS: Point[] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];
const AROUND: Point[] = [...DIRS, [1, 1], [-1, 1], [-1, -1], [1, -1]];
const nextTo = (i: number, dir: number) => {
  const [dx, dy] = DIRS[dir]!;
  return tileAt(xOf(i) + dx, yOf(i) + dy);
};
const railTo = (city: City, i: number, dir: number) => {
  const next = nextTo(i, dir);
  return next >= 0 && hasRail(city.tiles[next]!);
};

function wayOut(city: City, i: number, came: number): number {
  const ways = [0, 1, 2, 3].filter((d) => d !== (came + 2) % 4 && railTo(city, i, d));
  if (!ways.length) return (came + 2) % 4;
  const crossing = city.tiles[i] !== Tile.Rail;
  if (ways.includes(came) && (crossing || ways.length === 1 || chance(city, TRAIN.straight)))
    return came;
  return ways[dice(city, ways.length)]!;
}

export function moveTrain(city: City, actor: Actor): boolean {
  const { memo } = actor;
  if (!hasRail(city.tiles[memo[0]!]!)) return false;
  const bend = (memo[1]! + memo[2]!) % 2 === 1;
  // A bend is a shorter way through a tile than straight on.
  memo[3]! += TRAIN.speed / (bend ? 0.8 : 1);
  if (memo[3]! >= 1) {
    memo[3]! -= 1;
    const on = railTo(city, memo[0]!, memo[2]!);
    if (on) memo[0] = nextTo(memo[0]!, memo[2]!);
    // The rail ahead was taken away since it chose, so it turns back.
    memo[1] = on ? memo[2]! : (memo[2]! + 2) % 4;
    memo[2] = wayOut(city, memo[0]!, memo[1]!);
  }
  const [i, came, leaves, t] = memo as [number, number, number, number];
  const [[inX, inY], [outX, outY]] = [DIRS[came]!, DIRS[leaves]!];
  // From the middle of one edge to the middle of another, bent toward the middle of the tile.
  const [a, b] =
    came === (leaves + 2) % 4
      ? [Math.max(0, 0.5 - t), Math.max(0, t - 0.5)]
      : [(1 - t) ** 2 / 2, t ** 2 / 2];
  actor.x = xOf(i) + 0.5 - inX * a + outX * b;
  actor.y = yOf(i) + 0.5 - inY * a + outY * b;
  const turning = came === (leaves + 2) % 4 ? (t < 0.5 ? 0 : 1) : t;
  actor.heading = Math.atan2(
    inY * (1 - turning) + outY * turning,
    inX * (1 - turning) + outX * turning,
  );
  return true;
}

function addTrain(city: City) {
  const trains = city.actors.filter((a) => a.kind === "train");
  if (trains.length >= TRAIN.most) return;
  const rails: number[] = [];
  for (let i = 0; i < SIZE; i++) if (hasRail(city.tiles[i]!)) rails.push(i);
  if (rails.length < TRAIN.length) return;
  const start = rails[dice(city, rails.length)]!;
  const line = new Set([start]);
  for (const i of line) for (let d = 0; d < 4; d++) if (railTo(city, i, d)) line.add(nextTo(i, d));
  const running = trains.filter((a) => line.has(a.memo[0]!)).length;
  if (line.size < TRAIN.length || running >= Math.ceil(line.size / TRAIN.each)) return;
  const came = [0, 1, 2, 3].find((d) => railTo(city, start, (d + 2) % 4))!;
  const [dx, dy] = DIRS[came]!;
  addActor(city, "train", xOf(start) + 0.5 - dx / 2, yOf(start) + 0.5 - dy / 2, {
    heading: Math.atan2(dy, dx),
    memo: [start, came, wayOut(city, start, came), 0],
  });
}

// Ships

export function moveShip(city: City, actor: Actor): boolean {
  const { memo } = actor;
  if (!stands(city, memo[0]!, Tile.Seaport)) return false;
  if (memo[3]! > 0) {
    memo[3]!--;
    // It swings round while it waits.
    const [x, y] = [memo[ROUTE + 4]! - memo[ROUTE]!, memo[ROUTE + 5]! - memo[ROUTE + 1]!];
    face(actor, Math.atan2(y, x), SHIP.turn);
    return true;
  }
  // A bridge built since it set out ends its trip there.
  for (
    let k = Math.max(1, Math.ceil(memo[2]!));
    k <= Math.min(memo[2]! + SHIP.smooth + 2, lastPoint(memo));
    k++
  ) {
    if (open(city, tileAt(memo[ROUTE + 2 * k]!, memo[ROUTE + 2 * k + 1]!))) continue;
    // Too short a way to turn on.
    if (k < 3) return false;
    memo.length = ROUTE + 2 * k;
    break;
  }
  if (!follow(actor, SHIP.speed, SHIP.smooth, SHIP.turn)) return true;
  const i = tileAt(actor.x, actor.y);
  if (memo[1] === OUT && onEdge(i)) return false;
  setRoute(memo, memo[1] === OUT ? BACK : OUT, SHIP.smooth, routeOf(memo).reverse());
  memo[3] = SHIP.wait;
  return true;
}

const onEdge = (i: number) =>
  xOf(i) === 0 || yOf(i) === 0 || xOf(i) === WIDTH - 1 || yOf(i) === HEIGHT - 1;
const open = (city: City, i: number) =>
  city.ground[i] === Ground.Water && city.tiles[i] === Tile.Empty;
function openAround(city: City, i: number, margin: number) {
  for (let dy = -margin; dy <= margin; dy++)
    for (let dx = -margin; dx <= margin; dx++) {
      const next = tileAt(xOf(i) + dx, yOf(i) + dy);
      if (next >= 0 && !open(city, next)) return false;
    }
  return true;
}

/** The way from a port to the edge of the map, or to the far end of closed water. Bridges close it. */
function seaRoute(city: City, port: number, margin: number): Point[] | null {
  const mid = SIDES.seaport / 2;
  const [px, py] = [xOf(port) + mid, yOf(port) + mid];
  const away = (i: number) => Math.hypot(xOf(i) + 0.5 - px, yOf(i) + 0.5 - py);
  let dock = -1;
  const reach = SHIP.reach;
  for (let y = Math.floor(py - reach); y <= py + reach; y++)
    for (let x = Math.floor(px - reach); x <= px + reach; x++) {
      const i = tileAt(x, y);
      if (i >= 0 && openAround(city, i, margin) && (dock < 0 || away(i) < away(dock))) dock = i;
    }
  if (dock < 0) return null;

  const from = new Int32Array(SIZE).fill(-1);
  from[dock] = dock;
  const seen = [dock];
  for (const i of seen)
    for (const [dx, dy] of AROUND) {
      const next = tileAt(xOf(i) + dx, yOf(i) + dy);
      if (next < 0 || from[next] !== -1 || !openAround(city, next, margin)) continue;
      from[next] = i;
      seen.push(next);
    }
  const edges = seen.filter((i) => onEdge(i) && away(i) > SHIP.trip);
  let i = edges.length ? edges[dice(city, edges.length)]! : seen.at(-1)!;
  const route: Point[] = [];
  for (; ; i = from[i]!) {
    route.push([xOf(i) + 0.5, yOf(i) + 0.5]);
    if (i === dock) break;
  }
  return route.length > SHIP.trip ? route.reverse() : null;
}

function addShip(city: City, port: number) {
  const route = seaRoute(city, port, 1) ?? seaRoute(city, port, 0);
  if (!route) return;
  const far = route.at(-1)!;
  const comes = onEdge(tileAt(...far));
  if (comes) route.reverse();
  const memo = [port];
  setRoute(memo, comes ? BACK : OUT, SHIP.smooth, route);
  const [[x, y], [nextX, nextY]] = [route[0]!, route[2]!];
  addActor(city, "ship", x, y, { heading: Math.atan2(nextY - y, nextX - x), memo });
}

// Planes

const RUNWAY = PLANE.runway;

export function movePlane(city: City, actor: Actor): boolean {
  const { memo } = actor;
  if (memo[0]! < 0) return fallPlane(city, actor);
  if (!stands(city, memo[0]!, Tile.Airport)) return false;
  const done = follow(actor, PLANE.speed, PLANE.smooth, PLANE.turn);
  const flown = memo[1] === OUT ? memo[2]! : lastPoint(memo) - memo[2]!;
  const past = flown - (RUNWAY.to - RUNWAY.from);
  actor.z = Math.max(0, Math.min(PLANE.height, past * PLANE.climb));
  return !done && (memo[1] === BACK || tileAt(actor.x, actor.y) >= 0);
}

function addPlane(city: City, airport: number) {
  // Mostly over the wider part of the map.
  const way = chance(city, 1 - xOf(airport) / WIDTH) ? 1 : -1;
  const y = yOf(airport) + RUNWAY.y;
  const start = xOf(airport) + (way > 0 ? RUNWAY.from : RUNWAY.to);
  const turnAt = RUNWAY.to - RUNWAY.from + PLANE.straight;
  const route = line([start, y], [start + way * turnAt, y]);
  const angle = (dice(city, 201) / 100 - 1) * PLANE.veer;
  // On past the edge, so that it is still at full speed as it leaves.
  let [x, beyond] = [start + way * turnAt, 0];
  for (let py = y; beyond <= PLANE.smooth;) {
    x += Math.cos(angle) * way;
    py += Math.sin(angle);
    route.push([x, py]);
    if (tileAt(x, py) < 0) beyond++;
  }
  const memo = [airport];
  const lands = chance(city, 0.5);
  setRoute(memo, lands ? BACK : OUT, PLANE.smooth, lands ? route.reverse() : route);
  if (lands) memo[2] = PLANE.smooth;
  const first = lands ? PLANE.smooth : 0;
  const [[ax, ay], [bx, by]] = [route[first]!, route[first + 1]!];
  const plane = addActor(city, "plane", ax, ay, {
    z: lands ? PLANE.height : 0,
    heading: Math.atan2(by - ay, bx - ax),
    memo,
  });
  // Close to the edge the route may already bend, so its first place isn't quite on a point.
  follow(plane, 0, PLANE.smooth, 0);
}

// Helicopters

/** Where the worst traffic is: one of the jammed places, or else the busiest. Null if the roads are quiet. */
function busiest(city: City): Point | null {
  const { data, w, cell } = city.fields.traffic;
  const jammed: number[] = [];
  let most = 0;
  data.forEach((v, i) => {
    if (v >= HELICOPTER.jammed) jammed.push(i);
    if (v > data[most]!) most = i;
  });
  if (data[most]! < HELICOPTER.busy) return null;
  const i = jammed.length ? jammed[dice(city, jammed.length)]! : most;
  return [((i % w) + 0.5) * cell, (Math.floor(i / w) + 0.5) * cell];
}

export function moveHelicopter(city: City, actor: Actor): boolean {
  const { memo } = actor;
  if (!stands(city, memo[0]!, Tile.Airport)) return false;
  const landing = memo[1] === BACK && lastPoint(memo) - memo[2]! < HELICOPTER.smooth;
  const want = landing ? 0 : HELICOPTER.height;
  actor.z += Math.max(-HELICOPTER.climb, Math.min(HELICOPTER.climb, want - actor.z));
  if (memo[3]! > 0) {
    if (--memo[3]! > 0) return true;
    const home = helipad(memo[0]!);
    setRoute(memo, BACK, HELICOPTER.smooth, line([actor.x, actor.y], home));
  }
  if (!follow(actor, HELICOPTER.speed, HELICOPTER.smooth, HELICOPTER.turn)) return true;
  if (memo[1] === BACK) return actor.z > 0;
  memo[3] = HELICOPTER.hover;
  const i = tileAt(actor.x, actor.y);
  const { data, w, cell } = city.fields.traffic;
  if (data[Math.floor(actor.y / cell) * w + Math.floor(actor.x / cell)]! >= HELICOPTER.jammed)
    tell(city, "The traffic helicopter sees a jam here.", "warn", i);
  return true;
}

const helipad = (airport: number): Point => [
  xOf(airport) + HELICOPTER.pad[0],
  yOf(airport) + HELICOPTER.pad[1],
];

function addHelicopter(city: City, airport: number) {
  const to = busiest(city);
  if (!to) return;
  const pad = helipad(airport);
  const memo = [airport];
  setRoute(memo, OUT, HELICOPTER.smooth, line(pad, to));
  const heading = Math.atan2(to[1] - pad[1], to[0] - pad[0]);
  addActor(city, "helicopter", ...pad, { heading, memo });
}

/** Sends out whatever the city has the rail, ports and power for. */
export function addVehicles(city: City) {
  addTrain(city);
  const idle = (kind: ActorKind, i: number) =>
    !city.actors.some((a) => a.kind === kind && a.memo[0] === i);
  for (let i = 0; i < SIZE; i++) {
    const tile = city.tiles[i]!;
    if (tile < Tile.Seaport || city.plot[i] !== i || !city.powered[i]) continue;
    if (tile === Tile.Seaport && count(city, "ship") < SHIP.most)
      if (idle("ship", i) && chance(city, SHIP.odds)) addShip(city, i);
    if (tile !== Tile.Airport) continue;
    if (count(city, "plane") < PLANE.most && chance(city, PLANE.odds)) addPlane(city, i);
    if (count(city, "helicopter") < 1 && chance(city, HELICOPTER.odds)) addHelicopter(city, i);
  }
}
