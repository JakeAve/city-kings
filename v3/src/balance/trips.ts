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
  /** The part of the people with a job or a Shop who look for another each week. */
  lookAgain: 0.005,
  /** With more places on its network than this, a city spreads what needs a search of the whole map over a month. */
  turnsFrom: 100_000,
  /**
   * How often in a week those who found nothing are sent on: at most so many times, and no more once a round finds places
   * for less than `part` of the people. In a city under `people` that part is smaller, down to 0, as rounds cost less there
   * and its jobs are farther apart.
   */
  rounds: 8,
  enough: { part: 0.001, people: 120_000 },
  /** To say who would come to a new workplace, this part of the people looks. */
  wouldLook: 0.02,
  /** So many more look again after a road, line or fare changed, and that fades by this each week. */
  news: { lookAgain: 0.1, fades: 0.9 },
  /** Of two ways, a third as many people take one that is 1 minute over `sharp` longer. */
  sharp: 2,
  /** A way that fewer than this part of the people would take is no way. */
  nobody: 0.01,
  /** People pass by a place when less of its room is left than this times the part of people who look, and go up to so many minutes farther. */
  full: 10,
  detour: 35,
  /** When jobs or homes go, each street near them loses at most this part at first. */
  losesFirst: 0.1,
  /** What is in reach is counted between streets that hang together within so many tiles. */
  area: 8,
  noCar: { low: 0.35, middle: 0.12, high: 0.05 },
  /** A tile on foot along the streets. */
  walk: 150,
  /** Parking takes `base`, and a second more for each `crowd` of Shops and Works close together. */
  parking: { base: 20, most: 280, crowd: 1.75, reach: 5, light: 0.3, medium: 1, heavy: 2 },
  /** A road slows above this part of its room, by `slope` for each time its room, up to `most` times. */
  jam: { from: 0.5, slope: 2, most: 6 },
};
