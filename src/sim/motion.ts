// What everything that moves or destroys has in common.

import {
  type Actor,
  type ActorKind,
  at,
  burns,
  type City,
  inside,
  isBuilding,
  isZone,
  put,
  Tile,
  wreck,
} from "./city";

export function addActor(
  city: City,
  kind: ActorKind,
  x: number,
  y: number,
  { z = 0, heading = 0, memo = [] as number[] } = {},
): Actor {
  const id = city.nextActor++;
  const actor = { id, kind, x, y, z, fromX: x, fromY: y, heading, age: 0, memo };
  city.actors.push(actor);
  return actor;
}

/** The map tile under a place, or -1 off the map. */
export const tileAt = (x: number, y: number) =>
  inside(Math.floor(x), Math.floor(y)) ? at(Math.floor(x), Math.floor(y)) : -1;

/** Turns toward a direction, the short way round, by no more than `most`. */
export function face(actor: Actor, heading: number, most: number) {
  const off = heading - actor.heading;
  const short = Math.atan2(Math.sin(off), Math.cos(off));
  actor.heading += Math.max(-most, Math.min(most, short));
}

export function advance(actor: Actor, speed: number) {
  actor.x += Math.cos(actor.heading) * speed;
  actor.y += Math.sin(actor.heading) * speed;
}

/** Sets what is on a tile on fire, and all of the building it is part of. */
export function burn(city: City, i: number) {
  if (burns(city.tiles[i]!)) wreck(city, i, Tile.Fire);
}

/** Knocks down what is on a tile, and all of the building it is part of. */
export function flatten(city: City, i: number) {
  const tile = city.tiles[i]!;
  if (tile === Tile.Trees) put(city, i, Tile.Empty);
  else if (tile >= Tile.Road) wreck(city, i);
}

/** An explosion that sets fire to what is under it. */
export function explode(city: City, x: number, y: number, z = 0) {
  addActor(city, "explosion", x, y, { z });
  const i = tileAt(x, y);
  if (i >= 0) burn(city, i);
}

/** Every building's first tile. Empty lots only if there is nothing else. */
export function buildings(city: City): number[] {
  const all: number[] = [];
  city.tiles.forEach((tile, i) => {
    if (isBuilding(tile) && city.plot[i] === i) all.push(i);
  });
  const lived = all.filter((i) => !isZone(city.tiles[i]!) || city.level[i]);
  return lived.length ? lived : all;
}
