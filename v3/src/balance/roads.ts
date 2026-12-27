/**
 * Times are in thirds of a minute a tile. Room is people a day. Upkeep is dollars a year. `longest` is the widest water
 * a bridge of this kind crosses, in tiles, and 120 is the whole map. `shipsPass` is 1 if ships fit under it.
 */
export const roads = {
  dirt: { time: 6, room: 1_300, price: 3, upkeep: 0.2, longest: 4, shipsPass: 0 },
  unpainted: { time: 4, room: 2_700, price: 6, upkeep: 0.4, longest: 6, shipsPass: 0 },
  road: { time: 3, room: 4_000, price: 10, upkeep: 0.7, longest: 10, shipsPass: 0 },
  avenue: { time: 2, room: 9_000, price: 25, upkeep: 1.75, longest: 16, shipsPass: 1 },
  highway: { time: 1, room: 20_000, price: 60, upkeep: 4.2, longest: 120, shipsPass: 1 },
  /** Price and upkeep of a bridge tile, against the same road on land. */
  bridge: 5,
  /** A lot uses the nearest road within this many tiles. */
  reach: 3,
  /** Jobs beyond the map, for each road that leaves it. */
  jobsBeyond: { dirt: 200, unpainted: 1_000, road: 2_000, avenue: 6_000, highway: 12_000 },
};
