// How good each lot's land is, and how big that lets a building get. No DOM, no canvas, no Svelte. Worked out from what
// is on the map each time and never saved, so it can't disagree with it.

import {
  BIGGEST,
  CUT_OFF_SIZE,
  CRIME_FREE,
  CRIME_REACH,
  CRIME_STEP,
  HOLDS,
  JAMS_BLAME,
  LAND_GRADES,
  LAND_VALUE,
  PARK_REACH,
  PARK_STEP,
  PLANTS,
  POLICE_CUT,
  POLLUTION_REACH,
  POLLUTION_STEP,
  TRAFFIC_MOST,
  TRIP_FREE,
  TRIP_STEP,
  UNCOVERED_SIZE,
} from "./balance";
import { isPlant, type City, type Zone } from "./city";
import { coverOf } from "./stations";
import { NO_WAY, trafficOf, type Traffic } from "./traffic";

/** One lot's land, in whole points. */
export type LandValue = {
  /** What parks nearby add. */
  parks: number;
  /** What Works and coal plants nearby take off. */
  pollution: number;
  /** What crime takes off, after what police do about it. */
  crime: number;
  /** Whether a police station reaches it. */
  policed: boolean;
  /** Whether a fire station does. */
  covered: boolean;
  /** What long trips take off. Works don't mind them. */
  traffic: number;
  /** How long those trips take, in minutes. */
  minutes: number;
  /** Whether full roads are most of why they take too long, and not how far it is. */
  jammed: boolean;
  /** Whether its roads lead to no jobs, or for Shops and Works to no people. */
  cutOff: boolean;
  /** What all that leaves. */
  value: number;
  /** The same if there were no crime and no traffic. */
  calm: number;
};

/**
 * Adds up the sources around a lot, each times how many lots it is nearer than just out of reach. That is the same as
 * adding up the squares of every size around the lot, and `corners` gives a whole square in one go.
 */
function nearby({ width, height }: City, sources: ArrayLike<number>, reach: number) {
  const across = width + 1;
  /** The total of everything above and to the left of each corner between lots. */
  const corners = new Int32Array(across * (height + 1));
  for (let row = 0; row < height; row++) {
    let line = 0;
    for (let col = 0; col < width; col++) {
      line += sources[row * width + col]!;
      corners[(row + 1) * across + col + 1] = corners[row * across + col + 1]! + line;
    }
  }
  return (at: number): number => {
    const col = at % width;
    const row = (at - col) / width;
    let sum = 0;
    if (col >= reach && row >= reach && col + reach < width && row + reach < height) {
      // The same without looking for the map's edge, which most lots are far from and a big map has no time for.
      let topLeft = row * across + col;
      let [topRight, bottomLeft, bottomRight] = [
        topLeft + 1,
        topLeft + across,
        topLeft + across + 1,
      ];
      for (let far = 0; far <= reach; far++) {
        sum += corners[bottomRight]! - corners[bottomLeft]!;
        sum -= corners[topRight]! - corners[topLeft]!;
        topLeft -= across + 1;
        topRight -= across - 1;
        bottomLeft += across - 1;
        bottomRight += across + 1;
      }
      return sum;
    }
    for (let far = 0; far <= reach; far++) {
      const left = Math.max(0, col - far);
      const right = Math.min(width, col + far + 1);
      const top = Math.max(0, row - far) * across;
      const bottom = Math.min(height, row + far + 1) * across;
      sum += corners[bottom + right]! - corners[bottom + left]!;
      sum -= corners[top + right]! - corners[top + left]!;
    }
    return sum;
  };
}

/**
 * Takes the city as it is now, and answers for one lot at a time. A day only asks about the few lots that chance picks,
 * which is far quicker than working out all of them.
 */
export function landOf(
  city: City,
  { minutes: trips, empty, reach }: Traffic = trafficOf(city),
): (at: number) => LandValue {
  const { tiles, sizes } = city;
  const [crowd, dirt, green] = [0, 0, 0].map(() => new Uint8Array(tiles.length)) as [
    Uint8Array,
    Uint8Array,
    Uint8Array,
  ];
  for (let at = 0; at < tiles.length; at++) {
    const land = tiles[at]!;
    if (land === "homes" || land === "shops") crowd[at] = sizes[at]!;
    else if (land === "works") dirt[at] = sizes[at]!;
    else if (land === "park") green[at] = 1;
    else if (isPlant(land)) dirt[at] = PLANTS[land].pollution;
  }
  const cover = coverOf(city);
  const [crowdNear, dirtNear, parksNear] = [
    nearby(city, crowd, CRIME_REACH),
    nearby(city, dirt, POLLUTION_REACH),
    nearby(city, green, PARK_REACH),
  ];
  return (at) => {
    const parks = Math.round(parksNear(at) * PARK_STEP);
    const pollution = Math.round(dirtNear(at) * POLLUTION_STEP);
    const policed = !!cover.police[at];
    const cut = CRIME_FREE + (policed ? POLICE_CUT : 0);
    const crime = Math.max(0, Math.round(crowdNear(at) * CRIME_STEP) - cut);
    const { least, plain, most } = LAND_VALUE;
    const within = (points: number) => Math.max(least, Math.min(most, points));
    const minutes = Math.round(trips[at]!);
    const late = Math.max(0, minutes - TRIP_FREE);
    const traffic =
      tiles[at] === "works" ? 0 : Math.min(TRAFFIC_MOST, Math.round(late * TRIP_STEP));
    return {
      parks,
      pollution,
      crime,
      policed,
      covered: !!cover.fire[at],
      traffic,
      minutes,
      jammed: minutes - empty[at]! >= JAMS_BLAME * late,
      cutOff: reach[at] === NO_WAY,
      value: within(plain + parks - pollution - crime - traffic),
      calm: within(plain + parks - pollution),
    };
  };
}

/** Where a number falls in a list of grades, counted from 0. */
export const gradeOf = (points: number, grades: readonly { from: number }[]) =>
  grades.findLastIndex(({ from }) => points >= from);

/**
 * The biggest a building can get on land of this value, whether or not a fire station covers it, and if it isn't cut off.
 * Works mind only that last one.
 */
export const biggest = (zone: Zone, value: number, covered: boolean, cutOff = false) =>
  cutOff
    ? CUT_OFF_SIZE
    : zone === "works"
      ? HOLDS.works.length - 1
      : Math.min(gradeOf(value, LAND_GRADES) + 1, covered ? BIGGEST : UNCOVERED_SIZE);
