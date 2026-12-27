const FAST = Number((globalThis as any).process?.env?.SPEED ?? 1);
/**
 * Times are in thirds of a minute a tile. Room is people a day. Upkeep is dollars a year. `longest` is the widest water
 * a bridge of this kind crosses, in tiles, and 120 is the whole map.
 */
export const roads = {
  dirt: { time: (6 * 4) / FAST, room: 1_300, price: 3, upkeep: 0.15, longest: 4 },
  unpainted: { time: (4 * 4) / FAST, room: 2_700, price: 6, upkeep: 0.3, longest: 6 },
  road: { time: (3 * 4) / FAST, room: 4_000, price: 10, upkeep: 0.5, longest: 10 },
  avenue: { time: (2 * 4) / FAST, room: 9_000, price: 25, upkeep: 1.25, longest: 16 },
  highway: { time: (1 * 4) / FAST, room: 20_000, price: 60, upkeep: 3, longest: 120 },
  /** Price and upkeep of a bridge tile, against the same road on land. */
  bridge: 5,
  /** A lot uses the nearest road within this many tiles. */
  reach: 3,
  /** Jobs beyond the map, for each road that leaves it. */
  jobsBeyond: { dirt: 200, unpainted: 1_000, road: 2_000, avenue: 6_000, highway: 12_000 },
};
