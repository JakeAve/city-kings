import {
  type Action,
  act,
  type At,
  type BuildingType,
  type City,
  DENSITIES,
  type Density,
  HEIGHT,
  MAP,
  newCity,
  ROAD_KINDS,
  type RoadKind,
  type RuleChanges,
  RULES,
  SIZE,
  tileAt,
  type TrackKind,
  Use,
  useMap,
  WIDTH,
  withChanges,
  xOf,
  yOf,
} from "../src/sim/index";

export type Lot = "homes" | "shops" | "offices" | "works" | "farm" | "park" | "airport" | "seaport";
/** What `put` finds a place for: a building, or square land for one runway or one pier. */
export type Thing = BuildingType | "runway" | "pier";
export const PLOTS = {
  runway: { do: "airport", size: 6 },
  pier: { do: "seaport", size: 4 },
} as const;
/** What is on a lot of a block, and its density. Null leaves it empty. */
export type LotKind = readonly [Lot, Density?] | null;
const USES = {
  homes: Use.Homes,
  shops: Use.Shops,
  offices: Use.Shops,
  works: Use.Works,
  farm: Use.Farm,
  park: Use.Park,
  airport: Use.Airport,
  seaport: Use.Seaport,
} as const;
const LOTS = Object.keys(USES) as Lot[];
/** Streets are this far apart in a grid. */
export const BLOCK = 7;

const isIn = (x: number, y: number) => x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT;
/** From one number to another by equal steps. */
export const spread = (from: number, to: number, gap: number) =>
  Array.from({ length: Math.floor((to - from) / gap) + 1 }, (_, n) => from + n * gap);

/**
 * Draws a city plan. Later things never cover earlier ones, except that a better road covers a worse one or lots, and a
 * building covers lots. `actions` then says how a player would build it.
 */
export class Pen {
  readonly use = new Uint8Array(SIZE);
  readonly kind = new Uint8Array(SIZE);
  /** 1 on Office land. */
  readonly office = new Uint8Array(SIZE);
  /** Every second row of blocks with Shops gets offices instead. */
  offices = false;
  readonly wet = new Uint8Array(SIZE);
  /** Water that was there before anybody dug or filled. */
  readonly nature = new Uint8Array(SIZE);
  private readonly ground: Action[] = [];
  /** Land that rail takes. */
  private readonly rails = new Set<number>();
  private readonly line = new Uint8Array(SIZE);
  private readonly bridges: Action[] = [];
  private readonly built: Action[] = [];
  private readonly transit: Action[] = [];
  private readonly stations = new Set<number>();

  /** Water between two corners. Draw it first. */
  water(x0: number, y0: number, x1: number, y1: number) {
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++)
        if (isIn(x, y)) this.wet[tileAt(x, y)] = this.nature[tileAt(x, y)] = 1;
  }
  /** Land dug into water, or water filled with land. Draw it after the water, and before anything else. */
  reshape(what: "dredge" | "fill", x0: number, y0: number, x1: number, y1: number) {
    this.ground.push({ do: what, from: [x0, y0], to: [x1, y1] });
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) this.wet[tileAt(x, y)] = what === "dredge" ? 1 : 0;
  }

  /** A straight road. It leaves out water, unless it is a bridge. */
  road(x0: number, y0: number, x1: number, y1: number, kind: RoadKind = "road", bridge = false) {
    const rank = ROAD_KINDS.indexOf(kind) + 1;
    if (bridge) this.bridges.push({ do: "road", kind, from: [x0, y0], to: [x1, y1] });
    for (const i of along(x0, y0, x1, y1)) {
      if (this.wet[i] && !bridge) continue;
      if (this.use[i] === Use.Building) throw new Error(`A road runs into a building at ${say(i)}`);
      if (this.use[i] === Use.Road && this.kind[i]! >= rank) continue;
      this.use[i] = Use.Road;
      this.kind[i] = rank;
    }
  }

  /** Marks the land between two corners that is still empty. */
  zone(x0: number, y0: number, x1: number, y1: number, lot: Lot, density?: Density) {
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i = tileAt(x, y);
        if (!isIn(x, y) || this.wet[i] || this.use[i] || this.rails.has(i)) continue;
        this.use[i] = USES[lot];
        this.office[i] = lot === "offices" ? 1 : 0;
        this.kind[i] = density ? DENSITIES.indexOf(density) + 1 : 0;
      }
  }

  /** Streets every 7 tiles, with blocks of 6 by 6 lots between them. */
  grid(
    x0: number,
    y0: number,
    cols: number,
    rows: number,
    lot: (col: number, row: number, x: number, y: number) => LotKind,
    street: (n: number, down: boolean) => RoadKind = () => "road",
  ) {
    const [x1, y1] = [x0 + cols * BLOCK, y0 + rows * BLOCK];
    for (let c = 0; c <= cols; c++)
      this.road(x0 + c * BLOCK, y0, x0 + c * BLOCK, y1, street(c, true));
    for (let r = 0; r <= rows; r++)
      this.road(x0, y0 + r * BLOCK, x1, y0 + r * BLOCK, street(r, false));
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const [c, r] = [Math.floor((x - x0) / BLOCK), Math.floor((y - y0) / BLOCK)];
        const [a, b] = [x - x0 - c * BLOCK - 1, y - y0 - r * BLOCK - 1];
        const what = a >= 0 && b >= 0 ? lot(c, r, a, b) : null;
        const isOffice = this.offices && what?.[0] === "shops" && r % 2;
        if (what) this.zone(x, y, x, y, isOffice ? "offices" : what[0], what[1]);
      }
  }

  /** A building at the free spot nearest to x, y. */
  put(type: Thing, x: number, y: number) {
    const plot = type === "runway" || type === "pier" ? PLOTS[type] : null;
    const size = plot?.size ?? RULES.buildings[type as BuildingType].size;
    let best: At | null = null;
    // Farther than this and the plan is wrong.
    let nearest = 20 ** 2 + 1;
    for (let top = 0; top + size <= HEIGHT; top++)
      for (let left = 0; left + size <= WIDTH; left++) {
        const far = (left - x) ** 2 + (top - y) ** 2;
        if (far < nearest && this.fits(type, size, left, top)) {
          nearest = far;
          best = [left, top];
        }
      }
    if (!best) throw new Error(`There is no room for ${type} near ${x}, ${y}`);
    for (let n = 0; n < size * size; n++) {
      const i = tileAt(best[0] + (n % size), best[1] + Math.floor(n / size));
      this.use[i] = Use.Building;
      this.kind[i] = 0;
    }
    const [left, top] = best;
    const end: At = [left + size - 1, top + size - 1];
    if (plot) this.built.push({ do: plot.do, from: best, to: end });
    else this.built.push({ do: "build", type: type as BuildingType, at: best });
  }
  private fits(type: Thing, size: number, left: number, top: number) {
    const isDam = type === "hydro";
    for (let y = top; y < top + size; y++)
      for (let x = left; x < left + size; x++) {
        const i = tileAt(x, y);
        if (
          this.rails.has(i) ||
          this.line[i] ||
          this.use[i] === Use.Road ||
          this.use[i] === Use.Building ||
          !!this.wet[i] !== isDam
        )
          return false;
      }
    if (type !== "pump" && type !== "pier") return true;
    const { reach } = RULES.shore;
    for (let y = top - reach; y < top + size + reach; y++)
      for (let x = left - reach; x < left + size + reach; x++)
        if (isIn(x, y) && this.wet[tileAt(x, y)]) return true;
    return false;
  }

  /** Tracks, with stations at these places along the line. Rail takes the land of lots and parks. */
  track(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    kind: TrackKind,
    stations: readonly number[] = [],
  ) {
    this.transit.push({ do: "track", kind, from: [x0, y0], to: [x1, y1] });
    for (const i of kind === "rail" ? along(x0, y0, x1, y1) : []) {
      if (this.use[i] === Use.Road) continue;
      this.rails.add(i);
      this.use[i] = this.kind[i] = 0;
    }
    for (const n of stations) this.stations.add(x0 === x1 ? tileAt(x0, n) : tileAt(n, y0));
  }
  /** For plants more than 3 tiles from a paved road. Draw it before them, and they stand beside it. */
  powerLine(x0: number, y0: number, x1: number, y1: number) {
    for (const i of along(x0, y0, x1, y1)) this.line[i] = 1;
    this.transit.push({ do: "powerLine", from: [x0, y0], to: [x1, y1] });
  }
  bus(x0: number, y0: number, x1: number, y1: number) {
    this.transit.push({ do: "bus", from: [x0, y0], to: [x1, y1] });
  }
  /** From dock to dock, both in the water. */
  ferry(x0: number, y0: number, x1: number, y1: number) {
    this.transit.push({ do: "ferry", from: [x0, y0], to: [x1, y1] });
  }

  /** How a player would build this plan on land with the same water. */
  actions(): Action[] {
    const land: Action[] = [];
    for (let i = 0; i < SIZE;) {
      const [use, kind, wet, from] = [this.use[i]!, this.kind[i]!, this.wet[i]!, i];
      const office = this.office[i]!;
      while (
        ++i % WIDTH &&
        this.use[i] === use &&
        this.kind[i] === kind &&
        this.wet[i] === wet &&
        this.office[i] === office
      );
      const line = { from: atOf(from), to: atOf(i - 1) };
      if (use === Use.Road && !wet) land.push({ do: "road", kind: ROAD_KINDS[kind - 1]!, ...line });
      const lot = office && use === Use.Shops ? "offices" : LOTS.find((each) => USES[each] === use);
      if (lot && lot !== "homes" && lot !== "shops" && lot !== "offices" && lot !== "works")
        land.push({ do: lot, ...line });
      else if (lot) land.push({ do: "zone", use: lot, density: DENSITIES[kind - 1]!, ...line });
    }
    const stations = [...this.stations].map((i): Action => ({ do: "station", at: atOf(i) }));
    return [...this.ground, ...land, ...this.bridges, ...this.built, ...this.transit, ...stations];
  }
}

const atOf = (i: number): At => [xOf(i), yOf(i)];
const say = (i: number) => atOf(i).join(", ");
function along(x0: number, y0: number, x1: number, y1: number): number[] {
  const [dx, dy] = [Math.sign(x1 - x0), Math.sign(y1 - y0)];
  const length = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  return Array.from({ length: length + 1 }, (_, n) => tileAt(x0 + n * dx, y0 + n * dy));
}

/** A new city, built from a plan with all the money it needs. Throws if the game doesn't allow a part of it. */
export function build(
  name: string,
  draw: (pen: Pen) => void,
  seed: number,
  rules?: RuleChanges,
  density?: Density,
): City {
  // The plans are drawn for this size.
  useMap(MAP);
  const pen = new Pen();
  draw(pen);
  const water = [...pen.nature.keys()].filter((i) => pen.nature[i]);
  const city = newCity({ name, seed, map: water, funds: 1e9, rules });
  const fare: Action = { do: "fare", dollars: withChanges(rules ?? {}).money.fare };
  for (const planned of [fare, ...pen.actions()]) {
    const action = density && planned.do === "zone" ? { ...planned, density } : planned;
    const { ok, why } = act(city, action);
    if (!ok) throw new Error(`${name}: ${JSON.stringify(action)}: ${why}`);
  }
  return city;
}
