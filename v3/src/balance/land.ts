/** Lots of homes, Shops and Works by density. Levels: `holds[level]` people or jobs. */
export const land = {
  light: { price: 5, top: 2 },
  medium: { price: 11, top: 3 },
  heavy: { price: 25, top: 5 },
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
    homes: [0, 18, 36, 62, 89, 133],
    shops: [0, 18, 36, 62, 89, 133],
    works: [0, 18, 36, 53, 71, 107],
    farm: [0, 1],
  },
};
