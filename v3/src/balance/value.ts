/** Land value is a sum of points. "Each" is for each step nearer than just out of reach, for each source. */
export const value = {
  base: 70,
  start: 80,
  least: 1,
  most: 250,
  /** The part of the way it moves to its new value each week. */
  speed: 0.5,
  /**
   * Park tiles that touch are one park. It is felt `least` tiles away, and `grow` more for the side of a square of its
   * size. `each` is for a tile of it right here, and gets less until just out of reach.
   */
  parks: { reach: { least: 3, grow: 0.67, most: 12 }, each: 1.2, most: 35 },
  water: { reach: 3, each: 1.2, most: 15 },
  /** For each level of Shops and offices nearby. */
  shopsAround: { reach: 8, each: 0.05, most: 40 },
  crowd: { reach: 8 },
  pollution: {
    reach: 5,
    each: 0.17,
    most: 25,
    works: { ultralight: 0, light: 0, medium: 0.3, heavy: 1 },
    /** Traffic counts as one for this many people a day, up to `mostRoad`. */
    traffic: 6_000,
    mostRoad: 1.5,
  },
  /**
   * Quiet homes: this much more with nobody around, nothing at `crowd` levels around it or at `pollution` points. `estate`
   * is the same for a house on ultralight land, which has a big garden between it and the next one.
   */
  quiet: { most: 20, estate: 55, crowd: 1_600, pollution: 10 },
  /**
   * A busy place can be as good as a quiet one: up to `most` of it with this many levels of Shops and offices around, everything
   * green and no crime.
   */
  prestige: { most: 1, shops: 600 },
  /** Lots within reach count as neighbors. */
  neighbors: { reach: 3 },
  highway: { reach: 2, points: -10 },
  dirtRoad: -8,
  /** Points for the way to work: `best` less a point a minute, down to `worst`, and less for people without a job. */
  commute: { best: 25, worst: -25, jobless: 25, empty: 5 },
  shopping: { all: 8, none: -8 },
};
