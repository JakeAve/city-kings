/**
 * Lots of homes, Shops, offices and Works by density. A lot opens at level `from`. Levels: `holds[level]` people or jobs.
 * Offices hold as many as Shops.
 */
export const land = {
  /** For homes only: farmhouses up to mansions. */
  ultralight: { price: 3, from: 1, top: 1 },
  light: { price: 5, from: 1, top: 2 },
  medium: { price: 11, from: 2, top: 4 },
  heavy: { price: 25, from: 3, top: 5 },
  /** The part of the people on a tile of light land, by income: a yard, or a big house on several tiles. */
  roomy: {
    ultralight: { low: 0.5, middle: 0.35, high: 0.2 },
    light: { low: 1, middle: 0.5, high: 0.25 },
  },
  farm: { price: 3, upkeep: 0 },
  park: { price: 10, upkeep: 0.5 },
  /** A building that is kept as it is, for each lot. Without it, marking a whole city would bring visitors for nothing. */
  heritage: { upkeep: 0.4 },
  /** What they hold is in `sites`. Pollution is for each tile. */
  airport: { price: 125, upkeep: 14, pollution: 2 },
  seaport: { price: 94, upkeep: 7.5, pollution: 1.5 },
  /** Price of clearing a tile. */
  clear: 0,
  /**
   * Price of turning a tile of land into water, and back. Filling is dear, so that a river is crossed by bridge or ferry:
   * `ground.test.ts` compares them.
   */
  dredge: 50,
  fill: 600,
  holds: {
    /** A house, a duplex, small flats, a mid-rise and a tower. */
    homes: [0, 3, 6, 25, 60, 133],
    shops: [0, 3, 6, 25, 60, 133],
    works: [0, 4, 8, 25, 50, 107],
    farm: [0, 1],
  },
};
