// Who has power. No DOM, no canvas, no Svelte. Worked out from what is on the map each time and never saved, so it can't
// disagree with it.

import { PLANTS, POWER_USE, PRICES, ROAD_REACH } from "./balance";
import { bigBuildings, isPlant, isRoad, isZone, type Area, type City } from "./city";

/** What each lot gets. These are also the grades of the map's power layer, from none to full. */
export const [NOT_JOINED, GOES_WITHOUT, POWERED] = [0, 1, 2];

export type Power = {
  /** What the plants that a road reaches make between them. */
  makes: number;
  /** What every building there is needs. */
  needs: number;
  /** What is left for lots to grow with. */
  spare: number;
  /** Whether any building isn't getting what it needs. */
  short: boolean;
  /** For each lot, one of the three above. */
  lots: Uint8Array;
  /** For each lot, above 0 if it is a road that carries power. */
  carries: Uint8Array;
};

/** Which way power went to reach a road, in columns and rows: from a plant, then left, right, up and down. */
const WAYS = [
  [0, 0],
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;

/** Every road close enough to join something this big to it, diagonals included. */
export function* roadsNear({ width, height, tiles }: City, area: Area) {
  const [left, right] = [area.left - ROAD_REACH, area.right + ROAD_REACH];
  const [top, bottom] = [area.top - ROAD_REACH, area.bottom + ROAD_REACH];
  for (let row = Math.max(0, top); row <= Math.min(height - 1, bottom); row++)
    for (let col = Math.max(0, left); col <= Math.min(width - 1, right); col++)
      if (isRoad(tiles[row * width + col]!)) yield row * width + col;
}

/** What the building on a lot needs to run. */
export function needAt({ tiles, sizes }: City, at: number): number {
  const land = tiles[at]!;
  return isZone(land) ? POWER_USE[land][sizes[at]!]! : 0;
}

/**
 * Roads carry power from the plants, and every lot near one of those gets some while it lasts. All plants share one
 * supply. It goes to the lots nearest to a plant by road first, so when it runs out, it is always the farthest that go
 * without.
 */
export function powerOf(city: City): Power {
  const { tiles, sizes, width, height } = city;
  const lots = new Uint8Array(tiles.length);
  const carries = new Uint8Array(tiles.length);
  let [makes, needs] = [0, 0];

  // Outwards along the roads from all plants at once, a lot at a time, so the list ends up nearest first.
  const roads: number[] = [];
  /** `way` is where in `WAYS` the power came from. */
  const join = (at: number, way: number) => {
    if (carries[at] || !isRoad(tiles[at]!)) return;
    carries[at] = way + 1;
    roads.push(at);
  };
  for (const plant of bigBuildings(city)!) {
    if (!isPlant(plant.kind)) continue;
    let joined = false;
    for (const at of roadsNear(city, plant)) {
      joined = true;
      join(at, 0);
    }
    if (joined) makes += PLANTS[plant.kind].makes;
  }
  for (let at = 0; at < tiles.length; at++) if (sizes[at]) needs += needAt(city, at);

  let spare = makes;
  let ranOut = false;
  for (let next = 0; next < roads.length; next++) {
    const at = roads[next]!;
    const col = at % width;
    const row = (at - col) / width;
    if (col > 0) join(at - 1, 1);
    if (col < width - 1) join(at + 1, 2);
    if (row > 0) join(at - width, 3);
    if (row < height - 1) join(at + width, 4);
    // The road the power came from has seen to all but the lots farthest ahead.
    const [ahead, down] = WAYS[carries[at]! - 1]!;
    const left = Math.max(0, col + (ahead > 0 ? ROAD_REACH : -ROAD_REACH));
    const right = Math.min(width - 1, col + (ahead < 0 ? -ROAD_REACH : ROAD_REACH));
    const top = Math.max(0, row + (down > 0 ? ROAD_REACH : -ROAD_REACH));
    const bottom = Math.min(height - 1, row + (down < 0 ? -ROAD_REACH : ROAD_REACH));
    for (let r = top; r <= bottom; r++)
      for (let lot = r * width + left; lot <= r * width + right; lot++) {
        if (lots[lot] !== NOT_JOINED) continue;
        const need = needAt(city, lot);
        // Nothing past the first that can't have what it needs gets any, so there is one clear edge.
        ranOut ||= need > spare;
        lots[lot] = ranOut ? GOES_WITHOUT : POWERED;
        if (!ranOut) spare -= need;
      }
  }
  return { makes, needs, spare: ranOut ? 0 : spare, short: needs > makes - spare, lots, carries };
}

/** For a city from before there was power: out of debt, and enough for the coal plants it needs after its free one. */
export function fundsForPower(city: City): number {
  const { funds } = city.money;
  const plants = Math.ceil(powerOf(city).needs / PLANTS.coal.makes);
  return plants ? Math.max(0, funds) + (plants - 1) * PRICES.coal : funds;
}
