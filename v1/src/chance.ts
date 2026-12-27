/**
 * Chance, from 0 up to 1, for one lot on one day. It depends on nothing else, so there is nothing to save and
 * no order to keep. What isn't about one lot uses a number below 0 instead, each its own.
 */
export function chance(seed: number, day: number, at: number): number {
  let mix = seed ^ Math.imul(day + 1, 0x9e3779b1);
  mix = Math.imul(mix ^ (mix >>> 16), 0x85ebca6b) ^ Math.imul(at + 1, 0xc2b2ae35);
  mix = Math.imul(mix ^ (mix >>> 15), 0x2c1b3c6d);
  mix = Math.imul(mix ^ (mix >>> 12), 0x297a2d39);
  return ((mix ^ (mix >>> 15)) >>> 0) / 2 ** 32;
}
