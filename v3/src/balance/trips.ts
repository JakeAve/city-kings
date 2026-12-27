/** Times are in seconds, but the limits are in minutes. */
export const trips = {
  /**
   * Every time that grows with distance, by road, rail, water or on foot, times this. One number to try other speeds:
   * 0.67 is 20 seconds for a tile of plain road, and 1.33 is 40.
   */
  slower: 1,
  workMinutes: 40,
  shopMinutes: 20,
  /** An empty Shops lot says where people without a Shop live: the place with most of them within so many tiles. */
  shoplessNear: 10,
  /** The part of the people who go shopping each day. */
  shoppers: 0.5,
  /** Shops can serve this many shoppers a job at least, or this much more than there are shoppers. */
  shoppersPerJob: 0.9,
  spareCounters: 1.1,
  /** The part of the homes that look again each week. */
  lookAgain: 0.25,
  /** Streets this many minutes apart by car reach about the same jobs, so of those that find too few only one looks in a week. */
  sameJobs: 2,
  noCar: { low: 0.35, middle: 0.12, high: 0.05 },
  /** A tile on foot along the streets. */
  walk: 150,
  /** Parking takes `base`, and a second more for each `crowd` of Shops and Works close together. */
  parking: { base: 20, most: 280, crowd: 1.75, reach: 5, light: 0.3, medium: 1, heavy: 2 },
  /** A road slows above this part of its room, by `slope` for each time its room, up to `most` times. */
  jam: { from: 0.5, slope: 2, most: 6 },
};
