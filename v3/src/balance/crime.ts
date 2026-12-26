/** Crime from 0 to `most`. */
export const crime = {
  base: 25,
  crowd: 0.045,
  jobless: 80,
  most: 250,
  /** The part that full police cover takes away. */
  police: 0.65,
  /** Below `even` each point adds `safe` to land value, above it each takes `unsafe` away. */
  even: 50,
  safe: 0.3,
  unsafe: 0.6,
};
