/** Who lives in a home, and the highest tax rate they put up with. */
export const income = {
  /** Low under the first land value, high over the second. A home moves only when it is `margin` past a line. */
  lines: { low: 88, high: 120, margin: 7 },
  /** Points of tax: `base`, plus up to so many for each thing they get, plus or minus `spread` because people differ. */
  putUp: {
    base: 7,
    spread: 5,
    /** For each 1% a stadium adds. */
    fun: 0.1,
    low: { safe: 1, green: 1, near: 2, shops: 2, calm: 0 },
    middle: { safe: 3, green: 2, near: 2, shops: 1, calm: 1 },
    high: { safe: 4, green: 4, near: 1, shops: 1, calm: 3 },
  },
  /** For Shops and Works. `trade` is for each 1% a stadium, airport or seaport adds. */
  firmPutsUp: { base: 11, safe: 1, busy: 3, trade: 0.2 },
  /** Crime at which safety adds nothing, land value from parks and water at which a place is fully green, minutes to work that are near and far. */
  at: { crime: 60, green: 25, near: 10, far: 35 },
  /** What an empty lot is thought to get for the things nobody can know yet. */
  unknown: 0.5,
};
