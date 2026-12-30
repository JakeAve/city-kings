/** Stadiums, runways and piers. What a runway or pier needs is in `sites`. `most` is the price at which nobody comes: dollars a year for 1,000 served a day. `boost` is the share added when everyone is served. */
export const business = {
  /** The part of `most` a new city asks. */
  price: 0.25,
  stadium: { most: 35, boost: { homes: 0.15, shops: 0.05, offices: 0.05, works: 0 } },
  runway: { most: 320, boost: { homes: 0, shops: 0.15, offices: 0.15, works: 0.04 } },
  pier: { most: 60, boost: { homes: 0, shops: 0.05, offices: 0.05, works: 0.2 } },
  sizes: {
    stadium1: { jobs: 60, serves: 10_000 },
    stadium2: { jobs: 150, serves: 25_000 },
    stadium3: { jobs: 350, serves: 60_000 },
    runway: { jobs: 500, serves: 4_000 },
    pier: { jobs: 150, serves: 5_000 },
  },
  /** The nearest street must be within this many tiles. */
  reach: 6,
  /** The part of a stadium's fans who also buy something, in Shops within so many tiles of it. */
  fans: { shop: 0.3, reach: 8 },
  /**
   * People from elsewhere, a day: for each park tile by the water, fewer down to none at `pollution` points, for each
   * level of a heritage site, and for this part of the free seats of a stadium. A road brings so many for each job it
   * leads to beyond the map, then each rail over the edge, and each free flight. They shop within `reach`.
   */
  visitors: {
    beach: { each: 100, pollution: 8 },
    heritage: 30,
    seats: 0.3,
    reach: 10,
    by: { road: 0.5, rail: 3_000, flight: 4 },
  },
  /** Flights a day for each filled job in Shops or offices and each resident. */
  flights: { shops: 0.1, low: 0.01, middle: 0.03, high: 0.1 },
  /** Works sell this much to each filled Shops job at home. The rest goes by sea. */
  soldHome: 0.3,
};
