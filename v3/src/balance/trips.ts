const FAST = Number((globalThis as any).process?.env?.SPEED ?? 1);
/** Times are in thirds of a minute, but the limits are in minutes. */
export const trips = {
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
  noCar: { low: 0.35, middle: 0.12, high: 0.05 },
  /** A tile on foot along the streets. */
  walk: 60 / FAST,
  /** Parking takes `base`, and longer where Shops and Works stand close together. */
  parking: { base: 4, most: 56, crowd: 35 / 4, reach: 5, light: 0.3, medium: 1, heavy: 2 },
  /** A road slows above this part of its room, by `slope` for each time its room, up to `most` times. */
  jam: { from: 0.5, slope: 2, most: 6 },
};
