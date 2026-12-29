/**
 * Who lives in a home, and how much people and firms want to build on a lot. Desire goes from 0 to 1: a sum of points for
 * what a place gives, times what the tax leaves of it. A low desire means slower and smaller, and never nothing at all.
 */
export const income = {
  /** High over this land value. A home moves only when it is `margin` past the line. */
  lines: { high: 120, margin: 7 },
  /**
   * What makes a place one for low incomes, as parts of 1. Each counts from nothing at the first number of `from` to all of
   * its part at the second. Low incomes come when the sum is `at`, and others come back when it is `margin` less.
   */
  poor: {
    parts: { utilities: 0.5, crime: 0.25, jobs: 0.125, pollution: 0.0625, parks: 0.0625 },
    from: {
      /** Points, see `outage`. */
      utilities: [0, 48],
      crime: [40, 100],
      /** The part of the people without a job. */
      jobs: [0.1, 0.5],
      /** Points of land value that pollution takes. */
      pollution: [4, 12],
      /** Points of land value from parks and water. It counts for less of them. */
      parks: [8, 0],
    },
    at: 0.25,
    margin: 0.1,
  },
  /** Points a home gets for a week without power or water, and loses for a week with them. So now and then counts too. */
  outage: { without: 2, with: 1 },
  /** People of an income only come if their desire is this high, and those who live there stay until it is `margin` less. */
  accepts: { from: 0.45, margin: 0.1 },
  /** `base`, and up to so much for each thing a place gives. `neighbors` is for well-built lots around it. `fun` is for each 1% a stadium adds. */
  wants: {
    low: { base: 0.7, safe: 0, green: 0, near: 0.05, shops: 0.1, calm: 0, fun: 0.005 },
    middle: { base: 0.35, safe: 0.2, green: 0.1, near: 0.15, shops: 0.15, calm: 0.05, fun: 0.005 },
    high: { base: 0.2, safe: 0.2, green: 0.15, near: 0.05, shops: 0.05, calm: 0.3, fun: 0.005 },
    neighbors: 0.08,
  },
  /** For Shops and Works. `trade` is for each 1% a stadium, airport or seaport adds. */
  firmWants: { base: 0.55, safe: 0.1, busy: 0.3, trade: 0.01 },
  /**
   * What a tax leaves of the desire: all up to `fine`, the part `keeps` at `sharp`, nothing at `none`, and evenly in
   * between. Where a place gives everything, people see up to `ease` points less.
   */
  tax: {
    low: { fine: 9, sharp: 9, keeps: 1, none: 12 },
    middle: { fine: 8, sharp: 12, keeps: 0.65, none: 14 },
    high: { fine: 10, sharp: 15, keeps: 0.85, none: 18 },
    firms: { fine: 8, sharp: 11, keeps: 0.6, none: 13 },
    ease: 1.5,
  },
  /** People differ, so one lot fills up to this part faster and another slower. */
  taste: 0.5,
  /** Crime at which safety adds nothing, land value from parks and water at which a place is fully green, minutes to work that are near and far. */
  at: { crime: 60, green: 25, near: 10, far: 35 },
  /** What an empty lot is thought to get for the things nobody can know yet. */
  unknown: 0.5,
  /**
   * Weeks without power, water or work. Crime grows between the two of `crime`, and from `leaves` on people move out. With
   * them back, the weeks go down `mends` times as fast.
   */
  hardship: { crime: [36, 60], leaves: 78, mends: 2 },
};
