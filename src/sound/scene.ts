// What there is to hear around one place in a city. No audio in here.
import type { Time } from "../art/paint";
import {
  type ActorKind,
  at,
  type City,
  Ground,
  hasRoad,
  inside,
  isCivic,
  isZone,
  readField,
  Tile,
} from "../sim/city";

/** Amounts are 0 to 1. */
export type AmbienceScene = {
  city: number;
  traffic: number;
  works: number;
  water: number;
  disaster: number;
  /** How near a train is. */
  train: number;
  seaport: number;
  time: Time;
};

/** Tiles. What is at the middle counts in full, and what is this far away not at all. */
const EARSHOT = 14;
const TRAIN_EARSHOT = 45;
const DISASTER_EARSHOT = 30;
/** The average around the view, weighed by nearness, at which each is at its loudest. Measured in cities of 5,000 to 40,000. */
const FULL = { city: 0.5, traffic: 0.045, works: 0.3, water: 0.4, disaster: 0.04 };

const LOUD: ActorKind[] = ["monster", "tornado", "explosion"];
const nearness = (distance: number, earshot: number) => Math.max(0, 1 - distance / earshot);

export function sceneAt(city: City, view: { x: number; y: number }, time: Time): AmbienceScene {
  const sum = { city: 0, traffic: 0, works: 0, water: 0, disaster: 0 };
  let all = 0;
  let seaport = 0;
  const [left, top] = [Math.floor(view.x) - EARSHOT, Math.floor(view.y) - EARSHOT];
  for (let y = top; y <= top + 2 * EARSHOT + 1; y++)
    for (let x = left; x <= left + 2 * EARSHOT + 1; x++) {
      if (!inside(x, y)) continue;
      const near = nearness(Math.hypot(x + 0.5 - view.x, y + 0.5 - view.y), EARSHOT);
      if (!near) continue;
      all += near;
      const i = at(x, y);
      const tile = city.tiles[i]!;
      const busy = isZone(tile) ? city.level[city.plot[i]!]! / 4 : isCivic(tile) ? 1 : 0;
      if (tile !== Tile.Park) sum.city += near * busy;
      if (tile === Tile.Works || tile === Tile.Coal || tile === Tile.Nuclear)
        sum.works += near * busy;
      if (hasRoad(tile)) sum.traffic += (near * readField(city.fields.traffic, x, y)) / 255;
      if (city.ground[i] === Ground.Water) sum.water += near;
      if (tile === Tile.Fire || tile === Tile.Flood) sum.disaster += near;
      if (tile === Tile.Seaport) seaport = Math.max(seaport, near);
    }

  const nearest = (kinds: ActorKind[], earshot: number) =>
    Math.max(
      0,
      ...city.actors
        .filter((a) => kinds.includes(a.kind))
        .map((a) => nearness(Math.hypot(a.x - view.x, a.y - view.y), earshot)),
    );
  const share = (what: keyof typeof FULL) => (all ? Math.min(1, sum[what] / all / FULL[what]) : 0);
  return {
    city: share("city"),
    traffic: share("traffic"),
    works: share("works"),
    water: share("water"),
    disaster: Math.max(share("disaster"), nearest(LOUD, DISASTER_EARSHOT)),
    train: nearest(["train"], TRAIN_EARSHOT),
    seaport,
    time,
  };
}
