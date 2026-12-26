import { EXPLOSION_TICKS, HIT_RANGE, MONSTER_HEIGHT, VEHICLE_CHECK } from "../balance";
import type { Actor, ActorKind, City } from "./city";
import { explode } from "./motion";
import { moveMonster, moveTornado } from "./rampage";
import { addVehicles, moveHelicopter, movePlane, moveShip, moveTrain } from "./vehicles";

/** Each moves one actor by a tick, and says if it is still there. */
const MOVES: Record<ActorKind, (city: City, actor: Actor) => boolean> = {
  train: moveTrain,
  ship: moveShip,
  plane: movePlane,
  helicopter: moveHelicopter,
  monster: moveMonster,
  tornado: moveTornado,
  explosion: (_, actor) => actor.age < EXPLOSION_TICKS,
};

/** Moves everything that moves, and brings in new ones. `tick` calls it every tick. */
export function moveActors(city: City): void {
  if (city.tick % VEHICLE_CHECK === 0) addVehicles(city);
  if (!city.actors.length) return;
  const gone = new Set<Actor>();
  for (const actor of city.actors) {
    actor.fromX = actor.x;
    actor.fromY = actor.y;
    actor.age++;
    if (!MOVES[actor.kind](city, actor)) gone.add(actor);
  }
  for (const by of city.actors) {
    if (by.kind !== "monster" && by.kind !== "tornado") continue;
    for (const hit of city.actors) {
      if (gone.has(hit) || hit.kind === "explosion" || hit.kind === "monster") continue;
      if (hit.kind === "tornado" || (by.kind === "monster" && hit.z > MONSTER_HEIGHT)) continue;
      if (Math.hypot(hit.x - by.x, hit.y - by.y) > HIT_RANGE) continue;
      gone.add(hit);
      explode(city, hit.x, hit.y, hit.z);
    }
  }
  if (gone.size) city.actors = city.actors.filter((actor) => !gone.has(actor));
}
