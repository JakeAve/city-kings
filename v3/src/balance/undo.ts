export const undo = {
  /** Older actions can't be undone. A year. */
  weeks: 48,
  /** How many actions are remembered. Most take 2 to 10 KB, and one over the whole map 150 KB. */
  most: 1_000,
};
