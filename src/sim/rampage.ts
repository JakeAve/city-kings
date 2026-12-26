import { ARRIVED, BLAST_BURNS, MONSTER, PLANE, TORNADO } from "../balance";
import { type Actor, chance, type City, inside, isBuilding, roll, tell } from "./city";
import { advance, burn, explode, face, flatten, tileAt } from "./motion";

/** Knocks down everything around a place, and sets some of the buildings on fire. */
function trample(city: City, { x, y }: Actor, radius: number, burning: number) {
  for (let ty = Math.floor(y - radius); ty <= y + radius; ty++)
    for (let tx = Math.floor(x - radius); tx <= x + radius; tx++) {
      if (!inside(tx, ty) || Math.hypot(tx + 0.5 - x, ty + 0.5 - y) > radius) continue;
      const i = tileAt(tx, ty);
      if (burning && isBuilding(city.tiles[i]!) && chance(city, burning)) burn(city, i);
      else flatten(city, i);
    }
}

const near = (actor: Actor, x: number, y: number, range: number = ARRIVED) =>
  Math.hypot(x - actor.x, y - actor.y) < range;
const toward = (actor: Actor, x: number, y: number) => Math.atan2(y - actor.y, x - actor.x);

/** memo: where it heads first (x, y), 1 once it got there, how sharply it is turning. */
export function moveTornado(city: City, actor: Actor): boolean {
  const { memo } = actor;
  if (memo[2]) {
    const drift = memo[3]! + (roll(city) * 2 - 1) * TORNADO.drift;
    memo[3] = Math.max(-TORNADO.turn, Math.min(TORNADO.turn, drift));
    actor.heading += memo[3];
  } else {
    face(actor, toward(actor, memo[0]!, memo[1]!), TORNADO.turn * 2);
    if (near(actor, memo[0]!, memo[1]!)) memo[2] = 1;
  }
  advance(actor, TORNADO.speed);
  if (tileAt(actor.x, actor.y) < 0) return false;
  trample(city, actor, TORNADO.radius, 0);
  return !memo[2] || actor.age < TORNADO.ticks || !chance(city, TORNADO.ends);
}

/** memo: where it is going (x, y), then where it came from (x, y), and 1 once it is on its way back. */
export function moveMonster(city: City, actor: Actor): boolean {
  const { memo } = actor;
  const [x, y] = memo[4] ? [memo[2]!, memo[3]!] : [memo[0]!, memo[1]!];
  if (near(actor, x, y)) {
    if (memo[4]) {
      tell(city, "The giant catfish has gone back into the water.", "good", tileAt(x, y));
      return false;
    }
    memo[4] = 1;
  }
  const sway = Math.sin(actor.age * MONSTER.swing) * MONSTER.sway;
  face(actor, toward(actor, x, y) + (near(actor, x, y, MONSTER.aim) ? 0 : sway), MONSTER.turn);
  advance(actor, MONSTER.speed);
  trample(city, actor, MONSTER.radius, MONSTER.burns);
  return true;
}

/** memo: -1 for no airport, then where it will hit (x, y), and how much height it loses for each tile. */
export function fallPlane(city: City, actor: Actor): boolean {
  const [, x, y, slope] = actor.memo as [number, number, number, number];
  advance(actor, PLANE.speed);
  const left = Math.hypot(x - actor.x, y - actor.y);
  actor.z = left * slope;
  if (left > PLANE.speed) return true;
  explode(city, x, y);
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const i = tileAt(x + dx, y + dy);
      if (i >= 0 && chance(city, BLAST_BURNS)) burn(city, i);
    }
  return false;
}
