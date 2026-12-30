import type { Action, Density } from "../src/sim/index";
import { type LotKind, type Pen, spread, type Thing } from "./pen";

/** A kind of city. To add one, write a function that draws it and put it in the list at the end. */
export interface Plan {
  id: string;
  name: string;
  draw: (pen: Pen) => void;
  /** What the player does later, when something has grown: after so many blocks of weeks, as `grow.ts` counts them. */
  later?: { block: number; action: Action };
  /** This city is a mistake on purpose, and should lose money. */
  fails?: true;
}

const PARK: LotKind = ["park"];
const homes = (density: Density): LotKind => ["homes", density];
const shops = (density: Density): LotKind => ["shops", density];
const works = (density: Density): LotKind => ["works", density];
/** Puts many buildings: a type, then its places. */
function put(p: Pen, places: Partial<Record<Thing, readonly (readonly [number, number])[]>>) {
  for (const [type, all] of Object.entries(places))
    for (const [x, y] of all) p.put(type as Thing, x, y);
}
const inRow = (xs: readonly number[], y: number) => xs.map((x) => [x, y] as const);
const inColumn = (x: number, ys: readonly number[]) => ys.map((y) => [x, y] as const);

/** Villages of a few houses between fields, around one small town. */
function farms(p: Pen) {
  const [xs, ys] = [
    [22, 38, 86, 102, 116],
    [8, 24, 40, 56, 72, 88],
  ];
  p.water(14, 0, 19, 99);
  for (const y of ys) p.road(22, y, 116, y, "dirt");
  for (const x of xs) p.road(x, 8, x, 88, "dirt");
  p.grid(
    52,
    40,
    4,
    3,
    (c, r, _, y) => {
      if (r === 1 && c > 0 && c < 3) return y < 3 ? shops("light") : homes("light");
      if (c === 3 && r === 2) return works("light");
      return c === 0 && r === 0 ? PARK : homes("light");
    },
    () => "unpainted",
  );
  p.road(52, 8, 52, 88, "unpainted");
  put(p, {
    fire1: [[74, 55]],
    wind: inColumn(84, [50, 54]),
    biogas: [[84, 58]],
  });
  p.powerLine(81, 51, 81, 57);
  for (const x of xs) for (const y of ys) p.zone(x + 1, y + 1, x + 2, y + 1, "homes", "light");
  for (const y of ys) p.zone(22, y - 3, 116, y + 3, "farm");
  for (const x of [22, 38, 52, 86, 102, 116]) p.zone(x - 3, 8, x + 3, 88, "farm");
  p.bus(52, 8, 52, 88);
}

/** Both banks of a river, joined by a bridge and two ferries. */
function river(p: Pen) {
  const mix = [1, 1, 2, 1, 3, 1, 2, 1, 1, 3];
  const block = (c: number, r: number) => {
    const kind = mix[(c * 7 + r * 11 + ((c * r) % 3)) % mix.length];
    if (kind === 1) return homes(r > 1 ? "medium" : "light");
    return kind === 2 ? shops("light") : works("light");
  };
  const street = (n: number, down: boolean) => (down && n === 3 ? "avenue" : "road");
  p.water(0, 47, 119, 53);
  p.grid(
    32,
    19,
    7,
    3,
    (c, r) => (c === 3 && r === 2 ? shops("medium") : c === 2 && r === 1 ? PARK : block(c, r)),
    street,
  );
  p.grid(
    32,
    55,
    7,
    3,
    (c, r) => {
      if (c > 4) return works("medium");
      if (c === 3 && r === 0) return shops("medium");
      return c === 1 && r === 1 ? PARK : block(c, r + 1);
    },
    street,
  );
  p.road(53, 40, 53, 55, "avenue", true);
  for (const x of [67, 39]) {
    p.road(x, 40, x, 46);
    p.ferry(x, 47, x, 53);
  }
  for (const y of [26, 40, 55, 69]) p.bus(32, y, 81, y);
  for (const x of [39, 53, 67]) {
    p.bus(x, 19, x, 40);
    p.bus(x, 55, x, 76);
  }
  put(p, { gas: [[84, 57]], wind: [[84, 62]], pump: [[50, 44]] });
  p.road(81, 55, 93, 55);
  p.put("stadium1", 90, 57);
  p.put("police1", 54, 34);
  p.put("fire1", 40, 34);
  p.put("police1", 54, 63);
  p.put("fire1", 47, 63);
}

/** Light houses, with Shops and Works far away over one avenue. `mixed` puts some of them between the houses. */
function houses(p: Pen, mixed: "nothing" | "shops" | "shops and works") {
  p.water(4, 80, 30, 92);
  p.grid(
    3,
    12,
    10,
    9,
    (c, r, _, y) => {
      if ((c + r * 2) % 9 === 4) return PARK;
      if (mixed === "shops and works" && c % 3 === 1 && r % 3 === 1) return works("medium");
      if (mixed !== "nothing" && c % 3 === 2 && r % 3 === 2) return shops("medium");
      const corner = r === 4 || ((r === 1 || r === 7) && c % 4 === 2);
      return corner && y > 3 ? shops("light") : homes("light");
    },
    (n, down) => (!down && n === 5 ? "avenue" : "unpainted"),
  );
  p.road(73, 47, 95, 47, "avenue");
  p.grid(94, 26, 3, 6, (_, r) => (r < 3 ? shops("heavy") : works("medium")));
  p.road(94, 26, 94, 68, "avenue");
  put(p, {
    solar: inRow([78, 83], 50),
    gas: [[88, 50]],
    stadium1: [[78, 42]],
    pump: [[30, 64]],
  });
  for (const [x, y] of [
    [18, 28],
    [53, 28],
    [18, 63],
    [53, 63],
  ] as const) {
    p.put("police1", x + 7, y - 7);
  }
  p.put("fire2", 38, 43);
  p.put("fire1", 103, 41);
  p.put("police2", 96, 41);
  p.bus(3, 47, 115, 47);
}
function suburb(p: Pen, mixed: "nothing" | "shops and works") {
  // Only the bus on the avenue: with one on every third street few people ride, and the town loses money.
  houses(p, mixed);
}
/** The suburb with corner shops, two more buses, and three roads to jobs beyond the map. */
function commuter(p: Pen) {
  houses(p, "shops");
  for (const x of [17, 59]) p.bus(x, 12, x, 75);
  p.road(0, 47, 3, 47, "avenue");
  p.road(0, 26, 3, 26);
  p.road(0, 61, 3, 61);
}

/** Heavy Works in the middle, coal, piers, and homes around them. */
function factory(p: Pen) {
  p.water(0, 86, 119, 99);
  p.grid(
    22,
    14,
    10,
    10,
    (c, r) => {
      if ((c >= 3 && c <= 6 && r >= 2 && r <= 8) || (r === 9 && c > 6)) return works("heavy");
      return (c === 2 || c === 7) && r % 3 === 1 ? shops("medium") : homes("medium");
    },
    (n, down) => (down && n === 5 ? "avenue" : "road"),
  );
  put(p, { coal: inRow([44, 51], 29), pump: inRow([23, 26, 30], 78) });
  p.put("fire2", 44, 57);
  p.put("police1", 37, 43);
  put(p, { pier: inRow([72, 79], 80), stadium3: [[23, 15]] });
  put(p, {
    police2: [
      [86, 43],
      [37, 64],
    ],
    fire2: [
      [86, 29],
      [30, 29],
    ],
  });
  put(p, { coal: inRow([51, 44], 36), waste: [[58, 29]], pump: inRow([36, 42, 48, 54], 80) });
  for (const y of [28, 49, 70]) p.bus(22, y, 92, y);
  for (const x of [36, 57, 78]) p.bus(x, 14, x, 84);
}

/** Three small towns on one railway, with fields between them. The jobs are in the middle one. */
function villages(p: Pen) {
  const outer = (c: number, r: number) => {
    if (c === 0 && r === 0) return PARK;
    if (c === 2 && r === 1) return shops("medium");
    return c === 3 && r === 3 ? works("light") : homes("medium");
  };
  const middle = (c: number, r: number) => {
    if ((c + r) % 2) return shops("heavy");
    return c === 2 && r === 2 ? homes("medium") : works("medium");
  };
  const xs = [4, 32, 60, 88, 116];
  p.water(34, 88, 90, 96);
  p.grid(4, 34, 4, 4, outer);
  p.grid(46, 34, 4, 4, middle);
  p.grid(88, 34, 4, 4, outer);
  p.road(4, 48, 116, 48, "unpainted");
  for (const y of [12, 26, 76]) p.road(4, y, 116, y, "dirt");
  for (const x of xs) {
    p.road(x, 12, x, 34, "dirt");
    p.road(x, 62, x, 76, "dirt");
  }
  p.track(6, 47, 114, 47, "rail", [11, 18, 25, 53, 60, 67, 95, 102, 109]);
  put(p, {
    biogas: inRow([38, 41], 50),
    solar: inColumn(78, [50, 42]),
    gas: [[38, 42]],
    pump: inRow([60, 63], 86),
  });
  p.powerLine(39, 47, 39, 47);
  p.road(60, 62, 60, 85);
  p.put("fire1", 19, 50);
  p.put("police1", 19, 53);
  p.put("stadium1", 74, 57);
  p.put("fire2", 61, 49);
  p.put("police2", 61, 57);
  p.put("fire1", 103, 50);
  p.put("police1", 103, 53);
  for (const y of [12, 26, 76]) p.zone(4, y - 3, 116, y + 3, "farm");
  for (const x of xs) {
    p.zone(x - 3, 12, x + 3, 32, "farm");
    p.zone(x - 3, 64, x + 3, 76, "farm");
  }
  for (const x of [18, 60, 102]) p.bus(x, 34, x, 62);
}

/** A bit of everything: a dense middle, homes around it, Works at one side. */
function everyday(p: Pen) {
  p.water(0, 0, 119, 9);
  p.grid(
    34,
    14,
    7,
    8,
    (c, r) => {
      if ((c + r * 3) % 13 === 5) return PARK;
      if (Math.max(Math.abs(c - 3), Math.abs(r - 3)) < 2)
        return (c + r) % 2 ? shops("heavy") : homes("heavy");
      if (r === 7 || (c === 6 && r > 4)) return works("medium");
      return (c + 2 * r) % 6 === 1 ? shops("medium") : homes("medium");
    },
    (n) => (n === 3 || n === 5 ? "avenue" : "road"),
  );
  p.road(83, 42, 100, 42);
  put(p, {
    gas: inRow([85, 89, 93], 44),
    solar: inRow([85, 90], 37),
    waste: [[97, 44]],
    pump: inRow([36, 40, 44], 11),
    stadium2: [[35, 15]],
    stadium1: [[42, 15]],
    runway: [[94, 33]],
    pier: [[70, 10]],
  });
  p.put("police2", 42, 29);
  p.put("fire2", 45, 29);
  p.put("police2", 63, 50);
  p.put("fire2", 66, 50);
  p.put("police1", 73, 22);
  for (const y of [21, 35, 49, 63]) p.bus(34, y, 83, y);
  for (const x of [41, 55, 69]) p.bus(x, 14, x, 70);
}

/** Two dense halves around an inlet, with piers and heavy Works along the sea. */
function harbor(p: Pen) {
  const half = (shift: number) => (c: number, r: number) => {
    if (r >= 8) return works("heavy");
    if (r === 7) return (c + shift) % 2 ? works("heavy") : shops("medium");
    if ((c * 3 + r) % 11 === 4) return PARK;
    if (r > 3) return (c + r) % 3 === 0 ? shops("heavy") : homes("heavy");
    return (c + r) % 5 === 0 ? shops("medium") : homes("medium");
  };
  const street = (n: number) => (n === 3 || n === 6 ? "avenue" : "road");
  p.water(0, 78, 119, 99);
  p.water(54, 0, 60, 78);
  p.grid(4, 14, 7, 9, half(0), street);
  p.grid(61, 14, 7, 9, half(1), street);
  for (const y of [35, 56]) p.road(53, y, 61, y, "avenue", true);
  p.road(53, 77, 61, 77, "road", true);
  put(p, { pier: inRow([5, 12, 19, 26, 69], 73) });
  p.road(110, 40, 118, 40);
  p.put("coal", 111, 42);
  put(p, {
    gas: [
      [115, 42],
      [111, 47],
    ],
    wind: [[115, 47]],
    waste: [[111, 36]],
    pump: inColumn(51, [16, 19, 23, 26, 30, 38, 41]),
    stadium3: inRow([5, 90], 15),
  });
  p.put("nuclear", 111, 52);
  p.road(110, 50, 117, 50);
  p.put("nuclear", 111, 58);
  put(p, { runway: inColumn(111, [24, 15]) });
  p.road(110, 30, 117, 30);
  for (const x of [19, 76])
    for (const y of [22, 50]) {
      p.put("police2", x, y);
      p.put("fire2", x + 3, y);
    }
  put(p, { police2: inRow([40, 97], 36) });
  for (const y of [21, 49, 70]) p.ferry(54, y, 60, y);
  for (const y of [35, 56]) p.bus(4, y, 110, y);
  for (const y of [21, 49]) {
    p.bus(4, y, 53, y);
    p.bus(61, y, 110, y);
  }
  for (const x of [11, 25, 39, 68, 82, 96]) p.bus(x, 14, x, 77);
}

/** One big city around the crossing of two metro lines. */
function metro(p: Pen) {
  p.water(0, 0, 6, 99);
  p.grid(
    8,
    1,
    15,
    13,
    (c, r, _, y) => {
      const far = Math.hypot(c - 7, r - 6);
      if ((c * 3 + r * 5) % 17 === 3) return PARK;
      if (far < 3) return (c + r) % 3 ? shops("heavy") : works("heavy");
      if (far < 5) return y > 4 && r % 2 ? shops("medium") : homes("heavy");
      if (c < 2 && r > 5) return works("heavy");
      return (c + r * 2) % 7 === 0 && y > 2 ? shops("medium") : homes("medium");
    },
    (n) => (n % 4 === 2 ? "avenue" : "road"),
  );
  p.track(36, 44, 85, 44, "subway", spread(15, 106, 7));
  p.track(8, 44, 35, 44, "rail");
  p.track(86, 44, 113, 44, "rail");
  p.track(58, 22, 58, 71, "subway", spread(8, 85, 7));
  p.track(58, 3, 58, 21, "rail");
  p.track(58, 72, 58, 90, "rail");
  p.put("nuclear", 9, 86);
  p.put("hydro", 1, 40);
  p.powerLine(7, 42, 7, 42);
  p.put("gas", 107, 86);
  put(p, { pump: inColumn(6, [3, 6, 10, 13, 17, 20, 24]) });
  put(p, {
    stadium3: [
      [100, 86],
      [16, 79],
    ],
    gas: [[100, 79]],
    runway: [
      [93, 86],
      [9, 79],
    ],
    pier: inColumn(9, [65, 58, 51, 72, 44, 34]),
  });
  p.put("runway", 107, 72);
  for (const [x, y] of [
    [30, 16],
    [79, 16],
    [30, 65],
    [79, 65],
    [51, 37],
  ] as const) {
    p.put("police3", x, y);
  }
  put(p, { fire3: inRow([30, 85], 47) });
  p.put("police2", 100, 37);
  for (const y of [22, 64]) p.bus(8, y, 113, y);
  for (const x of [29, 85]) p.bus(x, 1, x, 92);
}

/** Most jobs on the island, many homes across the water: bridges, ferries and the subway decide. */
function island(p: Pen) {
  p.water(22, 0, 33, 99);
  p.water(76, 0, 83, 99);
  p.grid(
    34,
    1,
    6,
    13,
    (c, r) => {
      if (c >= 2 && c <= 3 && r >= 4 && r <= 6) return PARK;
      if (r < 2) return homes("heavy");
      if (r > 10) return (c + r) % 2 ? shops("heavy") : works("heavy");
      if ((c + r * 2) % 4 === 0) return homes("heavy");
      return (c + r) % 3 === 0 ? works("heavy") : shops("heavy");
    },
    (n, down) => ((down ? n % 2 === 1 : n % 4 === 2) ? "avenue" : "road"),
  );
  p.zone(35, 93, 75, 97, "park");
  const outer = (c: number, r: number, _: number, y: number) => {
    if ((c * 2 + r * 3) % 11 === 2) return PARK;
    return r % 4 === 1 && y > 3 ? shops("medium") : homes("heavy");
  };
  const street = (n: number, down: boolean) => (!down && n % 4 === 2 ? "avenue" : "road");
  p.grid(0, 1, 3, 13, outer, street);
  p.grid(84, 1, 5, 13, outer, street);
  p.road(21, 43, 34, 43, "avenue", true);
  p.road(76, 43, 84, 43, "avenue", true);
  p.bus(0, 43, 119, 43);
  for (const y of [15, 71]) {
    p.ferry(22, y, 33, y);
    p.ferry(76, y, 83, y);
    p.bus(0, y, 21, y);
    p.bus(34, y, 75, y);
    p.bus(84, y, 119, y);
  }
  p.track(55, 5, 55, 89, "subway", [8, 36, 50, 78]);
  for (const y of [22, 64])
    p.track(4, y, 108, y, "subway", [7, 14, 41, 48, 55, 62, 69, 91, 98, 105]);
  for (const x of [41, 69, 14, 98]) p.bus(x, 1, x, 92);
  put(p, {
    nuclear: inRow([85, 92, 99], 86),
    waste: [[106, 86]],
    pump: inColumn(74, spread(3, 87, 6)),
    stadium3: inRow([106, 1, 99], 79),
    runway: [
      [106, 2],
      [106, 9],
      [99, 2],
      [1, 2],
      [8, 2],
    ],
    pier: [...inColumn(17, [66, 73, 80]), ...inColumn(85, [66, 73])],
  });
  for (const [x, y] of [
    [42, 16],
    [56, 44],
    [42, 72],
    [99, 23],
    [99, 58],
    [8, 30],
    [8, 58],
  ] as const) {
    p.put("police3", x, y);
  }
  put(p, { fire3: inRow([35, 85], 47) });
}

/** Four islands 11 to 16 tiles apart, with long bridges and ferries. */
function islands(p: Pen) {
  p.water(52, 0, 67, 99);
  p.water(0, 45, 119, 55);
  p.water(0, 0, 6, 99);
  p.water(113, 0, 119, 99);
  const quiet = (c: number, r: number, _: number, y: number) => {
    if ((c * 2 + r * 3) % 7 === 2) return PARK;
    if ((c + r) % 4 === 1 && y > 2) return shops("medium");
    return (c + r * 2) % 7 === 0 ? works("light") : homes("medium");
  };
  const town = (c: number, r: number) => {
    if (c === 2 && r === 2) return PARK;
    if ((c + r) % 3 === 0) return shops("heavy");
    return (c + r) % 3 === 1 ? works(r % 2 ? "light" : "medium") : homes("heavy");
  };
  const corners = [
    [8, 1],
    [69, 1],
    [8, 57],
    [69, 57],
  ] as const;
  for (const [x, y] of corners)
    p.grid(x, y, 6, 6, x === 69 && y === 1 ? town : quiet, (n) => (n === 3 ? "avenue" : "road"));
  p.road(50, 22, 69, 22, "avenue", true);
  p.road(90, 43, 90, 57, "avenue", true);
  p.road(29, 43, 29, 57, "avenue", true);
  for (const y of [15, 29, 64, 78]) p.ferry(52, y, 67, y);
  for (const x of [15, 43, 76, 104]) p.ferry(x, 45, x, 55);
  for (const [x, y] of corners) {
    for (const d of [14, 28]) p.bus(x, y + d, x + 42, y + d);
    for (const d of [7, 35]) p.bus(x + d, y, x + d, y + 42);
  }
  for (const [x, y] of [
    [23, 16],
    [84, 16],
    [23, 72],
    [84, 72],
  ] as const) {
    p.put("police2", x, y);
    p.put("fire2", x + 3, y);
  }
  put(p, {
    stadium3: [[9, 9]],
    runway: [[70, 93]],
    gas: [
      [9, 2],
      [12, 2],
      [106, 92],
    ],
    wind: [[106, 88]],
    waste: [[103, 92]],
    coal: [[97, 93]],
    pump: inRow([9, 12, 16, 19, 23, 26, 30], 41),
    pier: inColumn(107, [2, 9]),
  });
}

/** Homes north of a wide river, jobs south of it: everyone has to cross, by ferry, over a bridge, or not at all. */
function crossing(p: Pen, how: "none" | "ferry" | "bridge" | "both") {
  const street = (n: number, down: boolean) => (down && n === 3 ? "avenue" : "road");
  p.water(0, 40, 119, 53);
  p.grid(
    32,
    12,
    7,
    3,
    (c, r) => {
      if (c === 3 && r === 1) return PARK;
      return (c === 1 || c === 5) && r === 1 ? shops("light") : homes("medium");
    },
    street,
  );
  p.grid(
    32,
    55,
    7,
    3,
    (c, r) => {
      if (c === 3 && r === 1) return PARK;
      return c > 1 && c < 5 ? shops("medium") : works(r ? "medium" : "light");
    },
    street,
  );
  for (const x of [39, 67]) {
    p.road(x, 33, x, 39);
    if (how === "ferry" || how === "both") p.ferry(x, 40, x, 53);
  }
  p.road(53, 33, 53, 39, "avenue");
  if (how === "ferry") p.ferry(53, 40, 53, 53);
  if (how === "bridge" || how === "both") p.road(53, 39, 53, 54, "avenue", true);
  for (const y of [19, 33, 55, 69]) p.bus(32, y, 81, y);
  for (const x of [39, 53, 67]) {
    p.bus(x, 12, x, 39);
    p.bus(x, 55, x, 76);
  }
  // Each bank has its own power and water, because only a bridge carries them.
  put(p, {
    gas: inColumn(84, [14, 57]),
    pump: [...inRow([41, 50], 37), [48, 56]],
    stadium1: [[84, 65]],
    police2: [[47, 20]],
    police1: [[47, 63]],
    fire1: [...inRow([46, 67], 20), [61, 63]],
  });
}

/** Homes and jobs on two banks, 20 tiles apart: only a highway reaches across. Streets end at it, or pass under it. */
function highways(p: Pen) {
  const [WAY, BANKS] = [47, [3, 70]] as const;
  p.water(48, 0, 67, 99);
  for (const x of BANKS) {
    const isWest = x === BANKS[0];
    const block = (c: number, r: number): LotKind => {
      if ((c * 3 + r) % 11 === 4) return PARK;
      if ((c + r) % 4 === 0) return shops("medium");
      return isWest !== ((c + 2 * r) % 4 === 0) ? homes("medium") : works("medium");
    };
    const street = (n: number, down: boolean) => (down && n % 2 ? "avenue" : "road");
    for (const y of [1, 51]) p.grid(x, y, 6, 6, block, street);
    // Ways down to the highway and up to it, and two streets that go straight on under it.
    for (const c of [1, 5]) p.road(x + c * 7, 43, x + c * 7, WAY - 1, "avenue");
    for (const c of [0, 3]) p.road(x + c * 7, WAY + 1, x + c * 7, 51, "avenue");
    for (const c of [2, 4]) p.road(x + c * 7, 43, x + c * 7, 51);
    for (const y of [22, 72]) p.bus(x, y, x + 42, y);
    for (const y of [16, 65]) {
      p.put("police2", x + 15, y);
      p.put("fire2", x + 18, y);
    }
  }
  p.road(1, WAY, 112, WAY, "highway", true);
  put(p, {
    coal: [[114, 60]],
    gas: inColumn(114, [66, 70, 74]),
    wind: inColumn(114, [80, 84]),
    pump: [...inColumn(45, [3, 10, 17, 24, 31, 38]), ...inColumn(68, [55, 62])],
    stadium2: [[4, 9]],
  });
}

/** Rich and green: light homes, many parks, a lake, small Shops, no dirty Works. */
function garden(p: Pen) {
  p.water(44, 40, 58, 48);
  p.grid(
    23,
    12,
    10,
    9,
    (c, r) => {
      if ((c + r) % 3 === 0) return PARK;
      if ((c * 2 + r) % 7 === 1) return shops("light");
      return (c + r * 3) % 11 === 5 ? works("light") : homes("light");
    },
    () => "unpainted",
  );
  p.road(93, 26, 100, 26, "unpainted");
  put(p, {
    solar: inColumn(94, [20, 26, 32]),
    pump: [[46, 37]],
    police2: [
      [38, 28],
      [74, 50],
    ],
    fire2: [[58, 36]],
  });
  for (const y of [26, 54]) p.bus(23, y, 93, y);
}

/** Dense, on narrow streets: a metro line each way, buses, and nobody far from a stop. */
function compact(p: Pen) {
  p.water(0, 0, 119, 9);
  p.grid(
    32,
    15,
    8,
    8,
    (c, r) => {
      if ((c * 3 + r) % 8 === 3) return PARK;
      if ((c + r) % 3 === 0) return shops("heavy");
      return (c + r * 2) % 7 === 2 ? works("medium") : homes("heavy");
    },
    () => "road",
  );
  p.track(34, 44, 86, 44, "subway", spread(39, 81, 7));
  p.track(60, 17, 60, 69, "subway", [22, 29, 36, 44, 50, 57, 64]);
  for (const y of [22, 36, 57]) p.bus(32, y, 88, y);
  for (const x of [39, 53, 74]) p.bus(x, 15, x, 71);
  p.road(88, 43, 104, 43, "road");
  p.put("nuclear", 91, 45);
  put(p, { pump: inRow([34, 38, 42, 46], 11) });
  p.put("police3", 42, 30);
  p.put("police3", 70, 58);
  p.put("fire3", 60, 45);
  p.put("stadium2", 91, 38);
}

/**
 * All jobs in a crowded center, and homes around it on narrow streets. Two lines carry people in: rail between the homes,
 * where land is cheap, and subway under the center.
 */
function downtown(p: Pen, middle?: "shops" | "offices") {
  p.water(0, 0, 119, 5);
  p.grid(
    24,
    8,
    11,
    11,
    (c, r) => {
      const far = Math.max(Math.abs(c - 5), Math.abs(r - 5));
      if (far < 3)
        return (c + r) % 2 ? shops("heavy") : middle ? [middle, "heavy"] : works("heavy");
      if (middle && r === 10) return works("heavy");
      if ((c * 3 + r * 5) % 13 === 2) return PARK;
      return far === 4 && (c + r) % 4 === 0 ? shops("medium") : homes("medium");
    },
    () => "road",
  );
  const stops = [4, 11, 18, 25, 32, 38, 45, 52, 59, 66, 73];
  const [xs, ys] = [stops.map((n) => 24 + n), stops.map((n) => 8 + n)];
  p.track(49, 46, 76, 46, "subway", xs);
  p.track(62, 33, 62, 60, "subway", ys);
  p.track(26, 46, 48, 46, "rail");
  p.track(77, 46, 99, 46, "rail");
  p.track(62, 10, 62, 32, "rail");
  p.track(62, 61, 62, 83, "rail");
  put(p, {
    coal: inColumn(104, [20, 26, 32]),
    gas: inColumn(110, [20, 26, 32]),
    pump: inRow([30, 40, 50, 66, 76, 86], 6),
    police2: [
      [40, 24],
      [80, 24],
      [40, 66],
      [80, 66],
      [54, 40],
    ],
    fire3: [[66, 50]],
  });
}

/** Beach, parks, many Shops, few Works, an airport and a stadium. */
function resort(p: Pen) {
  const block = (c: number, r: number): LotKind => {
    if (r === 3) return c % 3 === 1 ? PARK : shops("medium");
    if ((c + r) % 5 === 2) return PARK;
    return (c + r) % 3 === 0 ? shops("medium") : homes("medium");
  };
  p.water(0, 70, 119, 99);
  p.grid(20, 41, 11, 4, block, (n, down) => (!down && n === 3 ? "avenue" : "road"));
  p.road(97, 69, 106, 69);
  put(p, {
    runway: [[98, 42]],
    stadium1: [[98, 58]],
    gas: [[98, 50]],
    wind: [[102, 50]],
    pump: inRow([98, 101, 104], 67),
    police2: inRow([41, 76], 49),
    fire2: inRow([44, 79], 49),
  });
  p.powerLine(98, 53, 99, 53);
  for (const y of [48, 62]) p.bus(20, y, 97, y);
}

/** A town on the coast that dug a lake for its middle and its pumps, and filled an island for more homes. */
function made(p: Pen) {
  p.water(0, 70, 119, 99);
  p.reshape("dredge", 45, 34, 57, 40);
  p.reshape("fill", 38, 76, 59, 90);
  const block = (c: number, r: number): LotKind => {
    if ((c + r * 2) % 7 === 3) return PARK;
    if ((c + r) % 4 === 0) return shops("medium");
    return c > 5 ? works("light") : homes("medium");
  };
  p.grid(23, 19, 8, 6, block);
  p.grid(38, 76, 3, 2, (c, r) => (c + r === 1 ? shops("medium") : homes("medium")));
  p.road(45, 61, 45, 69);
  p.road(45, 69, 45, 76, "road", true);
  put(p, {
    gas: [[82, 40]],
    wind: inColumn(82, [30, 33]),
    pump: [
      [42, 36],
      [58, 36],
      [48, 67],
    ],
    police2: [[38, 45]],
    fire2: [[41, 45]],
  });
  for (const y of [26, 47]) p.bus(23, y, 79, y);
}

/** The everyday city with farms around it: two large ones with room, and a strip between its Works and the fields. */
function edge(p: Pen) {
  everyday(p);
  p.road(4, 42, 33, 42, "dirt");
  p.zone(4, 14, 31, 41, "farm");
  p.zone(4, 43, 31, 70, "farm");
  p.zone(34, 71, 83, 73, "farm");
  p.road(55, 74, 55, 92, "dirt");
  p.zone(34, 76, 83, 92, "farm");
}

/** The same city, with offices in half of its blocks of Shops. */
const office = (id: string, draw: Plan["draw"]): Plan => ({
  id: `${id}-office`,
  name: "... offices",
  draw(p) {
    p.offices = true;
    draw(p);
  },
});

/** Small ones first. */
export const CITIES: readonly Plan[] = [
  { id: "farms", name: "Farm valley", draw: farms },
  { id: "crossing", name: "Ferry town", draw: (p) => crossing(p, "both"), fails: true },
  { id: "crossing-none", name: "... no crossing", draw: (p) => crossing(p, "none"), fails: true },
  { id: "crossing-ferry", name: "... ferries", draw: (p) => crossing(p, "ferry"), fails: true },
  { id: "crossing-bridge", name: "... bridge", draw: (p) => crossing(p, "bridge"), fails: true },
  { id: "suburb", name: "Suburb of only houses", draw: (p) => suburb(p, "nothing") },
  office("suburb", (p) => suburb(p, "nothing")),
  { id: "garden", name: "Garden town", draw: garden },
  { id: "villages", name: "Villages on a railway", draw: villages },
  { id: "river", name: "River town", draw: river },
  {
    id: "oldtown",
    name: "River town that keeps its old middle",
    draw: river,
    later: { block: 3, action: { do: "heritage", on: true, from: [39, 19], to: [67, 40] } },
  },
  { id: "made", name: "Town on made ground", draw: made },
  { id: "resort", name: "Seaside resort", draw: resort },
  { id: "mixed", name: "Suburb with jobs mixed in", draw: (p) => suburb(p, "shops and works") },
  { id: "commuter", name: "Commuter town", draw: commuter },
  { id: "everyday", name: "Everyday city", draw: everyday },
  office("everyday", everyday),
  { id: "edge", name: "Everyday city with farms", draw: edge },
  { id: "compact", name: "Compact metro city", draw: compact },
  office("compact", compact),
  { id: "downtown", name: "Crowded downtown", draw: (p) => downtown(p) },
  { id: "downtown-shops", name: "... Works at the edge", draw: (p) => downtown(p, "shops") },
  { id: "downtown-office", name: "... and offices", draw: (p) => downtown(p, "offices") },
  { id: "factory", name: "Factory town", draw: factory },
  office("factory", factory),
  { id: "islands", name: "Four islands", draw: islands },
  { id: "highways", name: "City on highways", draw: highways },
  { id: "harbor", name: "Harbor city", draw: harbor },
  { id: "metro", name: "Metro city", draw: metro },
  office("metro", metro),
  { id: "island", name: "Island metropolis", draw: island },
  office("island", island),
];
