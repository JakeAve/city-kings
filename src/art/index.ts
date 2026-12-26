import { SIDES } from "../balance";
import { type ActorKind, isZone, Tile } from "../sim/city";
import { MOVERS } from "./designs/actors";
import { airport } from "./designs/airport";
import { BIG_HOMES, BIG_SHOPS, BIG_WORKS } from "./designs/big";
import { church } from "./designs/church";
import { coal } from "./designs/coal";
import { EMPTY_HOMES, EMPTY_SHOPS, EMPTY_WORKS } from "./designs/empty";
import { fire } from "./designs/fire";
import { HOMES } from "./designs/homes";
import { hospital } from "./designs/hospital";
import { nuclear } from "./designs/nuclear";
import { PARKS } from "./designs/park";
import { police } from "./designs/police";
import { SEAPORTS } from "./designs/seaport";
import { SHOPS } from "./designs/shops";
import { stadium } from "./designs/stadium";
import { WORKS } from "./designs/works";
import { type Designs, lot } from "./lot";
import type { Model } from "./model";

const ZONES: Record<number, { empty: Designs; small: Designs[]; big: Record<number, Designs> }> = {
  [Tile.Homes]: { empty: EMPTY_HOMES, small: HOMES, big: BIG_HOMES },
  [Tile.Shops]: { empty: EMPTY_SHOPS, small: SHOPS, big: BIG_SHOPS },
  [Tile.Works]: { empty: EMPTY_WORKS, small: WORKS, big: BIG_WORKS },
};
const CIVICS: Record<number, { side: number; designs: Designs }> = {
  [Tile.Park]: { side: SIDES.park, designs: PARKS },
  [Tile.Police]: { side: SIDES.police, designs: { "Watch tower": police } },
  [Tile.FireStation]: { side: SIDES.fire, designs: { "Three gables": fire } },
  [Tile.Hospital]: { side: SIDES.hospital, designs: { "Four wings": hospital } },
  [Tile.Church]: { side: SIDES.church, designs: { "White steeple": church } },
  [Tile.Coal]: { side: SIDES.coal, designs: { "Four stacks": coal } },
  [Tile.Nuclear]: { side: SIDES.nuclear, designs: { "Twin towers": nuclear } },
  [Tile.Stadium]: { side: SIDES.stadium, designs: { "Crown of lamps": stadium } },
  [Tile.Seaport]: { side: SIDES.seaport, designs: SEAPORTS },
  [Tile.Airport]: { side: SIDES.airport, designs: { "Small control tower": airport } },
};

/** All the designs that something on the map can wear. */
export function designsFor(tile: number, side: number, level: number): Designs {
  const zone = ZONES[tile];
  if (!zone) return CIVICS[tile]!.designs;
  if (!level) return zone.empty;
  return side > 1 ? zone.big[side]! : zone.small[level - 1]!;
}

/**
 * The look of whatever is on a plot. The same design always gives the very same object, so it can be a cache key.
 * `tile` is a `Tile`. An empty zone (level 0) has only a marked-out lot. Level says nothing about bigger zones or civic buildings.
 */
export function modelFor(tile: number, side: number, level: number, look: number): Model {
  const designs = Object.values(designsFor(tile, side, level));
  const n = designs.length;
  // A seaport's look says which side its river is on.
  const i = tile === Tile.Seaport ? look % 4 : Math.floor((look * n) / 256);
  const plain = isZone(tile);
  const key = `${tile} ${plain ? side : 0} ${plain ? level : 0} ${i}`;
  let model = models.get(key);
  if (!model) {
    model = lot(plain ? side : CIVICS[tile]!.side, designs[i]!, 5 + i * 31 + level * 977);
    models.set(key, model);
  }
  return model;
}
const models = new Map<string, Model>();

/**
 * Something that moves, centered on 0, 0 and facing east. `frame` counts up as it moves, for legs and rotors. For an explosion it
 * is its age in ticks.
 */
export function actorModel(kind: ActorKind, frame: number): Model {
  const { frames, once, draw } = MOVERS[kind];
  const at = Math.floor(once ? Math.min(frame, frames - 1) : frame % frames);
  const key = `${kind} ${at}`;
  let model = models.get(key);
  if (!model) models.set(key, (model = lot(1, (k) => draw(k, at))));
  return model;
}
