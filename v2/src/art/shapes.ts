// The faces of every kind of solid, and which of them stands in front of which.

import type { Place, Point, Solid } from "./model";

export type Face = {
  points: Place[];
  normal: Place;
  /** What the light goes by, if not the normal: every pitched roof is lit as if it were at 45 degrees. */
  shade?: Place;
  /** Its own color, if not the solid's. */
  color?: string;
  /** Shines after dark. */
  shines?: boolean;
};

const SEAT = "#8f9498";
const SEAT2 = "#767b81";
const POST = "#5d6167";
const LAMP = "#c3c8cd";

const made = new WeakMap<Solid, Face[]>();
/** Every face of a solid, with its normal pointing out. Sides come before the top, and start with their bottom edge. */
export function faces(s: Solid): Face[] {
  let list = made.get(s);
  if (!list) made.set(s, (list = s.bowl ? stand(s) : shape(s)));
  return list;
}

function shape(s: Solid): Face[] {
  const { x, y, w, d, z0, z1 } = s;
  const a: Point = [x, y];
  const b: Point = [x + w, y];
  const c: Point = [x + w, y + d];
  const e: Point = [x, y + d];
  const p = ([px, py]: Point, z: number): Place => [px, py, z];
  const face = (normal: Place, ...points: Place[]): Face => ({ points, normal });
  const roof = (normal: Place, ...points: Place[]): Face => ({
    points,
    normal,
    shade: [Math.sign(normal[0]), Math.sign(normal[1]), 1],
  });

  if (s.loft) return loft(...s.loft);
  if (s.ramp || s.saw) {
    const low = s.saw ? z0 : z0 + 0.12;
    const along = s.saw ? "x" : s.ramp;
    const [ha, hb, hc, he] =
      along === "x" ? [low, z1, z1, low] : along === "-x" ? [z1, low, low, z1] : [z1, z1, low, low];
    const lean = along === "y" ? (z1 - low) / d : (z1 - low) / w;
    return [
      face([0, -1, 0], p(a, z0), p(b, z0), p(b, hb), p(a, ha)),
      face([1, 0, 0], p(b, z0), p(c, z0), p(c, hc), p(b, hb)),
      face([0, 1, 0], p(c, z0), p(e, z0), p(e, he), p(c, hc)),
      face([-1, 0, 0], p(e, z0), p(a, z0), p(a, ha), p(e, he)),
      face(
        along === "x" ? [-lean, 0, 1] : along === "-x" ? [lean, 0, 1] : [0, lean, 1],
        p(a, ha),
        p(b, hb),
        p(c, hc),
        p(e, he),
      ),
    ];
  }
  if (s.bow) {
    const nose = Math.min(w * 0.3, d * 0.8);
    const foot: Point[] = [a, [x + w - nose, y], [x + w, y + d / 2], [x + w - nose, y + d], e];
    return [
      ...foot.map((q, i) => {
        const r = foot[(i + 1) % 5]!;
        return face([r[1] - q[1], q[0] - r[0], 0], p(q, z0), p(r, z0), p(r, z1), p(q, z1));
      }),
      face([0, 0, 1], ...foot.map((q) => p(q, z1))),
    ];
  }
  if (s.round) {
    const { r0 = w / 2, r1 = r0 } = s;
    // Without radii it fills its box, so it can be longer than it is wide.
    const flat = s.r0 === undefined && s.r1 === undefined ? d / w : 1;
    const rim = (i: number, r: number): Point => [
      x + w / 2 + Math.cos((i * Math.PI) / 8) * r,
      y + d / 2 + Math.sin((i * Math.PI) / 8) * r * flat,
    ];
    const slope = (r0 - r1) / (z1 - z0);
    return [
      ...Array.from({ length: 16 }, (_, i) => {
        const m = ((i + 0.5) * Math.PI) / 8;
        return face(
          [Math.cos(m), Math.sin(m), slope],
          p(rim(i, r0), z0),
          p(rim(i + 1, r0), z0),
          p(rim(i + 1, r1), z1),
          p(rim(i, r1), z1),
        );
      }),
      face([0, 0, 1], ...Array.from({ length: 16 }, (_, i) => p(rim(i, r1), z1))),
    ];
  }
  if (s.hip) {
    const inset = Math.min(w, d) / 2;
    const rise = z1 - z0;
    if (w >= d) {
      const l: Place = [x + inset, y + d / 2, z1];
      const r: Place = [x + w - inset, y + d / 2, z1];
      return [
        roof([0, -rise, inset], p(a, z0), p(b, z0), r, l),
        roof([rise, 0, inset], p(b, z0), p(c, z0), r),
        roof([0, rise, inset], p(c, z0), p(e, z0), l, r),
        roof([-rise, 0, inset], p(e, z0), p(a, z0), l),
      ];
    }
    const l: Place = [x + w / 2, y + inset, z1];
    const r: Place = [x + w / 2, y + d - inset, z1];
    return [
      roof([0, -rise, inset], p(a, z0), p(b, z0), l),
      roof([rise, 0, inset], p(b, z0), p(c, z0), r, l),
      roof([0, rise, inset], p(c, z0), p(e, z0), r),
      roof([-rise, 0, inset], p(e, z0), p(a, z0), l, r),
    ];
  }
  if (s.ridge) {
    const rise = s.ridge - z0;
    if (s.turned) {
      const l: Place = [x + w / 2, y, s.ridge];
      const r: Place = [x + w / 2, y + d, s.ridge];
      return [
        roof([rise, 0, w / 2], p(b, z0), p(c, z0), r, l),
        roof([-rise, 0, w / 2], p(e, z0), p(a, z0), l, r),
        face([0, -1, 0], p(a, z0), p(b, z0), l),
        face([0, 1, 0], p(c, z0), p(e, z0), r),
      ];
    }
    const l: Place = [x, y + d / 2, s.ridge];
    const r: Place = [x + w, y + d / 2, s.ridge];
    return [
      roof([0, -rise, d / 2], p(a, z0), p(b, z0), r, l),
      roof([0, rise, d / 2], p(c, z0), p(e, z0), l, r),
      face([1, 0, 0], p(b, z0), p(c, z0), r),
      face([-1, 0, 0], p(e, z0), p(a, z0), l),
    ];
  }
  if (s.arch) {
    const [from, wide, start, end] = s.turned ? [y, d, x, x + w] : [x, w, y, y + d];
    const put = (u: number, v: number, z: number): Place => (s.turned ? [v, u, z] : [u, v, z]);
    const arc = Array.from({ length: 9 }, (_, i): Point => {
      const turn = (i * Math.PI) / 8;
      return [from + (wide * (1 - Math.cos(turn))) / 2, z0 + (z1 - z0) * Math.sin(turn)];
    });
    return [
      ...arc.slice(1).map(([u1, h1], i) => {
        const [u0, h0] = arc[i]!;
        const n = put(-(h1 - h0), 0, u1 - u0);
        return face(n, put(u0, start, h0), put(u1, start, h1), put(u1, end, h1), put(u0, end, h0));
      }),
      face(put(0, -1, 0), ...arc.map(([u, h]) => put(u, start, h))),
      face(put(0, 1, 0), ...arc.map(([u, h]) => put(u, end, h))),
    ];
  }
  return [
    face([0, -1, 0], p(a, z0), p(b, z0), p(b, z1), p(a, z1)),
    face([1, 0, 0], p(b, z0), p(c, z0), p(c, z1), p(b, z1)),
    face([0, 1, 0], p(c, z0), p(e, z0), p(e, z1), p(c, z1)),
    face([-1, 0, 0], p(e, z0), p(a, z0), p(a, z1), p(e, z1)),
    face([0, 0, 1], p(a, z1), p(b, z1), p(c, z1), p(e, z1)),
  ];
}

export const middle = (points: Place[]): Place =>
  [0, 1, 2].map((k) => points.reduce((sum, q) => sum + q[k]!, 0) / points.length) as Place;

function loft(from: Place[], to: Place[]): Face[] {
  const [mx, my, mz] = middle([...from, ...to]);
  const face = (points: Place[]): Face => {
    let normal: Place = [0, 0, 0];
    points.forEach((q, i) => {
      const r = points[(i + 1) % points.length]!;
      normal[0] += (q[1] - r[1]) * (q[2] + r[2]);
      normal[1] += (q[2] - r[2]) * (q[0] + r[0]);
      normal[2] += (q[0] - r[0]) * (q[1] + r[1]);
    });
    const [x, y, z] = middle(points);
    const out = normal[0] * (x - mx) + normal[1] * (y - my) + normal[2] * (z - mz);
    if (out < 0) normal = [-normal[0], -normal[1], -normal[2]];
    return { points, normal };
  };
  return [
    face(from),
    face(to),
    ...from.map((q, i) => {
      const next = (i + 1) % from.length;
      return face([q, from[next]!, to[next]!, to[i]!]);
    }),
    // An outline that shrinks to a point or a line has no face of its own.
  ].filter(({ normal }) => Math.hypot(...normal) > 1e-9);
}

/** A raked stand. Unlike the others it is hollow, so its faces need `farFirst` for each view. */
function stand({ bowl, z1: h, color, closed, rim }: Solid): Face[] {
  const { o, i } = bowl!;
  const n = o.length;
  const low = 0.08;
  const out: Face[] = [];
  const p = ([x, y]: Point, z: number): Place => [x, y, z];
  const mix = (a: Point, b: Point, t: number): Point => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
  ];
  for (let k = 0; k < (closed ? n : n - 1); k++) {
    const [a, b, c, e] = [o[k]!, o[(k + 1) % n]!, i[(k + 1) % n]!, i[k]!];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // Toward the inner line.
    let nx = -(b[1] - a[1]) / len;
    let ny = (b[0] - a[0]) / len;
    const [rx, ry] = [(c[0] + e[0] - a[0] - b[0]) / 2, (c[1] + e[1] - a[1] - b[1]) / 2];
    if (rx * nx + ry * ny < 0) [nx, ny] = [-nx, -ny];
    const slope: Place = [nx * (h - low), ny * (h - low), Math.hypot(rx, ry)];
    for (let r = 0; r < 6; r++) {
      const [t0, t1] = [r / 6, (r + 1) / 6];
      const [z0, z] = [low + (h - low) * t0, low + (h - low) * t1];
      out.push({
        points: [
          p(mix(e, a, t0), z0),
          p(mix(c, b, t0), z0),
          p(mix(c, b, t1), z),
          p(mix(e, a, t1), z),
        ],
        normal: slope,
        color: r % 2 ? SEAT2 : SEAT,
      });
    }
    const wall: Place = [-nx, -ny, 0];
    out.push({
      points: [p(e, 0), p(c, 0), p(c, low), p(e, low)],
      normal: [nx, ny, 0],
      color: SEAT2,
    });
    out.push({ points: [p(a, 0), p(b, 0), p(b, h), p(a, h)], normal: wall, color });
    if (rim === "crown" && k % 4 === 0)
      for (const normal of [[nx, ny, 0] as Place, wall]) {
        const strip = (u: number, v: number, z0: number, z: number, face: Partial<Face>) => {
          const [s, t] = [mix(a, b, u), mix(a, b, v)];
          out.push({ points: [p(s, z0), p(t, z0), p(t, z), p(s, z)], normal, ...face });
        };
        strip(0.4, 0.6, h, h + 0.5, { color: POST });
        strip(-0.35, 1.35, h + 0.5, h + 0.85, { color: LAMP, shines: true });
      }
  }
  return out;
}

/** The faces of a stand, back to front. */
export const farFirst = (list: Face[], sin: number, cos: number) => {
  const depth = new Map(
    list.map((f) => {
      const [x, y] = middle(f.points);
      return [f, x * sin + y * cos];
    }),
  );
  return [...list].sort((a, b) => depth.get(a)! - depth.get(b)!);
};

type Box = Pick<Solid, "x" | "y" | "w" | "d" | "z0" | "z1">;
/**
 * Back to front. One box hides another only if it is nearer along every axis that separates them.
 * ponytail: compares every pair, fine for one plot and far too slow for a map.
 */
export function order<T extends Box>(boxes: T[], yaw: number, pitch: number): T[] {
  const [sin, cos, up, tall] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch)];
  const [vx, vy] = [sin * tall, cos * tall];
  const n = boxes.length;
  // Where each lands on the screen. Boxes that don't meet there need no order, and giving them one makes loops.
  const screen = boxes.map((s) => {
    const [cx, cy] = [s.x + s.w / 2, s.y + s.d / 2];
    const wide = (Math.abs(cos) * s.w + Math.abs(sin) * s.d) / 2;
    const deep = ((Math.abs(sin) * s.w + Math.abs(cos) * s.d) / 2) * up;
    const x = cx * cos - cy * sin;
    const y = (cx * sin + cy * cos) * up;
    return [x - wide, x + wide, y - deep - s.z1 * tall, y + deep - s.z0 * tall] as const;
  });
  const near = 0.001;
  const side = (a0: number, a1: number, b0: number, b1: number, toward: number) =>
    a1 <= b0 + near ? toward : b1 <= a0 + near ? -toward : null;
  /** 1 if `a` must be painted before `b`, -1 if after, 0 if it doesn't matter. */
  const relation = (i: number, j: number) => {
    const [p, q] = [screen[i]!, screen[j]!];
    if (p[1] <= q[0] || q[1] <= p[0] || p[3] <= q[2] || q[3] <= p[2]) return 0;
    const [a, b] = [boxes[i]!, boxes[j]!];
    let says = 0;
    let apart = false;
    for (const v of [
      side(a.x, a.x + a.w, b.x, b.x + b.w, vx),
      side(a.y, a.y + a.d, b.y, b.y + b.d, vy),
      side(a.z0, a.z1, b.z0, b.z1, up),
    ]) {
      if (v === null) continue;
      apart = true;
      if (Math.abs(v) < 1e-9 || (says && Math.sign(v) !== says)) return 0;
      says = Math.sign(v);
    }
    // Two that cross have no right order: the one farther back goes first.
    return apart ? says : Math.sign(depth(b) - depth(a));
  };
  const depth = (s: Box) => (s.x + s.w / 2) * vx + (s.y + s.d / 2) * vy + ((s.z0 + s.z1) / 2) * up;
  const behind: number[][] = boxes.map(() => []);
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const r = relation(i, j);
      if (r > 0) behind[j]!.push(i);
      else if (r < 0) behind[i]!.push(j);
    }
  const seen = new Uint8Array(n);
  const out: T[] = [];
  const visit = (i: number) => {
    if (seen[i]) return;
    seen[i] = 1;
    behind[i]!.forEach(visit);
    out.push(boxes[i]!);
  };
  for (let i = 0; i < n; i++) visit(i);
  return out;
}

/** Whether a point is inside a shape. */
export function holds(shape: Point[], [x, y]: Point): boolean {
  let inside = false;
  shape.forEach(([ax, ay], i) => {
    const [bx, by] = shape.at(i - 1)!;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  });
  return inside;
}

/** The outline around some points. */
export function hull(points: Point[]): Point[] {
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const p of list) {
      while (out.length > 1) {
        const o = out.at(-2)!;
        const a = out.at(-1)!;
        if ((a[0] - o[0]) * (p[1] - o[1]) - (a[1] - o[1]) * (p[0] - o[0]) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(points), ...half([...points].reverse())];
}
