export const power = {
  makes: { coal: 700, gas: 500, nuclear: 2_000, solar: 250, wind: 30, hydro: 900 },
  /** These need something: people for waste, farm tiles for biogas. Plants of a kind share what the city has. */
  waste: { most: 400, peopleEach: 100 },
  biogas: { most: 120, farmsEach: 4 },
  /** What a lot uses, by level. */
  uses: [0, 0, 0.25, 0.5, 1, 2],
  /** A plant feeds paved roads and power lines within this many tiles, and a street brings it as far. */
  reach: 3,
  /** Dollars a tile, and a year. Over water it is this many times as much. */
  line: { price: 2, upkeep: 0.1, overWater: 5 },
};
