import {
  DISASTER_ODDS,
  DISASTER_PEOPLE,
  DISASTER_SHARES,
  FIRE_ACTS,
  FIRE_CATCHES,
  FIRE_ENDS,
  FLOOD_DRIES,
  FLOOD_REACH,
  FLOOD_SPREADS,
  FLOOD_STEPS,
  HEIGHT,
  MELTDOWN_ODDS,
  MELTDOWN_SPOTS,
  MELTDOWN_SPREAD,
  MONSTER,
  MONSTER_POLLUTION,
  NEGLECT_COVER,
  NEGLECT_FIRES,
  PLANE,
  QUAKE_BURNS,
  QUAKE_TRIES,
  RADIATION_CLEARS,
  TORNADO,
  TREES_CATCH,
  WIDTH,
} from "../balance";
import {
  burns,
  chance,
  type City,
  dice,
  Ground,
  isBuilding,
  put,
  readField,
  roll,
  SIZE,
  tell,
  Tile,
  wreck,
  xOf,
  yOf,
} from "./city";
import { addActor, buildings, burn, explode, flatten, tileAt } from "./motion";

export const DISASTERS = [
  "fire",
  "flood",
  "tornado",
  "earthquake",
  "monster",
  "crash",
  "meltdown",
] as const;
export type Disaster = (typeof DISASTERS)[number];

/** Starts one now, wherever it makes sense. False if this city has nowhere for it. */
export function strike(city: City, disaster: Disaster): boolean {
  return STRIKES[disaster](city);
}

const NAMES: Partial<Record<number, string>> = {
  [Tile.Trees]: "the woods",
  [Tile.Homes]: "a home",
  [Tile.Shops]: "a shop",
  [Tile.Works]: "a factory",
  [Tile.Park]: "a park",
  [Tile.Police]: "a police station",
  [Tile.FireStation]: "a fire station",
  [Tile.Hospital]: "a hospital",
  [Tile.Church]: "a church",
  [Tile.Coal]: "a coal plant",
  [Tile.Nuclear]: "a nuclear plant",
  [Tile.Stadium]: "a stadium",
  [Tile.Seaport]: "a seaport",
  [Tile.Airport]: "an airport",
};
const nameAt = (city: City, i: number) => NAMES[city.tiles[i]!]!;

const pick = (city: City, from: number[]): number | undefined => from[dice(city, from.length)];
const tilesWhere = (test: (i: number) => boolean) => {
  const found: number[] = [];
  for (let i = 0; i < SIZE; i++) if (test(i)) found.push(i);
  return found;
};
const middle = (city: City, i: number): [number, number] => {
  const half = city.side[i]! / 2;
  return [xOf(i) + half, yOf(i) + half];
};
const beside = (i: number) => {
  const [x, y] = [xOf(i), yOf(i)];
  return [tileAt(x + 1, y), tileAt(x - 1, y), tileAt(x, y + 1), tileAt(x, y - 1)].filter(
    (next) => next >= 0,
  );
};
const gap = (a: number, b: number) => Math.hypot(xOf(a) - xOf(b), yOf(a) - yOf(b));

const STRIKES: Record<Disaster, (city: City) => boolean> = {
  fire(city) {
    const i =
      pick(city, buildings(city)) ??
      pick(
        city,
        tilesWhere((t) => burns(city.tiles[t]!)),
      );
    if (i === undefined) return false;
    ignite(city, i);
    return true;
  },

  flood(city) {
    const shore = tilesWhere(
      (i) =>
        city.ground[i] === Ground.Land &&
        city.tiles[i] !== Tile.Radiation &&
        beside(i).some((next) => city.ground[next] === Ground.Water),
    );
    const close = shore.filter((i) => builtNear(city, i, FLOOD_REACH));
    const home = pick(city, buildings(city));
    let i = pick(city, close.length ? close : shore);
    if (i === undefined) return false;
    if (!close.length && home !== undefined)
      i = shore.reduce((best, each) => (gap(each, home) < gap(best, home) ? each : best));
    tell(city, "The water is rising. This shore is flooding.", "danger", i);
    flood(city, i, 0);
    return true;
  },

  tornado(city) {
    const i = pick(city, buildings(city)) ?? dice(city, SIZE);
    const [x, y] = middle(city, i);
    const [fromX, fromY] = placeNear(city, x, y, TORNADO.start);
    const { id } = addActor(city, "tornado", fromX, fromY, {
      heading: Math.atan2(y - fromY, x - fromX),
      memo: [x, y, 0, 0],
    });
    tell(city, "A tornado has touched down.", "danger", tileAt(fromX, fromY), id);
    return true;
  },

  earthquake(city) {
    const first = pick(city, buildings(city));
    if (first === undefined) return false;
    tell(city, "An earthquake has hit the city.", "danger", first);
    explode(city, ...middle(city, first));
    const tries = QUAKE_TRIES[0] + dice(city, QUAKE_TRIES[1] - QUAKE_TRIES[0] + 1);
    for (let n = 0; n < tries; n++) {
      const i = dice(city, SIZE);
      // Only a building's first tile counts, so big ones are no easier to hit.
      if (!isBuilding(city.tiles[i]!) || city.plot[i] !== i) continue;
      if (chance(city, QUAKE_BURNS)) burn(city, i);
      else flatten(city, i);
    }
    const second = pick(city, buildings(city));
    if (second !== undefined) explode(city, ...middle(city, second));
    return true;
  },

  monster(city) {
    const home = pick(city, buildings(city));
    if (home === undefined) return false;
    const { data, w, cell } = city.fields.pollution;
    let worst = 0;
    data.forEach((v, i) => {
      if (v > data[worst]!) worst = i;
    });
    const [x, y] = data[worst]
      ? [((worst % w) + 0.5) * cell, (Math.floor(worst / w) + 0.5) * cell]
      : middle(city, home);
    const water = tilesWhere((i) => city.ground[i] === Ground.Water);
    if (!water.length) return false;
    const target = tileAt(x, y);
    const off = (i: number) => Math.abs(gap(i, target) - MONSTER.walk);
    // A few places to choose from, so it doesn't always come the same way.
    const from = Array.from({ length: 12 }, () => pick(city, water)!).reduce((best, i) =>
      off(i) < off(best) ? i : best,
    );
    const [fromX, fromY] = [xOf(from) + 0.5, yOf(from) + 0.5];
    const { id } = addActor(city, "monster", fromX, fromY, {
      heading: Math.atan2(y - fromY, x - fromX),
      memo: [x, y, fromX, fromY, 0],
    });
    tell(city, "A giant catfish is walking out of the water!", "danger", from, id);
    return true;
  },

  crash(city) {
    const i = pick(city, buildings(city));
    if (i === undefined) return false;
    const [x, y] = middle(city, i);
    const [fromX, fromY] = placeNear(city, x, y, PLANE.fall);
    addActor(city, "plane", fromX, fromY, {
      z: PLANE.height,
      heading: Math.atan2(y - fromY, x - fromX),
      memo: [-1, x, y, PLANE.height / Math.hypot(x - fromX, y - fromY)],
    });
    tell(city, `A plane is coming down near ${nameAt(city, i)}.`, "danger", i);
    return true;
  },

  meltdown(city) {
    const plants = tilesWhere((i) => city.tiles[i] === Tile.Nuclear && city.plot[i] === i);
    const plant = pick(city, plants);
    if (plant === undefined) return false;
    meltDown(city, plant);
    return true;
  },
};

function ignite(city: City, i: number) {
  tell(city, `Fire has broken out in ${nameAt(city, i)}.`, "danger", i);
  // It has spread a little by the time it is seen, or it might go out at once.
  for (const each of [i, ...beside(i)]) burn(city, each);
}

/** A place on the map about `distance` away, in the most open of a few directions. */
function placeNear(city: City, x: number, y: number, distance: number): [number, number] {
  let best: [number, number] = [x, y];
  for (let n = 0; n < 6; n++) {
    const angle = roll(city) * Math.PI * 2;
    const to: [number, number] = [
      Math.max(0.5, Math.min(WIDTH - 0.5, x + Math.cos(angle) * distance)),
      Math.max(0.5, Math.min(HEIGHT - 0.5, y + Math.sin(angle) * distance)),
    ];
    if (Math.hypot(to[0] - x, to[1] - y) > Math.hypot(best[0] - x, best[1] - y)) best = to;
  }
  return best;
}

function builtNear(city: City, i: number, reach: number) {
  for (let dy = -reach; dy <= reach; dy++)
    for (let dx = -reach; dx <= reach; dx++) {
      const next = tileAt(xOf(i) + dx, yOf(i) + dy);
      if (next >= 0 && isBuilding(city.tiles[next]!)) return true;
    }
  return false;
}

/** Puts a tile under water. A building is lost whole, but only this tile floods. */
function flood(city: City, i: number, since: number) {
  flatten(city, i);
  put(city, i, Tile.Flood);
  city.since[i] = since;
}

function meltDown(city: City, plant: number) {
  const [x, y] = middle(city, plant);
  tell(city, "A nuclear plant has melted down.", "danger", plant);
  wreck(city, plant, Tile.Fire);
  explode(city, x, y);
  for (let n = 0; n < MELTDOWN_SPOTS; n++) {
    // The sum of two rolls lands mostly near the plant.
    const [dx, dy] = MELTDOWN_SPREAD.map((far) => (roll(city) + roll(city) - 1) * far);
    const i = tileAt(x + dx!, y + dy!);
    if (i < 0 || city.ground[i] === Ground.Water || city.side[city.plot[i]!]! > 1) continue;
    if (city.tiles[i] === Tile.Fire) continue;
    put(city, i, Tile.Radiation);
  }
}

/** A flood passes on how long it has lasted, so all of it stops spreading at once. */
function stepFlood(city: City, i: number) {
  const since = ++city.since[i]!;
  if (since > FLOOD_STEPS) {
    if (chance(city, FLOOD_DRIES)) put(city, i, Tile.Empty);
    else city.since[i] = FLOOD_STEPS;
    return;
  }
  for (const next of beside(i)) {
    if (city.ground[next] === Ground.Water || city.tiles[next] === Tile.Flood) continue;
    if (city.tiles[next] !== Tile.Radiation && chance(city, FLOOD_SPREADS))
      flood(city, next, since);
  }
}

function stepFire(city: City, i: number) {
  city.since[i] = Math.min(255, city.since[i]! + 1);
  if (!chance(city, FIRE_ACTS)) return;
  for (const next of beside(i)) {
    const tile = city.tiles[next]!;
    if (burns(tile) && chance(city, tile === Tile.Trees ? TREES_CATCH : FIRE_CATCHES))
      burn(city, next);
  }
  const cover = readField(city.fields.fireCover, xOf(i), yOf(i));
  if (chance(city, FIRE_ENDS.find((end) => cover <= end.cover)!.odds)) put(city, i, Tile.Rubble);
}

/** Fires, floods, radiation, and the dice for a new disaster. `tick` calls it once a step. */
export function stepDisasters(city: City): void {
  // Found first, so that what starts now waits for the next step.
  const active: number[] = [];
  const { tiles } = city;
  for (let i = 0; i < SIZE; i++) {
    const tile = tiles[i]!;
    if ((tile >= Tile.Radiation && tile <= Tile.Fire) || tile === Tile.Nuclear) active.push(i);
  }
  for (const i of active) {
    const tile = city.tiles[i];
    if (tile === Tile.Fire) stepFire(city, i);
    else if (tile === Tile.Flood) stepFlood(city, i);
    else if (tile === Tile.Radiation) {
      if (chance(city, RADIATION_CLEARS)) put(city, i, Tile.Empty);
    } else if (tile === Tile.Nuclear && city.plot[i] === i && city.disasters) {
      if (chance(city, MELTDOWN_ODDS[city.difficulty])) meltDown(city, i);
    }
  }
  if (!city.disasters || city.people < DISASTER_PEOPLE) return;
  const spot = dice(city, SIZE);
  if (
    isBuilding(tiles[spot]!) &&
    readField(city.fields.fireCover, xOf(spot), yOf(spot)) <= NEGLECT_COVER &&
    chance(city, NEGLECT_FIRES)
  )
    ignite(city, spot);
  if (!chance(city, DISASTER_ODDS[city.difficulty]) || !buildings(city).length) return;
  const disaster = anyDisaster(city);
  if (disaster !== "monster" || pollutionOf(city) > MONSTER_POLLUTION) strike(city, disaster);
}

function anyDisaster(city: City): Disaster {
  const bag = DISASTERS.flatMap((each) => Array<Disaster>(DISASTER_SHARES[each]).fill(each));
  return bag[dice(city, bag.length)]!;
}

/** The average over the places that have any. */
function pollutionOf(city: City) {
  const dirty = city.fields.pollution.data.filter((v) => v > 0);
  return dirty.reduce((sum, v) => sum + v, 0) / (dirty.length || 1);
}
