// What police and fire stations cover. No DOM, no canvas, no Svelte. Worked out from what is on the map each time and
// never saved, so it can't disagree with it.

import { STATION_REACH } from "./balance";
import { bigBuildings, isStation, STATIONS, type Area, type City, type Station } from "./city";
import { roadsNear } from "./power";

/** Every lot within this many of an area, as far as the map goes. */
export const around = (
  { width, height }: Pick<City, "width" | "height">,
  { left, top, right, bottom }: Area,
  reach: number,
): Area => ({
  left: Math.max(0, left - reach),
  top: Math.max(0, top - reach),
  right: Math.min(width - 1, right + reach),
  bottom: Math.min(height - 1, bottom + reach),
});

/** The square that each station covers. One without a road near it covers nothing. */
export const squaresOf = (city: City): (Area & { kind: Station })[] =>
  bigBuildings(city)!.flatMap((each) =>
    isStation(each.kind) && !roadsNear(city, each).next().done
      ? [{ kind: each.kind, ...around(city, each, STATION_REACH) }]
      : [],
  );

/** For each kind of station, 1 for every lot that one of them covers. All of a square is covered equally. */
export function coverOf(city: City): Record<Station, Uint8Array> {
  const lots = () => new Uint8Array(city.tiles.length);
  const cover = Object.fromEntries(STATIONS.map((kind) => [kind, lots()]));
  for (const { kind, left, top, right, bottom } of squaresOf(city))
    for (let row = top; row <= bottom; row++)
      cover[kind]!.fill(1, row * city.width + left, row * city.width + right + 1);
  return cover as Record<Station, Uint8Array>;
}
