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
};
