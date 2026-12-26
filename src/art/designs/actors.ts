import type { ActorKind } from "../../sim/city";
import { IRON, type Kit, STONE, TIMBER, TIN } from "../lot";
import type { Place, Point, Solid } from "../model";
import { plane } from "./airport";

type Mover = {
  /** How many pictures it has. They come round again, unless it happens only `once`. */
  frames: number;
  once?: boolean;
  draw: (k: Kit, frame: number) => void;
};

const TURN = Math.PI * 2;
const HEADLIGHT = "#fff0c0";

/** An outline across x: `half` wide around `y`, with its corners cut. */
const slice = (x: number, y: number, half: number, z0: number, z1: number, cut = 0.35): Place[] => {
  const c = Math.min(half, (z1 - z0) / 2) * cut * 2;
  return [
    [x, y - half + c, z0],
    [x, y + half - c, z0],
    [x, y + half, z0 + c],
    [x, y + half, z1 - c],
    [x, y + half - c, z1],
    [x, y - half + c, z1],
    [x, y - half, z1 - c],
    [x, y - half, z0 + c],
  ];
};
/** A bar between two places, square and `w` thick at one end and `w1` at the other. */
const bar = ({ loft }: Kit, from: Place, to: Place, w: number, w1: number, color: string) => {
  const along = Math.abs(to[0] - from[0]) >= Math.abs(to[1] - from[1]);
  const steep = Math.abs(to[2] - from[2]) > Math.hypot(to[0] - from[0], to[1] - from[1]);
  const end = ([x, y, z]: Place, h: number): Place[] =>
    (
      [
        [-h, -h],
        [h, -h],
        [h, h],
        [-h, h],
      ] as const
    ).map(([u, v]) => (steep ? [x + u, y + v, z] : along ? [x, y + u, z + v] : [x + u, y, z + v]));
  loft(end(from, w / 2), end(to, w1 / 2), color);
};
const ringAt = (x: number, y: number, z: number, r: number, n = 10): Place[] =>
  Array.from({ length: n }, (_, i) => [
    x + Math.cos((i * TURN) / n) * r,
    y + Math.sin((i * TURN) / n) * r,
    z,
  ]);
/** A ball made of three rings, with room for a hot core to show through. */
const ball = (
  { add }: Kit,
  x: number,
  y: number,
  z: number,
  r: number,
  color: string,
  extra?: Partial<Solid>,
) => {
  for (const [a, b, r0, r1] of [
    [-0.9, -0.35, 0.45, 0.95],
    [-0.35, 0.35, 0.95, 0.95],
    [0.35, 0.9, 0.95, 0.45],
  ] as const)
    if (z + b * r > 0.01)
      add(x - r, y - r, r * 2, r * 2, Math.max(0, z + a * r), z + b * r, color, {
        round: true,
        r0: r * r0,
        r1: r * r1,
        ...extra,
      });
};

/** An engine at each end, so it looks right either way round. */
const train: Mover = {
  frames: 1,
  draw: (k) => {
    const { add, loft, pool } = k;
    const [red, cream] = ["#8c3b32", "#e0d6bd"];
    for (const side of [-1, 1]) {
      const at = (a: number, b: number) => (side > 0 ? a : -b);
      add(at(0.24, 0.66), -0.09, 0.42, 0.18, 0, 0.05, IRON);
      add(at(0.24, 0.52), -0.1, 0.28, 0.2, 0.05, 0.19, red);
      add(at(0.24, 0.52), -0.105, 0.28, 0.21, 0.19, 0.23, cream);
      add(at(0.24, 0.5), -0.085, 0.26, 0.17, 0.23, 0.26, TIN);
      loft(
        slice(side * 0.52, 0, 0.1, 0.05, 0.23, 0),
        slice(side * 0.66, 0, 0.09, 0.05, 0.13, 0),
        red,
      );
      add(at(0.66, 0.68), -0.04, 0.02, 0.08, 0.06, 0.12, cream, {
        ring: true,
        glow: HEADLIGHT,
        lantern: HEADLIGHT,
      });
      pool(side * 0.95, 0, 0.45, HEADLIGHT, 0.7);
    }
    add(-0.21, -0.09, 0.42, 0.18, 0, 0.05, IRON);
    add(-0.21, -0.1, 0.42, 0.2, 0.05, 0.24, "#a8794a");
    add(-0.2, -0.085, 0.4, 0.17, 0.24, 0.26, TIN);
  },
};

/** A white river steamer with a red wheel at its stern. */
const ship: Mover = {
  frames: 8,
  draw: (k, frame) => {
    const { add, loft, pool } = k;
    const hull = (z: number, w: number): Place[] => [
      [-0.8, -w, z],
      [0.6, -w, z],
      [1.05, 0, z],
      [0.6, w, z],
      [-0.8, w, z],
    ];
    loft(hull(0, 0.24), hull(0.14, 0.29), "#7a463c");
    const white = "#ebe6da";
    const lights = { floors: 1, busy: 2.4 };
    add(-0.74, -0.24, 1.3, 0.48, 0.14, 0.29, white, lights);
    add(-0.79, -0.28, 1.42, 0.56, 0.29, 0.32, STONE);
    add(-0.66, -0.19, 1.0, 0.38, 0.32, 0.46, white, lights);
    add(-0.7, -0.22, 1.1, 0.44, 0.46, 0.49, STONE);
    add(-0.05, -0.1, 0.22, 0.2, 0.49, 0.62, white, { ...lights, busy: 3 });
    add(-0.07, -0.12, 0.26, 0.24, 0.62, 0.65, "#8c3b32");
    for (const y of [-0.17, 0.11]) {
      add(0.27, y, 0.06, 0.06, 0.49, 0.86, IRON, { round: true });
      add(0.25, y - 0.02, 0.1, 0.1, 0.86, 0.91, IRON, { round: true, r0: 0.03, r1: 0.05 });
    }
    // Four paddles, an eighth of a turn from the next one's place after all the frames.
    const [cx, cz, r] = [-0.98, 0.17, 0.17];
    for (let i = 0; i < 4; i++) {
      const a = ((i + frame / 8) * TURN) / 8;
      const [ux, uz] = [Math.cos(a), Math.sin(a)];
      const end = (y: number): Place[] =>
        (
          [
            [-r, -0.015],
            [r, -0.015],
            [r, 0.015],
            [-r, 0.015],
          ] as const
        ).map(([u, v]) => [cx + ux * u - uz * v, y, cz + uz * u + ux * v]);
      loft(end(-0.22), end(0.22), "#a8362c");
    }
    for (const y of [-0.26, 0.23]) add(-1.0, y, 0.2, 0.03, 0.15, 0.19, TIMBER);
    pool(1.1, 0, 0.6, HEADLIGHT, 0.5);
    pool(-0.1, 0, 0.9, "#ffb35c", 0.35);
  },
};

const airliner: Mover = {
  frames: 2,
  draw: (k, frame) => {
    plane(k.add, 0, 0, { dir: "x", size: 1.1 });
    if (frame) return;
    for (const [y, color] of [
      [-0.73, "#ff4a3d"],
      [0.69, "#4dff7c"],
    ] as const)
      k.add(-0.1, y, 0.06, 0.04, 0.14, 0.18, TIN, { ring: true, glow: color, lantern: color });
  },
};

const helicopter: Mover = {
  frames: 4,
  draw: (k, frame) => {
    const { add, loft } = k;
    const [body, glass] = ["#c0572f", "#33414d"];
    for (const y of [-0.12, 0.1]) add(-0.16, y, 0.36, 0.02, 0, 0.02, IRON);
    for (const x of [-0.08, 0.1])
      for (const y of [-0.12, 0.1]) add(x, y, 0.02, 0.02, 0.02, 0.07, IRON);
    loft(slice(-0.2, 0, 0.07, 0.12, 0.26), slice(-0.08, 0, 0.12, 0.07, 0.29), body);
    loft(slice(-0.08, 0, 0.12, 0.07, 0.29), slice(0.12, 0, 0.12, 0.07, 0.29), body);
    loft(slice(0.12, 0, 0.12, 0.07, 0.29), slice(0.26, 0, 0.06, 0.09, 0.19), glass);
    loft(slice(-0.56, 0, 0.02, 0.2, 0.25), slice(-0.2, 0, 0.045, 0.16, 0.26), body);
    add(-0.62, -0.012, 0.08, 0.024, 0.16, 0.38, body);
    add(-0.02, -0.02, 0.04, 0.04, 0.29, 0.34, IRON);
    for (const arm of [0, 1]) {
      const a = (arm * TURN) / 4 + (frame * TURN) / 16;
      const [ux, uy] = [Math.cos(a), Math.sin(a)];
      const blade = (z: number): Place[] =>
        (
          [
            [-0.42, -0.02],
            [0.42, -0.02],
            [0.42, 0.02],
            [-0.42, 0.02],
          ] as const
        ).map(([u, v]) => [ux * u - uy * v, uy * u + ux * v, z]);
      loft(blade(0.34 + arm * 0.01), blade(0.35 + arm * 0.01), "#2f3033");
    }
    if (frame % 2)
      add(-0.6, -0.02, 0.04, 0.04, 0.38, 0.41, IRON, {
        glow: "#ff4a3d",
        ring: true,
        lantern: "#ff4a3d",
      });
  },
};

const tornado: Mover = {
  frames: 24,
  draw: (k, frame) => {
    const turn = (frame / 24) * TURN;
    const n = 9;
    const place = (i: number): [Place, number] => {
      const up = i / n;
      const sway = 0.05 + up * 0.3;
      return [
        [Math.cos(turn + i * 0.75) * sway, Math.sin(turn + i * 0.75) * sway, up * 3.4],
        0.1 + up ** 1.6 * 0.95 + (i % 2) * 0.04,
      ];
    };
    k.add(-0.45, -0.45, 0.9, 0.9, 0, 0.12, "#a08a6a", { round: true, r0: 0.45, r1: 0.25 });
    for (let i = 0; i < n; i++) {
      const [[x0, y0, z0], r0] = place(i);
      const [[x1, y1, z1], r1] = place(i + 1);
      const color = ["#8b8272", "#7b766d", "#6c6a68"][i % 3]!;
      k.loft(ringAt(x0, y0, Math.max(z0, 0.12), r0), ringAt(x1, y1, z1, r1), color);
    }
    const [[x, y, z], r] = place(n);
    [0.72, 0.45, 0.2].forEach((part, i) => {
      const at = ringAt(x, y, z + i * 0.01, r * part);
      const over = ringAt(x, y, z + i * 0.01 + 0.01, r * part);
      k.loft(at, over, ["#595857", "#474748", "#343538"][i]!);
    });
    // Bits of somebody's shed.
    for (let i = 0; i < 9; i++) {
      const a = turn * (1 + (i % 2)) + i * 2.4;
      const z = 0.25 + ((i * 0.37 + frame / 24) % 1) * 2.4;
      const r = 0.42 + z * 0.33;
      const size = 0.05 + (i % 3) * 0.025;
      k.add(
        Math.cos(a) * r,
        Math.sin(a) * r,
        size,
        size,
        z,
        z + size,
        ["#8d7350", "#93584a", "#5b7a34"][i % 3]!,
      );
    }
  },
};

/** A ball of fire that turns to smoke and thins out. */
const explosion: Mover = {
  frames: 40,
  once: true,
  draw: (k, age) => {
    const t = (age + 1) / 40;
    const burst = Math.min(1, t / 0.25);
    const cool = Math.max(0, (t - 0.3) / 0.7);
    const heat = 1 - Math.min(1, t / 0.55);
    for (let i = 0; i < 7; i++) {
      const a = (i * TURN) / 6;
      const out = i === 6 ? 0 : 0.42 * burst + cool * 0.25;
      const z = (i === 6 ? 0.55 : 0.28 + (i % 2) * 0.2) * burst + cool * (0.8 + (i % 3) * 0.3);
      const r = (i === 6 ? 0.5 : 0.34) * burst * (1 - cool * 0.75);
      const hot = heat > (i % 3) * 0.18;
      const fire = i === 6 ? "#ffd75e" : i % 2 ? "#ff9a2e" : "#f0622a";
      const glow = { ring: true, lantern: fire, ...(heat > 0.2 && { glow: "#ff9a3c" }) };
      ball(
        k,
        Math.cos(a) * out,
        Math.sin(a) * out,
        z,
        r,
        hot ? fire : ["#5a5551", "#6e6862", "#4a4643"][i % 3]!,
        hot ? glow : {},
      );
    }
    for (let i = 0; i < 8; i++) {
      const a = i * 0.8 + 0.3;
      const [r, z] = [
        0.3 + t * 1.5,
        0.1 + Math.sin(Math.min(1, t * 1.3) * Math.PI) * (0.6 + (i % 3) * 0.35),
      ];
      k.add(Math.cos(a) * r, Math.sin(a) * r, 0.06, 0.06, z, z + 0.06, IRON);
    }
    if (heat) k.pool(0, 0, 1 + burst, "#ff8a3c", heat);
  },
};

/** The thing from the river: a catfish as long as three lots, out for a walk. */
const monster: Mover = {
  frames: 16,
  draw: (k, frame) => {
    const { add, loft, pool } = k;
    const phase = (frame / 16) * TURN;
    const [BACK, DARK, BELLY, LIP] = ["#5f6a50", "#48523f", "#d3c69c", "#b98a78"];
    const swing = Math.sin(phase);
    const sway = (x: number) => (x < 0 ? Math.sin(phase + x) * 0.13 * -x : 0);
    const bob = Math.abs(Math.cos(phase)) * 0.05;

    // Body, tail to neck: how wide it is, and its bottom and top. The bottom third is belly.
    const spine: [number, number, number, number][] = [
      [-1.35, 0.09, 1.0, 1.2],
      [-0.85, 0.26, 0.8, 1.3],
      [-0.25, 0.44, 0.64, 1.45],
      [0.35, 0.56, 0.58, 1.52],
      [0.9, 0.66, 0.58, 1.45],
    ];
    const half = (x: number, w: number, z0: number, z1: number, top: boolean): Place[] => {
      const [y, waist] = [sway(x), z0 + (z1 - z0) * 0.36 + bob];
      return top
        ? [
            [x, y - w, waist],
            [x, y + w, waist],
            [x, y + w * 0.86, z1 - (z1 - z0) * 0.24 + bob],
            [x, y + w * 0.4, z1 + bob],
            [x, y - w * 0.4, z1 + bob],
            [x, y - w * 0.86, z1 - (z1 - z0) * 0.24 + bob],
          ]
        : [
            [x, y - w * 0.6, z0 + bob],
            [x, y + w * 0.6, z0 + bob],
            [x, y + w, waist],
            [x, y - w, waist],
          ];
    };
    for (let i = 0; i < spine.length - 1; i++)
      for (const top of [false, true])
        loft(half(...spine[i]!, top), half(...spine[i + 1]!, top), top ? BACK : BELLY);

    // Head: a wide flat skull over a jaw that hangs open.
    const gape = 0.05 + Math.max(0, Math.sin(phase * 2)) * 0.07;
    const skull = (x: number, w: number, z0: number, z1: number): Place[] => [
      [x, -w, z0 + bob],
      [x, w, z0 + bob],
      [x, w * 0.92, z1 - 0.12 + bob],
      [x, w * 0.5, z1 + bob],
      [x, -w * 0.5, z1 + bob],
      [x, -w * 0.92, z1 - 0.12 + bob],
    ];
    loft(skull(0.9, 0.66, 0.92, 1.45), skull(1.3, 0.68, 0.95, 1.34), BACK);
    loft(skull(1.3, 0.68, 0.95, 1.34), skull(1.58, 0.52, 0.98, 1.2), BACK);
    loft(
      slice(1.58, 0, 0.52, 0.97 + bob, 1.08 + bob, 0.2),
      slice(1.66, 0, 0.44, 0.98 + bob, 1.06 + bob, 0.2),
      LIP,
    );
    add(0.92, -0.56, 0.56, 1.12, 0.8 + bob, 0.92 + bob, "#5a2430");
    const jaw = (x: number, w: number, z0: number, z1: number) =>
      slice(x, 0, w, z0 + bob, z1 + bob, 0.25);
    loft(jaw(0.92, 0.62, 0.56, 0.79), jaw(1.62, 0.48, 0.62 - gape, 0.79 - gape), BELLY);
    for (let i = 0; i < 6; i++)
      add(1.53, -0.4 + i * 0.145, 0.05, 0.07, 0.79 - gape + bob, 0.87 - gape + bob, "#f3ecd4");

    // Small eyes far apart, under heavy lids.
    for (const y of [-0.5, 0.26]) {
      const z = 1.36 + bob;
      add(1.02, y, 0.24, 0.24, z, z + 0.2, "#f1e6a8", {
        ring: true,
        glow: "#ffe95e",
        lantern: "#ffe95e",
      });
      add(1.262, y + 0.08, 0.02, 0.08, z + 0.02, z + 0.16, "#1d1c1a");
      loft(
        slice(0.98, y + 0.12, 0.15, z + 0.2, z + 0.29, 0.2),
        slice(1.32, y + 0.12, 0.15, z + 0.14, z + 0.2, 0.2),
        DARK,
      );
    }

    // Whiskers: two long ones that feel the way, and two under the chin. One has caught somebody's fishing float.
    for (const side of [-1, 1]) {
      const wave = Math.sin(phase + side * 0.8) * 0.12;
      const points: Place[] = [
        [1.5, side * 0.54, 1.04 + bob],
        [1.72, side * 0.86, 1.1 + wave * 0.4],
        [1.98, side * 1.08, 0.92 + wave],
        [2.2, side * 1.14, 0.6 + wave * 1.4],
      ];
      for (let i = 0; i < 3; i++)
        bar(k, points[i]!, points[i + 1]!, 0.09 - i * 0.02, 0.07 - i * 0.02, DARK);
      if (side > 0) {
        const [x, y, z] = points[3]!;
        add(x - 0.09, y - 0.09, 0.18, 0.18, z - 0.24, z - 0.12, "#ebe6da", {
          round: true,
          r0: 0.05,
          r1: 0.09,
        });
        add(x - 0.09, y - 0.09, 0.18, 0.18, z - 0.12, z - 0.02, "#c0392b", {
          round: true,
          r0: 0.09,
          r1: 0.04,
        });
      }
      const chin: Place = [1.42, side * 0.26, 0.6 - gape + bob];
      bar(k, chin, [1.5 + wave * 0.5, side * 0.3, 0.26 + bob], 0.07, 0.03, BELLY);
    }

    // Fins, thin and upright.
    const fin = (pts: readonly Point[], color = DARK) => {
      const wall = (dy: number) => pts.map(([x, z]): Place => [x, sway(x) + dy, z + bob]);
      loft(wall(-0.025), wall(0.025), color);
    };
    fin([
      [-0.2, 1.47],
      [0.3, 1.53],
      [0.1, 1.98],
      [-0.12, 1.9],
    ]);
    fin([
      [-0.8, 1.31],
      [-0.55, 1.37],
      [-0.72, 1.52],
    ]);
    fin([
      [-1.36, 1.1],
      [-1.36, 1.2],
      [-1.95, 1.62],
      [-1.78, 1.1],
    ]);
    fin([
      [-1.36, 1.0],
      [-1.36, 1.1],
      [-1.78, 1.1],
      [-1.9, 0.62],
    ]);

    // Four frog's legs. Those at opposite corners step together.
    for (const front of [0, 1])
      for (const side of [-1, 1]) {
        const step = (front ? 1 : -1) * side;
        const stride = swing * step * 0.22;
        const lift = Math.max(0, Math.cos(phase) * step) * 0.2;
        const [x, w] = front ? [0.6, 0.62] : [-0.35, 0.44];
        const [hip, knee, foot] = [
          [x, side * (w + 0.1), 0.86],
          [x + stride * 0.4 - 0.1, side * (w + 0.26), 0.48 + lift * 0.7],
          [x + stride, side * (w + 0.2), 0.07 + lift],
        ] as Place[];
        bar(k, knee!, hip!, 0.19, 0.24, BACK);
        bar(k, foot!, knee!, 0.13, 0.19, BACK);
        const [fx, fy] = foot!;
        const web = (z: number): Place[] => [
          [fx - 0.1, fy - 0.07, z],
          [fx + 0.24, fy - 0.2, z],
          [fx + 0.32, fy, z],
          [fx + 0.24, fy + 0.2, z],
          [fx - 0.1, fy + 0.07, z],
        ];
        loft(web(lift), web(lift + 0.07), DARK);
      }
    pool(1.9, 0, 0.8, "#ffe95e", 0.5);
  },
};

export const MOVERS: Record<ActorKind, Mover> = {
  train,
  ship,
  plane: airliner,
  helicopter,
  monster,
  tornado,
  explosion,
};
