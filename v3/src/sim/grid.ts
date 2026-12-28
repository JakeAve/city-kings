import { around, inside, SIZE, tileAt, WIDTH, xOf } from "./city";

// What power has in common with water: tiles that carry it, sources that feed them, and lots that use it.

/** The joined networks of one map. It follows from the map alone. */
export interface Grid {
  /** Networks are numbered from 0. Those below `fed` have a source. */
  count: number;
  fed: number;
  /** The network of each tile that carries, or is part of a source. -1 for the others. */
  net: Int32Array;
  /** The network of each source, in the order they were given. */
  sources: number[];
  /** The fed network a new tile here would join because a source is near, or -1. */
  near: Int32Array;
  /** The network each lot uses, or -1. */
  uses: Int32Array;
  /** The lots of all fed networks, those nearest to a source along the network first. */
  order: number[];
}
export interface Supply {
  makes: number;
  uses: number;
}
/** What each network makes and uses, by its number, and 1 for each lot that goes without. */
export interface Shares {
  nets: Supply[];
  dark: Uint8Array;
}
/** Where a network could be joined to a fed one: the first tile that is missing, seen from the source, and how many are. */
export interface Gap {
  at: number;
  missing: number;
}

function beside(i: number, visit: (next: number) => void) {
  const x = xOf(i);
  if (x > 0) visit(i - 1);
  if (x < WIDTH - 1) visit(i + 1);
  if (i >= WIDTH) visit(i - WIDTH);
  if (i < SIZE - WIDTH) visit(i + WIDTH);
}

export interface GridPlan {
  carries: (i: number) => boolean;
  /** The top left tile and side of each source. It feeds every tile that carries within `reach`, and so joins them. */
  sources: readonly { x: number; y: number; size: number }[];
  /** Lots, and the tiles that bring it to those within `reach`. */
  lots: readonly number[];
  /** The nearest street to each lot. */
  door: Int32Array;
  serves: (i: number) => boolean;
  reach: number;
}

/** Finds the networks. Cost: a few looks at each tile, however big the city is. */
export function gridOf({ carries, sources, lots, door, serves, reach }: GridPlan): Grid {
  const net = new Int32Array(SIZE).fill(-1);
  const near = new Int32Array(SIZE).fill(-1);
  const steps = new Int32Array(SIZE).fill(-1);
  const carry = Uint8Array.from({ length: SIZE }, (_, i) => (carries(i) ? 1 : 0));
  // The tiles each source feeds, and the sources that feed each of them.
  const feeds = sources.map(({ x, y, size }) => {
    const all: number[] = [];
    for (let b = y - reach; b < y + size + reach; b++)
      for (let a = x - reach; a < x + size + reach; a++) if (inside(a, b)) all.push(tileAt(a, b));
    return all;
  });
  const fedBy = new Map<number, number[]>();
  feeds.forEach((all, n) => {
    for (const i of all) if (carry[i]) fedBy.set(i, [...(fedBy.get(i) ?? []), n]);
  });

  let count = 0;
  let found: number[] = [];
  const ofSource = sources.map(() => -1);
  const visit = (i: number) => {
    if (!carry[i] || net[i] !== -1) return;
    net[i] = count;
    found.push(i);
  };
  const feed = (n: number) => {
    if (ofSource[n] !== -1) return;
    ofSource[n] = count;
    feeds[n]!.forEach(visit);
  };
  const flood = () => {
    for (const i of found) {
      fedBy.get(i)?.forEach(feed);
      beside(i, visit);
    }
    found = [];
    count++;
  };
  sources.forEach((_, n) => {
    if (ofSource[n] !== -1) return;
    feed(n);
    flood();
  });
  const fed = count;
  for (let i = 0; i < SIZE; i++) {
    if (!carry[i] || net[i] !== -1) continue;
    visit(i);
    flood();
  }

  // Steps along the network from the nearest source.
  const queue: number[] = [];
  const walk = (i: number, n: number) => {
    if (!carry[i] || steps[i] !== -1) return;
    steps[i] = n;
    queue.push(i);
  };
  for (const all of feeds) for (const i of all) walk(i, 0);
  for (const i of queue) beside(i, (next) => walk(next, steps[i]! + 1));

  sources.forEach(({ x, y, size }, n) => {
    for (const i of feeds[n]!) near[i] = ofSource[n]!;
    for (let b = y; b < y + size; b++)
      for (let a = x; a < x + size; a++)
        if (net[tileAt(a, b)] === -1) net[tileAt(a, b)] = ofSource[n]!;
  });

  const uses = new Int32Array(SIZE).fill(-1);
  const far = new Int32Array(SIZE);
  for (const lot of lots) {
    // The nearest tile that serves, but one with a source before one without.
    const first = door[lot]!;
    if (net[first]! >= 0 && net[first]! < fed && serves(first)) {
      uses[lot] = net[first]!;
      far[lot] = steps[first]!;
      continue;
    }
    let best = Infinity;
    around(lot, reach, (i, away) => {
      if (net[i]! < 0 || !serves(i)) return;
      const rank = away + (net[i]! < fed ? 0 : SIZE);
      if (rank >= best) return;
      best = rank;
      uses[lot] = net[i]!;
      far[lot] = steps[i]!;
    });
  }
  const order = lots.filter((i) => uses[i]! >= 0 && uses[i]! < fed);
  order.sort((a, b) => far[a]! - far[b]!);
  return { count, fed, net, sources: ofSource, near, uses, order };
}

/** Hands out what each source makes, nearest lots first. When it is used up, all lots farther away go without. */
export function shareOut(
  grid: Grid,
  makes: readonly number[],
  lots: Int32Array,
  use: (lot: number) => number,
): Shares {
  const nets = Array.from({ length: grid.count }, (): Supply => ({ makes: 0, uses: 0 }));
  grid.sources.forEach((net, n) => (nets[net]!.makes += makes[n]!));
  const dark = new Uint8Array(SIZE);
  for (let k = 0; k < lots.length; k++) {
    const i = lots[k]!;
    const need = use(i);
    if (!need) continue;
    const at = grid.uses[i]!;
    if (at >= 0) nets[at]!.uses += need;
    if (at < 0 || at >= grid.fed) dark[i] = 1;
  }
  // Only where there isn't enough for all does it matter who is nearest.
  const isShort = nets.map((net, at) => at < grid.fed && net.uses > net.makes);
  if (!isShort.includes(true)) return { nets, dark };
  const used = nets.map(() => 0);
  for (const i of grid.order) {
    const at = grid.uses[i]!;
    const need = isShort[at] ? use(i) : 0;
    if (need && (used[at]! += need) > nets[at]!.makes) dark[i] = 1;
  }
  return { nets, dark };
}

/** The supply of the network a lot uses. */
export const supplyOf = (grid: Grid, shares: Shares, lot: number): Supply =>
  shares.nets[grid.uses[lot]!] ?? { makes: 0, uses: 0 };

/**
 * The shortest way to join each network without a source to one that has one, over tiles that are `open`. It never turns
 * on a `straight` tile.
 * ponytail: each tile is reached one way only, so a crossing behind another one can be missed. Bridge lengths aren't checked.
 */
export function gapsOf(
  grid: Grid,
  open: (i: number) => boolean,
  straight: (i: number) => boolean = () => false,
): Map<number, Gap> {
  const { net, near, fed } = grid;
  const from = new Int32Array(SIZE).fill(-1);
  const queue: number[] = [];
  for (let i = 0; i < SIZE; i++)
    if (net[i]! >= 0 && net[i]! < fed) {
      from[i] = i;
      queue.push(i);
    }
  // A tile near a source needs nothing between them.
  for (let i = 0; i < SIZE; i++)
    if (from[i] === -1 && near[i]! >= 0 && open(i) && !straight(i)) {
      from[i] = i;
      queue.push(i);
    }
  const gaps = new Map<number, Gap>();
  for (const i of queue) {
    const here = net[i]!;
    if (here >= fed && !gaps.has(here)) {
      const missing: number[] = [];
      for (let back = i; ; back = from[back]!) {
        if (net[back] === -1) missing.push(back);
        if (from[back] === back) break;
      }
      if (missing.length) gaps.set(here, { at: missing.at(-1)!, missing: missing.length });
    }
    beside(i, (next) => {
      if (from[next] !== -1 || (net[next] === -1 && !open(next))) return;
      if (straight(i) && next - i !== i - from[i]!) return;
      from[next] = i;
      queue.push(next);
    });
  }
  return gaps;
}
