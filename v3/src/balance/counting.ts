/**
 * A big city is counted more coarsely, or a week would take seconds. Each list has a number for each level, level 1 first.
 * A place is a tile of street, by car or on foot, or a tile of a line.
 */
export const counting = {
  /** A city goes up to a level when its network has more places than this. A full map of 256 by 256 has 35,000. */
  from: [0, 60_000, 300_000],
  /** It goes back down when it has less than this part of them. */
  down: 0.8,
  /** People stream over stretches of road at most so many minutes long, or over each tile where this is 0. */
  stretch: [0, 4, 8],
  /** The same for people on foot, who walk only a few tiles. */
  onFoot: [0, 0, 8],
  /** A quiet district is counted every so many weeks, and does then what it would do in all of them. */
  every: [1, 4, 8],
  /** People look for work and for Shops every so many weeks. Each is a search of the whole map. */
  look: { work: [1, 1, 2], shop: [1, 4, 4] },
  /** So is asking whether homes that grow find work, and who would come to the first jobs on a street. */
  ask: [1, 2, 2],
  /** The side of a district, in tiles. */
  district: 64,
  /** Pumps, beaches and stadiums are looked at every week, in squares of so many tiles. */
  block: 8,
  /** What the player builds is felt in districts within so many tiles. No field reaches farther. */
  near: 24,
  /** A district is counted every week while more than this part of its lots gets bigger or smaller in a week. */
  much: 0.01,
};
