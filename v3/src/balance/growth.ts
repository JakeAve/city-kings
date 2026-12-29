export const growth = {
  /** Land value homes, Shops and offices need for each level, and the score Works need out of `worksScore`. */
  needs: {
    homes: [0, 20, 50, 75, 95, 110],
    shops: [0, 10, 30, 60, 80, 95],
    /** A lot on Shops land that opens where shoppers are missing. */
    offices: [0, 100, 125, 150, 165, 180],
    works: [0, 15, 45, 65, 75, 85],
  },
  worksScore: 80,
  /** Points of land value that dense land adds for an office, or a crowded center would have none. */
  officeLand: { ultralight: 0, light: 0, medium: 0, heavy: 35 },
  /** The chance each week that a lot with everything it needs grows, and that one in trouble shrinks. */
  grow: 0.13,
  shrink: 0.04,
  /** A building stays until it is this far under what its level needs. */
  slack: 8,
  /** It grows when the tax is this far below what people put up with, and shrinks when this far above. */
  taxMargin: 0.5,
  /** A home grows only if fewer than `joblessGrow` find no job, and shrinks when more than `joblessLeave` do. */
  joblessGrow: 0.25,
  joblessLeave: 0.45,
  /** Shops and Works grow when this part of their jobs is taken, and shrink when less than the second is. */
  workersGrow: 0.85,
  workersLeave: 0.5,
  /**
   * Shoppers who live in reach for each Shops job in reach, also when they shop elsewhere now, or the first Shops would
   * serve everybody and keep the others from opening. An empty Shop opens and an open one grows if there are this many with
   * its new jobs, and it shrinks below the last.
   */
  shoppersOpen: 0.6,
  shoppersGrow: 0.8,
  shoppersLeave: 0.4,
  /** From this level on a lot needs fire cover. */
  fireFrom: 4,
  fireCover: 0.3,
  /**
   * The road a lot needs for each level: 1 is dirt, 2 unpainted, 3 a plain road. On dirt only the part `onDirt` of the
   * lots can be used, but all ultralight ones.
   */
  roadFor: [0, 1, 3, 3, 3, 3],
  onDirt: 0.5,
  /** Homes grow up to this many people a job, Shops and Works up to this many jobs a person and a few more. */
  peoplePerJob: 1.05,
  jobsPerPerson: 1.15,
  jobsAhead: 200,
  /** Homes that reach no place with this many open jobs wait for new ones. A new workplace counts on them. */
  manyJobs: 30,
};
