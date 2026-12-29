/** Crime from 0 to `most`. */
export const crime = {
  base: 25,
  crowd: 0.045,
  jobless: 40,
  /** For a place in the middle of `troubleFull` homes that went without power, water or work for long. It is felt within reach. */
  trouble: 80,
  troubleFull: 6,
  troubleReach: 4,
  most: 250,
  /** The part that full police cover takes away. */
  police: 0.65,
  /** Below `even` each point adds `safe` to land value, above it each takes `unsafe` away. */
  even: 50,
  safe: 0.3,
  unsafe: 0.9,
};
