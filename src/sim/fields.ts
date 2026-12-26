import {
  COVER_SPREADS,
  CRIME_BASE,
  CRIME_MAX,
  CRIME_TOP,
  DENSITY_PER_UNIT,
  DENSITY_SCALE,
  GROWTH_STILL,
  HEAVY_TRAFFIC,
  HEIGHT,
  JOB_WEIGHT,
  LIGHT_TRAFFIC,
  MAX_DISTANCE,
  NATURE_CELL,
  NATURE_MAX,
  NATURE_PER_TILE,
  POLLUTION,
  STATION_HANDICAP,
  STATION_STRENGTH,
  TRAFFIC_FIGURE,
  VALUE_BASE,
  VALUE_CRIME,
  VALUE_CRIME_LOSS,
  VALUE_MAX,
  VALUE_SLOPE,
  WIDTH,
} from "../balance";
import { sumCells, unitsAt } from "./census";
import type { City, Field } from "./city";
import {
  FIELD_CELLS,
  Ground,
  hasRoad,
  isBuilding,
  isZone,
  readField,
  SIZE,
  Tile,
  xOf,
  yOf,
} from "./city";
import { nearestRoad } from "./traffic";

const FULL = 255;
const cells = (cell: number) =>
  new Float32Array(Math.ceil(WIDTH / cell) * Math.ceil(HEIGHT / cell));
// Working space, filled afresh every time. Nothing is remembered in it.
const small = cells(FIELD_CELLS.density);
const smallSpare = cells(FIELD_CELLS.density);
const nature = cells(NATURE_CELL);
const natureSpare = cells(NATURE_CELL);
const cover = cells(FIELD_CELLS.policeCover);
const coverSpare = cells(FIELD_CELLS.policeCover);

/** Sets each cell of `out` from its own value in `from` and the sum of its 4 neighbors. */
function spread(
  from: Float32Array,
  out: Float32Array,
  w: number,
  mix: (own: number, around: number) => number,
) {
  const h = from.length / w;
  for (let y = 0, n = 0; y < h; y++)
    for (let x = 0; x < w; x++, n++) {
      const around =
        (x > 0 ? from[n - 1]! : 0) +
        (x < w - 1 ? from[n + 1]! : 0) +
        (y > 0 ? from[n - w]! : 0) +
        (y < h - 1 ? from[n + w]! : 0);
      out[n] = mix(from[n]!, around);
    }
}
/** Neighbors add to each other, so a cluster counts for more than the same things far apart. */
const gather = (own: number, around: number) => Math.min(FULL, (own + around) / 4);
/** The same without a ceiling, for values that are scaled afterwards. */
const gatherAll = (own: number, around: number) => (own + around) / 4;
const soften = (own: number, around: number) => (own + around / 4) / 2;

export function measureDensity(city: City) {
  const { density } = city.fields;
  small.fill(0);
  for (let i = 0; i < SIZE; i++) {
    const tile = city.tiles[i]!;
    if (!isZone(tile)) continue;
    const first = city.plot[i]!;
    const weight = tile === Tile.Homes ? DENSITY_PER_UNIT : DENSITY_PER_UNIT * JOB_WEIGHT;
    const at = Math.floor(yOf(i) / density.cell) * density.w + Math.floor(xOf(i) / density.cell);
    small[at]! += (unitsAt(city, first) / city.side[first]! ** 2) * weight;
  }
  spread(small, smallSpare, density.w, gatherAll);
  spread(smallSpare, small, density.w, gatherAll);
  spread(small, smallSpare, density.w, gatherAll);
  store(density, smallSpare, (n) => n * DENSITY_SCALE);
}

export function measurePollution(city: City) {
  const { traffic, pollution } = city.fields;
  sumCells(small, pollution.cell, (i) => {
    const tile = city.tiles[i]!;
    if (hasRoad(tile)) {
      const cars = readField(traffic, xOf(i), yOf(i));
      return cars >= HEAVY_TRAFFIC
        ? POLLUTION.heavyRoad
        : cars >= LIGHT_TRAFFIC
          ? POLLUTION.lightRoad
          : 0;
    }
    if (tile === Tile.Works) return city.level[city.plot[i]!] ? POLLUTION.works : 0;
    if (tile === Tile.Coal || tile === Tile.Seaport || tile === Tile.Airport)
      return POLLUTION.heavy;
    if (tile === Tile.Fire) return POLLUTION.fire;
    return tile === Tile.Radiation ? POLLUTION.radiation : 0;
  });
  for (let n = 0; n < small.length; n++) small[n] = Math.min(FULL, small[n]!);
  spread(small, smallSpare, pollution.w, gather);
  spread(smallSpare, small, pollution.w, gather);
  store(pollution, small);
}

/** The middle of everything built, in tiles. The middle of the map while there is nothing. */
export function cityCenter(city: City) {
  let [x, y, count] = [0, 0, 0];
  for (let i = 0; i < SIZE; i++)
    if (isBuilding(city.tiles[i]!)) {
      x += xOf(i);
      y += yOf(i);
      count++;
    }
  return count ? { x: x / count, y: y / count } : { x: WIDTH / 2, y: HEIGHT / 2 };
}
/** Across plus down, in cells of the land value map. */
export const distanceTo = (center: { x: number; y: number }, x: number, y: number) =>
  Math.min(MAX_DISTANCE, (Math.abs(x - center.x) + Math.abs(y - center.y)) / FIELD_CELLS.landValue);

const isBuilt = (tile: number) => tile >= Tile.Road;

/** Only cells with something built have a value. The rest are 0. */
export function measureLandValue(city: City) {
  const { landValue, pollution, crime } = city.fields;
  const isNature = (i: number) => {
    const tile = city.tiles[i];
    return (
      tile === Tile.Trees ||
      tile === Tile.Park ||
      (tile === Tile.Empty && city.ground[i] === Ground.Water)
    );
  };
  sumCells(nature, NATURE_CELL, (i) => (isNature(i) ? NATURE_PER_TILE : 0));
  const natureW = Math.ceil(WIDTH / NATURE_CELL);
  spread(nature, natureSpare, natureW, (own, around) =>
    Math.min(NATURE_MAX, (own + around / 4) / 2),
  );

  sumCells(small, landValue.cell, (i) => (isBuilt(city.tiles[i]!) ? 1 : 0));
  const center = cityCenter(city);
  for (let n = 0; n < small.length; n++) {
    if (!small[n]) {
      landValue.data[n] = 0;
      continue;
    }
    const x = (n % landValue.w) * landValue.cell;
    const y = Math.floor(n / landValue.w) * landValue.cell;
    const green = natureSpare[Math.floor(y / NATURE_CELL) * natureW + Math.floor(x / NATURE_CELL)]!;
    const value =
      (VALUE_BASE - distanceTo(center, x, y)) * VALUE_SLOPE +
      green -
      pollution.data[n]! -
      Math.max(0, crime.data[n]! - VALUE_CRIME) * VALUE_CRIME_LOSS;
    landValue.data[n] = Math.max(1, Math.min(VALUE_MAX, value));
  }
}

export function measureCrime(city: City) {
  const { crime, landValue, density, policeCover } = city.fields;
  for (let n = 0; n < crime.data.length; n++) {
    const value = landValue.data[n]!;
    if (!value) {
      crime.data[n] = 0;
      continue;
    }
    const police = readField(
      policeCover,
      (n % crime.w) * crime.cell,
      Math.floor(n / crime.w) * crime.cell,
    );
    const all = Math.min(CRIME_TOP, CRIME_BASE - value + density.data[n]!) - police;
    crime.data[n] = Math.max(0, Math.min(CRIME_MAX, all));
  }
}

/** How strongly a police or fire station works, 0 to 1. */
export const stationStrength = (city: City, i: number) =>
  city.effect[city.tiles[i] === Tile.Police ? "police" : "fire"] *
  (city.powered[i] ? 1 : STATION_HANDICAP) *
  (nearestRoad(city, i) === -1 ? STATION_HANDICAP : 1);

export function measureCover(city: City, service: "police" | "fire") {
  const field = service === "police" ? city.fields.policeCover : city.fields.fireCover;
  const station = service === "police" ? Tile.Police : Tile.FireStation;
  sumCells(cover, field.cell, (i) =>
    city.tiles[i] === station && city.plot[i] === i
      ? STATION_STRENGTH * stationStrength(city, i)
      : 0,
  );
  let [from, to] = [cover, coverSpare];
  for (let n = 0; n < COVER_SPREADS; n++) {
    spread(from, to, field.w, soften);
    [from, to] = [to, from];
  }
  store(field, from);
}

/** The growth layer slowly forgets. */
export function fadeGrowth(city: City) {
  const { data } = city.fields.growth;
  for (let n = 0; n < data.length; n++) data[n]! += Math.sign(GROWTH_STILL - data[n]!);
}

function store(field: Field, from: Float32Array, change = (n: number) => n) {
  for (let n = 0; n < from.length; n++) field.data[n] = Math.min(FULL, change(from[n]!));
}

/** The city's averages, as in the report. */
export function averages(city: City) {
  const { landValue, crime, pollution, traffic } = city.fields;
  let [built, value, crimes, cars, dirty, dirt] = [0, 0, 0, 0, 0, 0];
  for (let n = 0; n < landValue.data.length; n++) {
    if (pollution.data[n]) {
      dirty++;
      dirt += pollution.data[n]!;
    }
    if (!landValue.data[n]) continue;
    built++;
    value += landValue.data[n]!;
    crimes += crime.data[n]!;
    cars += traffic.data[n]!;
  }
  return {
    landValue: built ? value / built : 0,
    crime: built ? crimes / built : 0,
    pollution: dirty ? dirt / dirty : 0,
    traffic: (cars / (built + 1)) * TRAFFIC_FIGURE,
  };
}
