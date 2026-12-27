/**
 * What fills land that is marked for one thing. One of each part makes a unit, and units are added while they fit.
 * The first part gives the unit its name. `long` by `wide` are tiles, either way around. One part is enough for
 * `serves` units. A part with `shore` stands by water.
 */
export const sites = {
  airport: {
    runway: { long: 5, wide: 1, serves: 1, shore: 0 },
    apron: { long: 5, wide: 2, serves: 1, shore: 0 },
    terminal: { long: 3, wide: 2, serves: 1, shore: 0 },
    hangar: { long: 2, wide: 2, serves: 1, shore: 0 },
  },
  seaport: {
    pier: { long: 3, wide: 2, serves: 1, shore: 1 },
    yard: { long: 3, wide: 2, serves: 1, shore: 0 },
  },
  farm: {
    field: { long: 3, wide: 2, serves: 1, shore: 0 },
    /** More fields than the map has room for, so a farm of any size has one. */
    farmhouse: { long: 2, wide: 2, serves: 10_000, shore: 0 },
  },
};
/** Ships sail between a pier and the edge of the map. 1 for the bridges they pass under. */
export const ships = {
  under: { dirt: 0, unpainted: 0, road: 0, avenue: 1, highway: 1, rail: 0 },
  /** The part of a pier's work that is left when a low bridge or a dam is in the way. */
  blocked: 0.5,
};
