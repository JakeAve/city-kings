export const growth = {
  /** Land value Shops and offices need for each level, and the score Works need out of `worksScore`. */
  needs: {
    shops: [0, 10, 30, 60, 80, 95],
    offices: [0, 80, 85, 95, 120, 150],
    works: [0, 15, 45, 65, 75, 85],
  },
  worksScore: 80,
  /** Points of land value that dense land adds for an office, or a crowded center would have none. */
  officeLand: { ultralight: 0, light: 0, medium: 0, heavy: 35 },
  /** The chance each week that a lot with everything it needs grows, times its desire, and that one in trouble shrinks. */
  grow: 0.18,
  shrink: 0.04,
  /** A building stays until it is this far under what its level needs. */
  slack: 8,
  /** The desire a lot needs for each level. It shrinks when it is `desireSlack` under what its level needs, or under `desireLeast`. */
  desire: [0, 0.1, 0.2, 0.35, 0.55, 0.75],
  desireSlack: 0.15,
  desireLeast: 0.05,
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
  /** Low incomes come where fewer jobs are open. */
  low: { peoplePerJob: 1.05, joblessGrow: 0.3 },
  /**
   * The part of the people of each income who can work in an office. The city never gets more office jobs than that, or
   * nobody would need Works, which pollute and pay less.
   */
  officeWorkers: { low: 0, middle: 0.2, high: 0.7 },
  /** Offices close, a few each week, while the city has this many times as many office jobs as people for them. */
  officesLeave: 1.1,
  jobsPerPerson: 1.15,
  jobsAhead: 200,
  /** Homes that reach no place with this many open jobs wait for new ones. A new workplace counts on them. */
  manyJobs: 30,
};
