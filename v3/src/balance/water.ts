export const water = {
  makes: { pump: 300, tower: 100 },
  /** What a lot uses, by level. */
  uses: [0, 0, 0, 0.5, 1, 1],
  /** A pump or tower feeds paved roads within this many tiles, and a street brings it as far. */
  reach: 3,
  /**
   * A pump gives all it can up to `clean` points of pollution, only the part `least` from `worst` points on, and in
   * between it falls evenly. A treatment plant within `treats` tiles cleans its water. Towers don't mind.
   */
  dirt: { clean: 8, worst: 22, least: 0.2, treats: 10 },
};
