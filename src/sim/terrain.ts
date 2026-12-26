import { HEIGHT, LAND, WIDTH } from "../balance";
import { type City, Ground, inside, put, SIZE, Tile, xOf, yOf } from "./city";

/** A number from 0 up to 1 that depends only on what goes in. Land is made with this, so it never uses up the city's dice. */
function hash(seed: number, a: number, b = 0): number {
  let m = seed ^ Math.imul(a + 1, 0x9e3779b1);
  m = Math.imul(m ^ (m >>> 16), 0x85ebca6b) ^ Math.imul(b + 1, 0xc2b2ae35);
  m = Math.imul(m ^ (m >>> 15), 0x2c1b3c6d);
  m = Math.imul(m ^ (m >>> 12), 0x297a2d39);
  return ((m ^ (m >>> 15)) >>> 0) / 2 ** 32;
}

/** Smooth noise, 0 to 1: random values on a coarse grid, blended between. */
function noise(seed: number, x: number, y: number): number {
  const [c, r] = [Math.floor(x), Math.floor(y)];
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const [u, v] = [smooth(x - c), smooth(y - r)];
  const corner = (i: number, j: number) => hash(seed, c + i + 1000, r + j + 1000);
  const top = corner(0, 0) * (1 - u) + corner(1, 0) * u;
  const bottom = corner(0, 1) * (1 - u) + corner(1, 1) * u;
  return top * (1 - v) + bottom * v;
}
const layered = (seed: number, x: number, y: number) =>
  (noise(seed, x, y) * 4 + noise(seed + 1, x * 2, y * 2) * 2 + noise(seed + 2, x * 4, y * 4)) / 7;

/** Connected patches of one kind of ground, joined by their sides. */
function patches(ground: Uint8Array, kind: Ground): number[][] {
  const seen = new Uint8Array(SIZE);
  const found: number[][] = [];
  for (let i = 0; i < SIZE; i++) {
    if (seen[i] || ground[i] !== kind) continue;
    const patch = [i];
    seen[i] = 1;
    for (const each of patch) {
      const x = xOf(each);
      for (const next of [
        x > 0 ? each - 1 : -1,
        x < WIDTH - 1 ? each + 1 : -1,
        each - WIDTH,
        each + WIDTH,
      ])
        if (next >= 0 && next < SIZE && !seen[next] && ground[next] === kind) {
          seen[next] = 1;
          patch.push(next);
        }
    }
    found.push(patch);
  }
  return found;
}

/** Lakes, bays and a river. False if the map isn't good enough to play on. */
function pour(ground: Uint8Array, seed: number): boolean {
  let rolls = 0;
  const roll = (from: number, to: number) => from + (to - from) * hash(seed, rolls++, 77);
  const height = (x: number, y: number) => layered(seed, x / LAND.hills, y / LAND.hills);

  // The lowest ground is under water. Its share is chosen first, so land can never run out.
  const heights = Float64Array.from({ length: SIZE }, (_, i) => height(xOf(i), yOf(i)));
  const level = heights.slice().sort()[Math.floor(roll(0, LAND.lakes) * SIZE)]!;
  for (let i = 0; i < SIZE; i++) ground[i] = heights[i]! < level ? Ground.Water : Ground.Land;

  const dig = (x: number, y: number, r: number) => {
    for (let row = Math.floor(y - r); row <= y + r; row++)
      for (let col = Math.floor(x - r); col <= x + r; col++)
        if (inside(col, row) && (row - y) ** 2 + (col - x) ** 2 < r * r)
          ground[row * WIDTH + col] = Ground.Water;
  };
  const start = [
    WIDTH * roll(LAND.start, 1 - LAND.start),
    HEIGHT * roll(LAND.start, 1 - LAND.start),
  ] as const;
  // Walks from the start until it leaves the map. The heading drifts smoothly, so there are bends and never a long straight.
  const flow = (home: number, r: number) => {
    let [x, y]: [number, number] = [...start];
    const own = Math.floor(roll(0, 2 ** 31));
    for (let n = 0; n < SIZE && x > -r && y > -r && x < WIDTH + r && y < HEIGHT + r; n++) {
      dig(x, y, r * (1 + LAND.swell * (2 * noise(own + 1, n / LAND.bend, 0) - 1)));
      const wander = noise(own, n / LAND.bend, 0) + noise(own, (2 * n) / LAND.bend, 9) / 2 - 3 / 4;
      const side = (turn: number) =>
        height(x + LAND.ahead * Math.cos(home + turn), y + LAND.ahead * Math.sin(home + turn));
      const heading = home + LAND.swing * wander + LAND.pull * (side(-1) - side(1));
      x += Math.cos(heading);
      y += Math.sin(heading);
    }
    return [x, y] as const;
  };
  const home = roll(0, 2 * Math.PI);
  const a = flow(home, LAND.river);
  const b = flow(home + Math.PI, LAND.river);
  if (roll(0, 1) < LAND.branchChance) {
    const turn = roll(...LAND.branchTurn);
    flow(home + (roll(0, 1) < 0.5 ? turn : -turn), LAND.branch);
  }

  for (const [kind, other] of [
    [Ground.Water, Ground.Land],
    [Ground.Land, Ground.Water],
  ] as const)
    for (const patch of patches(ground, kind))
      if (patch.length < LAND.smallest) for (const i of patch) ground[i] = other;
  const biggest = Math.max(0, ...patches(ground, Ground.Land).map((patch) => patch.length));
  const apart = Math.hypot(a[0] - b[0], a[1] - b[1]);
  return biggest >= LAND.leastPiece * SIZE && apart >= LAND.endsApart * HEIGHT;
}

/** Fills in the ground and trees of a new city from its seed. The same seed always gives the same land. */
export function makeLand(city: City): void {
  // A bad map is drawn again. If they were all bad, the last one stays: it can still be played.
  for (let n = 0; n < LAND.tries; n++)
    if (pour(city.ground, Math.floor(hash(city.seed, n, 5) * 2 ** 32) | 0)) break;

  for (let i = 0; i < SIZE; i++) {
    const [x, y] = [xOf(i), yOf(i)];
    const woods =
      layered(city.seed + 40, x / LAND.woods, y / LAND.woods) +
      LAND.ragged * (hash(city.seed, i, 41) - 0.5);
    const wooded = city.ground[i] === Ground.Land && woods > LAND.bare;
    put(city, i, wooded ? Tile.Trees : Tile.Empty);
    if (wooded) city.look[i] = Math.floor(hash(city.seed, i, 42) * 256);
  }
}
