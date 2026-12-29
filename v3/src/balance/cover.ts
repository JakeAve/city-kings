/** Police and fire stations: how far they reach, in tiles, and how many people they can serve. */
export const cover = {
  // A small station is for a neighborhood, a medium one for a town, and a large one for most of a big city.
  // Fire is the same as police.
  police1: { reach: 14, serves: 8_000 },
  police2: { reach: 28, serves: 40_000 },
  police3: { reach: 56, serves: 200_000 },
  fire1: { reach: 14, serves: 8_000 },
  fire2: { reach: 28, serves: 40_000 },
  fire3: { reach: 56, serves: 200_000 },
};
