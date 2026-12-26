import { BIGGEST, PARK_REACH, POLLUTION_REACH, SIDES, STATION_REACH } from "./balance";
import { after, type Tool } from "./build";
import {
  bigBuildings,
  bigIn,
  isBig,
  isIn,
  isRoad,
  isStation,
  ZONES,
  type Area,
  type Big,
  type Building,
  type City,
  type Land,
  type Station,
  type Tile,
  type Zone,
} from "./city";
import { burning } from "./fire";
import { around, squaresOf } from "./stations";
import type { Size, View } from "./view";

const COLORS = {
  outside: "--color-bg",
  edge: "--color-border",
  land: "--color-map-land",
  grid: "--color-map-grid",
  highlight: "--color-highlight",
  danger: "--color-danger",
  road: "--color-map-road",
  main: "--color-map-main",
  lane: "--color-map-lane",
  current: "--color-map-current",
  homes: "--color-map-homes",
  shops: "--color-map-shops",
  works: "--color-map-works",
  trees: "--color-map-trees",
  park: "--color-map-park",
  power: "--color-map-power",
  police: "--color-map-police",
  value: "--color-map-value",
  pollution: "--color-map-pollution",
  crime: "--color-map-crime",
  traffic: "--color-map-traffic",
  fire: "--color-map-fire",
  text: "--color-text",
  raised: "--color-surface-raised",
};
export type Colors = typeof COLORS;

/** The tokens hold `light-dark()`, which a canvas can't use, so a real property works them out. */
export function mapColors(canvas: HTMLCanvasElement): Colors {
  const style = getComputedStyle(canvas);
  const colors = { ...COLORS };
  for (const name of Object.keys(COLORS) as (keyof Colors)[]) {
    canvas.style.color = `var(${COLORS[name]})`;
    colors[name] = style.color;
  }
  canvas.style.color = "";
  return colors;
}

/** Something about the land to show instead of what is on it: a grade for each lot, from 0. */
export type Layer = {
  color: "value" | "pollution" | "power" | "crime" | "fire" | "traffic";
  grades: ArrayLike<number>;
  /** How many dots grade 0 gets. Each grade after it has one more. */
  dots: 0 | 1;
  /** Above 0 for each road to mark, if the layer is about something roads carry. */
  carries?: ArrayLike<number>;
  /** Whether it is about the roads themselves. Then only they have a grade. */
  roads?: boolean;
  /** Above 0 for each building to light up. */
  lit?: ArrayLike<number>;
};

export type Scene = {
  city: City;
  layer: Layer | null;
  view: View;
  /** The canvas's size in the screen's own pixels, and how many of them make a CSS pixel. */
  pixels: Size;
  density: number;
  colors: Colors;
  hover: Tile | null;
  selected: Tile | null;
  /**
   * What the tool would build now. `begun` once a drag has started, before that it only follows the pointer.
   * `refused` if it costs too much, `blocked` if something is in its way.
   */
  preview: { tool: Tool; area: Area; begun: boolean; refused: boolean; blocked: boolean } | null;
};

/** Below this many pixels a tile, grid lines would blur into a gray sheet. */
const GRID_FROM = 6;
/** Below this many, lane marks would crowd out the road. */
const DETAIL_FROM = 16;
/** How far in from its edges a main road's two lines are, as a part of a tile. */
const MAIN_LANES = 0.26;
/** How strong a zone's color is, and the red over what a bulldoze will clear. */
const ZONE_TINT = 0.2;
const GOING_TINT = 0.45;
/** The same, by the size of the building, where a lot is too small to show its shape. */
const SIZE_TINTS = [ZONE_TINT, 0.4, 0.6, 0.8, 1];
/** How strong a layer's color is at each grade. They differ in brightness, so they can be told apart without color. */
export const LAYER_TINTS = [0.08, 0.28, 0.5, 0.78];
/** What a tool lifts or dirties around it, shown by a dashed line. */
const REACHES: Partial<Record<Tool, { lots: number; color: keyof Colors }>> = {
  park: { lots: PARK_REACH, color: "highlight" },
  coal: { lots: POLLUTION_REACH, color: "pollution" },
  police: { lots: STATION_REACH, color: "highlight" },
  fire: { lots: STATION_REACH, color: "highlight" },
};
const BIG_COLORS = {
  coal: "power",
  solar: "power",
  police: "police",
  fire: "fire",
} as const satisfies Record<Big, keyof Colors>;
/** The big buildings a layer is about, by their color. They keep their full look in it. */
const ABOUT: Partial<Record<Layer["color"], (typeof BIG_COLORS)[Big]>> = {
  power: "power",
  crime: "police",
  fire: "fire",
};
const isAbout = (layer: Layer | null, kind: Big) =>
  !!layer && ABOUT[layer.color] === BIG_COLORS[kind];
/** How far the frame around a fire stands off from it, in pixels. */
const FIRE_FRAME = 6;
/** How long a dash and a gap in it are, in line widths. */
const REACH_DASH = [6, 5];
/** With a layer on, what is on the land steps back: smaller, fainter and moved up, clear of the dots. */
const BEHIND_TINT = 0.16;
const BEHIND = { part: 0.6, strength: 0.55, up: 0.1 };
/** A layer's dots, as parts of a tile: how wide, how far apart and how far from the bottom edge. */
const DOT = { wide: 0.11, apart: 0.18, up: 0.1 };

/**
 * How wide and high each zone's shape is, as parts of a tile: the outline first, which a building fills in, then
 * the building at each size. Homes are round, so theirs are widths.
 */
const SHAPES: Record<Zone, [wide: number, high: number][]> = {
  homes: [
    [0.44, 0.44],
    [0.24, 0.24],
    [0.48, 0.48],
    [0.76, 0.76],
    [0.9, 0.9],
  ],
  shops: [
    [0.4, 0.4],
    [0.2, 0.2],
    [0.44, 0.44],
    [0.72, 0.72],
    [0.86, 0.86],
  ],
  works: [
    [0.6, 0.22],
    [0.34, 0.1],
    [0.64, 0.26],
    [0.84, 0.46],
  ],
};
/** The outline goes once a building has filled it. */
const FILLS_FROM = 2;
/** `BIGGEST` has a hole this wide in it, because it is hardly wider than the size before. */
const HOLE = 0.32;
/** A park's trees, as parts of a tile from its middle: where the top is, and how wide and high the tree. */
const TREES = [
  { x: -0.2, y: -0.2, wide: 0.36, high: 0.44 },
  { x: 0.2, y: -0.2, wide: 0.36, high: 0.44 },
  { x: 0, y: -0.14, wide: 0.44, high: 0.5 },
];

/** How far in from its lots a big building's edge is, in line widths. */
const INSET = 3;
/** A coal plant's halls, then its chimney, as parts of the whole building from its top left. */
const HALLS = [
  { x: 0.16, y: 0.18, wide: 0.34, high: 0.64 },
  { x: 0.5, y: 0.62, wide: 0.34, high: 0.2 },
];
const CHIMNEY = { x: 0.69, y: 0.34, wide: 0.3, hole: 0.14 };
/** A solar farm's panels in the same way: where the first is, how far to the next, and how far they lean. */
const PANELS = { across: 4, x: 0.13, y: 0.15, apart: 0.195, wide: 0.13, high: 0.12, lean: 0.03 };

/** What stands for each kind of station, on the map and on its buttons, in a box of 24 by 24. */
export const MARKS: Record<Station, string> = {
  police: "M12 3 5 6v5c0 5 3 8 7 10 4-2 7-5 7-10V6z",
  fire: "M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 3-6 1 1 1 2 2 3 1-2 1-5 1-8z",
};
/** How wide that box is on the building, and where it begins, as parts of it. */
const MARK = { wide: 0.72, from: 0.14 };
const mark =
  (kind: Station) =>
  (path: Path2D, x: number, y: number, size: number): void => {
    const scale = (MARK.wide * size) / 24;
    const [left, top] = [x + MARK.from * size, y + MARK.from * size];
    path.addPath(new Path2D(MARKS[kind]), new DOMMatrix([scale, 0, 0, scale, left, top]));
  };

/** Adds what a big building looks like to a path. `size` is how wide it is on the screen. */
const SKETCHES: Record<Big, (path: Path2D, x: number, y: number, size: number) => void> = {
  coal(path, x, y, size) {
    for (const hall of HALLS)
      path.rect(x + hall.x * size, y + hall.y * size, hall.wide * size, hall.high * size);
    const [midX, midY] = [x + CHIMNEY.x * size, y + CHIMNEY.y * size];
    for (const wide of [CHIMNEY.wide, CHIMNEY.hole]) {
      path.moveTo(midX + (wide * size) / 2, midY);
      path.arc(midX, midY, (wide * size) / 2, 0, Math.PI * 2);
    }
  },
  solar(path, x, y, size) {
    const { across, apart, wide, high, lean } = PANELS;
    for (let row = 0; row < across; row++)
      for (let col = 0; col < across; col++) {
        const [left, top] = [
          x + (PANELS.x + col * apart) * size,
          y + (PANELS.y + row * apart) * size,
        ];
        path.moveTo(left + lean * size, top);
        path.lineTo(left + (lean + wide) * size, top);
        path.lineTo(left + wide * size, top + high * size);
        path.lineTo(left, top + high * size);
        path.closePath();
      }
  },
  police: mark("police"),
  fire: mark("fire"),
};

/** The big buildings a bulldoze would clear. */
const goingIn = ({ city, preview }: Scene): Building[] =>
  preview?.tool === "bulldoze" ? bigIn(city, preview.area) : [];

/** What to show on a tile. A tool's result looks built already, but bulldozing shows what will go. */
function landAt({ city, preview }: Scene, col: number, row: number): Land {
  const at = row * city.width + col;
  const land = city.tiles[at]!;
  return preview && preview.tool !== "bulldoze" && !preview.blocked && isIn(preview.area, col, row)
    ? after(preview.tool, land, city.sizes[at]!)
    : land;
}

/** How big the building there is. A tool that changes the land clears it. */
function sizeAt(scene: Scene, col: number, row: number): number {
  const { tiles, sizes, width } = scene.city;
  const at = row * width + col;
  return sizes[at] && landAt(scene, col, row) === tiles[at] ? sizes[at]! : 0;
}

/** Too small to show more than a color, and too many to draw one by one: a pixel each, for scaling up. */
function smallTiles(scene: Scene): OffscreenCanvas {
  const { city, colors, preview, layer } = scene;
  // The browser gives every color as "rgb(1, 2, 3)".
  const rgb = (color: string) => color.match(/[\d.]+/g)!.map(Number);
  const mix = (over: string, part: number, under: number[]) =>
    rgb(over).map((value, at) => value * part + under[at]! * (1 - part));
  const land = rgb(colors.land);
  const zone = (color: string) => SIZE_TINTS.map((tint) => mix(color, tint, land));
  /** By the size of the building there. */
  const usual: Record<Land, number[][]> = {
    empty: [land],
    road: [rgb(colors.road)],
    main: [rgb(colors.main)],
    homes: zone(colors.homes),
    shops: zone(colors.shops),
    works: zone(colors.works),
    park: [rgb(colors.park)],
    coal: [rgb(colors.power)],
    solar: [rgb(colors.power)],
    police: [rgb(colors.police)],
    fire: [rgb(colors.fire)],
  };
  const shades = layer && LAYER_TINTS.map((tint) => mix(colors[layer.color], tint, land));
  const behind = mix(colors.text, BEHIND_TINT, land);
  const going = { ...usual };
  for (const each of Object.keys(usual) as Land[])
    going[each] = usual[each].map((color) => mix(colors.danger, GOING_TINT, color));
  const cleared = preview?.tool === "bulldoze" ? [preview.area, ...goingIn(scene)] : [];

  const image = new ImageData(city.width, city.height);
  image.data.fill(255);
  for (let row = 0, at = 0; row < city.height; row++)
    for (let col = 0; col < city.width; col++, at += 4) {
      const on = landAt(scene, col, row);
      const clearing = on !== "empty" && cleared.some((area) => isIn(area, col, row));
      const lit = layer?.carries?.[at / 4] || (isBig(on) && isAbout(layer, on));
      const color =
        lit && !clearing
          ? rgb(isBig(on) ? colors[BIG_COLORS[on]] : colors.current)
          : shades && isRoad(on) === !!layer.roads && !clearing
            ? shades[layer.grades[at / 4]!]!
            : layer?.roads && on !== "empty" && !clearing
              ? layer.lit?.[at / 4]
                ? rgb(colors.highlight)
                : behind
              : (clearing ? going : usual)[on][sizeAt(scene, col, row)]!;
      image.data.set(color, at);
    }
  const small = new OffscreenCanvas(city.width, city.height);
  small.getContext("2d")!.putImageData(image, 0, 0);
  return small;
}

/** The grid and what is on it. `x` and `y` say where a column or row starts, `line` how thick a line is. */
function drawTiles(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  x: (col: number) => number,
  y: (row: number) => number,
  line: number,
) {
  const { city, view, pixels, density, colors, preview, layer } = scene;
  const [left, top, right, bottom] = [x(0), y(0), x(city.width), y(city.height)];
  // Only what is on the screen is drawn.
  const tile = view.scale * density;
  const firstCol = Math.max(0, Math.floor(-left / tile));
  const lastCol = Math.min(city.width - 1, Math.ceil((pixels.width - left) / tile));
  const firstRow = Math.max(0, Math.floor(-top / tile));
  const lastRow = Math.min(city.height - 1, Math.ceil((pixels.height - top) / tile));
  const each = (land: Land, draw: (col: number, row: number) => void) => {
    for (let row = firstRow; row <= lastRow; row++)
      for (let col = firstCol; col <= lastCol; col++)
        if (landAt(scene, col, row) === land) draw(col, row);
  };
  /** Fills all the tiles that are like this, neighbors in one go. */
  const fillWhere = (like: (col: number, row: number) => boolean) => {
    for (let row = firstRow; row <= lastRow; row++)
      for (let col = firstCol; col <= lastCol; col++) {
        if (!like(col, row)) continue;
        const from = col;
        while (col < lastCol && like(col + 1, row)) col++;
        ctx.fillRect(x(from), y(row), x(col + 1) - x(from), y(row + 1) - y(row));
      }
  };
  const fill = (land: Land) => fillWhere((col, row) => landAt(scene, col, row) === land);
  const gradeAt = (col: number, row: number) => layer!.grades[row * city.width + col]!;

  const shade = (color: string, like: (col: number, row: number) => boolean) => {
    ctx.fillStyle = color;
    LAYER_TINTS.forEach((tint, grade) => {
      ctx.globalAlpha = tint;
      fillWhere((col, row) => gradeAt(col, row) === grade && like(col, row));
    });
    ctx.globalAlpha = 1;
  };
  if (layer && !layer.roads) shade(colors[layer.color], () => true);
  else if (!layer) {
    ctx.fillStyle = colors.trees;
    fill("park");
    ctx.globalAlpha = ZONE_TINT;
    for (const zone of ZONES) {
      ctx.fillStyle = colors[zone];
      fill(zone);
    }
    ctx.globalAlpha = 1;
  }

  ctx.fillStyle = colors.grid;
  for (let col = Math.max(1, firstCol); col <= lastCol; col++)
    ctx.fillRect(x(col), top, line, bottom - top);
  for (let row = Math.max(1, firstRow); row <= lastRow; row++)
    ctx.fillRect(left, y(row), right - left, line);

  for (const kind of ["road", "main"] as const) {
    ctx.fillStyle = layer?.roads ? colors.land : colors[kind];
    fill(kind);
  }
  if (layer?.roads) shade(colors[layer.color], (col, row) => isRoad(landAt(scene, col, row)));
  const carries = (col: number, row: number) => !!layer?.carries?.[row * city.width + col];
  const close = view.scale >= DETAIL_FROM;
  if (close || layer?.carries) {
    const [near, long, wide] = [0.1, 0.3, 0.05].map((part) => Math.max(1, Math.round(part * tile)));
    const joins = (col: number, row: number) =>
      col >= 0 &&
      row >= 0 &&
      col < city.width &&
      row < city.height &&
      isRoad(landAt(scene, col, row));
    const lane = (col: number, row: number) => {
      // A road that carries power has an unbroken line, so it doesn't take color to tell.
      const lit = carries(col, row);
      if (!lit && !close) return;
      ctx.fillStyle = lit ? colors.current : colors.lane;
      const [l, t, r, b] = [x(col), y(row), x(col + 1), y(row + 1)];
      const [midX, midY] = [Math.round((l + r - wide!) / 2), Math.round((t + b - wide!) / 2)];
      const gap = lit ? 0 : near!;
      const [across, down] = lit ? [midX + wide! - l, midY + wide! - t] : [long!, long!];
      const [right, below] = lit ? [r - midX, b - midY] : [long!, long!];
      if (joins(col - 1, row)) ctx.fillRect(l + gap, midY, across, wide!);
      if (joins(col + 1, row)) ctx.fillRect(r - gap - right, midY, right, wide!);
      if (joins(col, row - 1)) ctx.fillRect(midX, t + gap, wide!, down);
      if (joins(col, row + 1)) ctx.fillRect(midX, b - gap - below, wide!, below);
    };
    // Dots take the place of a road's lane in a layer about roads.
    if (!layer?.roads) each("road", lane);
    each("main", (col, row) => {
      if (carries(col, row)) lane(col, row);
      if (!close) return;
      // Two unbroken lines on each side that joins, so it can be told from a road without its color.
      ctx.fillStyle = colors.lane;
      const [l, t, r, b] = [x(col), y(row), x(col + 1), y(row + 1)];
      const apart = Math.round(MAIN_LANES * tile);
      const [from, to] = [apart, r - l - apart - wide!];
      const [left, right] = [joins(col - 1, row), joins(col + 1, row)];
      const [up, down] = [joins(col, row - 1), joins(col, row + 1)];
      const [first, last] = [left ? l : l + from, right ? r : l + to + wide!];
      const [high, low] = [up ? t : t + from, down ? b : t + to + wide!];
      if (left || right || (!up && !down))
        for (const line of [from, to]) ctx.fillRect(first, t + line, last - first, wide!);
      if (up || down)
        for (const line of [from, to]) ctx.fillRect(l + line, high, wide!, low - high);
    });
  }

  // Each zone has its own shape, so color is never the only sign of it: in outline, then filled by its building.
  ctx.lineWidth = Math.max(line, Math.round(tile * 0.05));
  const scale = tile * (layer ? BEHIND.part : 1);
  const up = layer ? BEHIND.up * tile : 0;
  if (layer) ctx.globalAlpha = BEHIND.strength;
  const middle = (col: number, row: number) =>
    [(x(col) + line + x(col + 1)) / 2, (y(row) + line + y(row + 1)) / 2 - up] as const;
  for (const zone of ZONES) {
    ctx.fillStyle = ctx.strokeStyle = layer ? colors.text : colors[zone];
    const [outlines, buildings, lit] = [new Path2D(), new Path2D(), new Path2D()];
    each(zone, (col, row) => {
      const [midX, midY] = middle(col, row);
      const add = (path: Path2D, [width, height]: readonly [number, number]) => {
        const [wide, high] = [width * scale, height * scale];
        if (zone === "homes") {
          path.moveTo(midX + wide / 2, midY);
          path.arc(midX, midY, wide / 2, 0, Math.PI * 2);
        } else path.rect(midX - wide / 2, midY - high / 2, wide, high);
      };
      const size = sizeAt(scene, col, row);
      if (size < FILLS_FROM) add(outlines, SHAPES[zone][0]!);
      const into = layer?.lit?.[row * city.width + col] ? lit : buildings;
      if (size) add(into, SHAPES[zone][size]!);
      if (size === BIGGEST) add(into, [HOLE, HOLE]);
    });
    ctx.stroke(outlines);
    ctx.fill(buildings, "evenodd");
    if (!layer?.lit) continue;
    ctx.globalAlpha = 1;
    ctx.fillStyle = colors.highlight;
    ctx.fill(lit, "evenodd");
    ctx.globalAlpha = BEHIND.strength;
  }
  ctx.fillStyle = layer ? colors.text : colors.park;
  ctx.beginPath();
  each("park", (col, row) => {
    const [midX, midY] = middle(col, row);
    for (const tree of TREES) {
      const [topX, topY] = [midX + tree.x * scale, midY + tree.y * scale];
      ctx.moveTo(topX, topY);
      ctx.lineTo(topX + (tree.wide / 2) * scale, topY + tree.high * scale);
      ctx.lineTo(topX - (tree.wide / 2) * scale, topY + tree.high * scale);
      ctx.closePath();
    }
  });
  ctx.fill();
  ctx.globalAlpha = 1;

  // Drawn whole, over the lines between its lots.
  const big = bigBuildings(city)!.filter(
    (each) =>
      each.right >= firstCol &&
      each.left <= lastCol &&
      each.bottom >= firstRow &&
      each.top <= lastRow,
  );
  if (preview && isBig(preview.tool) && !preview.blocked)
    big.push({ kind: preview.tool, ...preview.area });
  for (const { kind, left, top } of big) {
    const [l, t] = [x(left) + line, y(top) + line];
    const size = x(left + SIDES[kind]) - l;
    const color = colors[BIG_COLORS[kind]];
    const faint = layer && !isAbout(layer, kind);
    if (!faint) {
      const edge = INSET * line;
      ctx.fillStyle = colors.raised;
      ctx.fillRect(l, t, size, size);
      ctx.strokeStyle = color;
      ctx.lineWidth = line * 2;
      ctx.strokeRect(l + edge, t + edge, size - edge * 2, size - edge * 2);
    }
    const sketch = new Path2D();
    SKETCHES[kind](sketch, l, t, size);
    ctx.fillStyle = faint ? colors.text : color;
    if (faint) ctx.globalAlpha = BEHIND.strength;
    ctx.fill(sketch, "evenodd");
    ctx.globalAlpha = 1;
  }

  if (layer) {
    // Dots say the same as the shade, so color is never the only sign of it.
    const [wide, apart, high] = [DOT.wide, DOT.apart, DOT.up].map((part) => part * tile) as [
      number,
      number,
      number,
    ];
    const size = Math.max(line, Math.round(wide));
    ctx.fillStyle = colors.text;
    for (let row = firstRow; row <= lastRow; row++)
      for (let col = firstCol; col <= lastCol; col++) {
        const land = landAt(scene, col, row);
        if (isRoad(land) !== !!layer.roads || (isBig(land) && isAbout(layer, land))) continue;
        const dots = gradeAt(col, row) + layer.dots;
        const from = (x(col) + line + x(col + 1) - (dots - 1) * apart - size) / 2;
        for (let dot = 0; dot < dots; dot++)
          ctx.fillRect(
            Math.round(from + dot * apart),
            y(row + 1) - Math.round(high) - size,
            size,
            size,
          );
      }
  }

  if (preview?.tool === "bulldoze") {
    const { area } = preview;
    ctx.fillStyle = ctx.strokeStyle = colors.danger;
    ctx.lineWidth = Math.max(line, Math.round(tile * 0.07));
    ctx.beginPath();
    const cross = ({ left, top, right, bottom }: Area) => {
      const [l, t] = [x(left), y(top)];
      const [w, h] = [x(right + 1) - l, y(bottom + 1) - t];
      ctx.globalAlpha = GOING_TINT;
      ctx.fillRect(l, t, w, h);
      ctx.moveTo(l + w * 0.28, t + h * 0.28);
      ctx.lineTo(l + w * 0.72, t + h * 0.72);
      ctx.moveTo(l + w * 0.72, t + h * 0.28);
      ctx.lineTo(l + w * 0.28, t + h * 0.72);
    };
    for (let row = Math.max(firstRow, area.top); row <= Math.min(lastRow, area.bottom); row++)
      for (let col = Math.max(firstCol, area.left); col <= Math.min(lastCol, area.right); col++) {
        const land = landAt(scene, col, row);
        if (land !== "empty" && !isBig(land))
          cross({ left: col, top: row, right: col, bottom: row });
      }
    // One cross for the whole building, because all of it goes.
    for (const each of goingIn(scene)) cross(each);
    ctx.globalAlpha = 1;
    ctx.stroke();
  }
}

export function drawMap(canvas: HTMLCanvasElement, scene: Scene) {
  const { city, view, pixels, density, colors, hover, selected, preview, layer } = scene;
  if (canvas.width !== pixels.width) canvas.width = pixels.width;
  if (canvas.height !== pixels.height) canvas.height = pixels.height;
  const ctx = canvas.getContext("2d")!;

  // Everything lands on whole pixels, so lines stay sharp at any zoom.
  const x = (col: number) => Math.round((view.x + col * view.scale) * density);
  const y = (row: number) => Math.round((view.y + row * view.scale) * density);
  const line = Math.max(1, Math.round(density));
  const [left, top, right, bottom] = [x(0), y(0), x(city.width), y(city.height)];

  ctx.fillStyle = colors.outside;
  ctx.fillRect(0, 0, pixels.width, pixels.height);
  ctx.fillStyle = colors.edge;
  ctx.fillRect(left - line, top - line, right - left + line * 2, bottom - top + line * 2);
  ctx.fillStyle = colors.land;
  ctx.fillRect(left, top, right - left, bottom - top);
  if (view.scale < GRID_FROM) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(smallTiles(scene), left, top, right - left, bottom - top);
  } else drawTiles(ctx, scene, x, y, line);

  /** Just outside the tiles, so it never covers what is built there. */
  const outline = ({ left, top, right, bottom }: Area, color: string) => {
    const [l, t] = [x(left), y(top)];
    ctx.strokeStyle = color;
    ctx.lineWidth = line * 2;
    ctx.strokeRect(l - line, t - line, x(right + 1) - l + line * 2, y(bottom + 1) - t + line * 2);
  };
  const alight = burning(city).map((at) => [at % city.width, Math.floor(at / city.width)] as const);
  if (alight.length) {
    // At any zoom and in any layer: the color, a flame where there is room, and a frame that is never too small to notice.
    const flames = new Path2D();
    for (const [col, row] of alight) {
      const [l, t] = [x(col), y(row)];
      const size = x(col + 1) - l;
      ctx.fillStyle = colors.fire;
      ctx.fillRect(l, t, size, y(row + 1) - t);
      if (view.scale >= DETAIL_FROM) SKETCHES.fire(flames, l, t, size);
    }
    ctx.fillStyle = colors.land;
    ctx.fill(flames);
    const [cols, rows] = [alight.map(([col]) => col), alight.map(([, row]) => row)];
    const room = FIRE_FRAME * density;
    const [l, t] = [x(Math.min(...cols)) - room, y(Math.min(...rows)) - room];
    ctx.strokeStyle = colors.fire;
    ctx.lineWidth = line * 3;
    ctx.strokeRect(l, t, x(Math.max(...cols) + 1) + room - l, y(Math.max(...rows) + 1) + room - t);
  }
  // A big building shows where it would go before the player has pressed anything.
  if (preview && (preview.begun || isBig(preview.tool))) {
    const bad = preview.tool === "bulldoze" || preview.refused || preview.blocked;
    outline(preview.area, bad ? colors.danger : colors.highlight);
  }
  for (const each of goingIn(scene)) outline(each, colors.danger);
  const dashed = ({ left, top, right, bottom }: Area, color: string) => {
    const [l, t] = [x(left), y(top)];
    ctx.strokeStyle = color;
    ctx.lineWidth = line * 2;
    ctx.setLineDash(REACH_DASH.map((part) => part * line));
    ctx.strokeRect(l, t, x(right + 1) - l, y(bottom + 1) - t);
    ctx.setLineDash([]);
  };
  // What the stations there already cover, for a layer about them and while the player finds a place for one more.
  const covers = preview && isStation(preview.tool) ? preview.tool : layer && ABOUT[layer.color];
  if (covers && isStation(covers))
    for (const square of squaresOf(city))
      if (square.kind === covers) dashed(square, colors.highlight);
  const reach = preview && REACHES[preview.tool];
  // How far it reaches, so the player can see what it will change before paying for it.
  if (reach) dashed(around(city, preview.area, reach.lots), colors[reach.color]);
  if (hover) {
    ctx.fillStyle = colors.highlight;
    ctx.globalAlpha = 0.16;
    const [l, t] = [x(hover.col), y(hover.row)];
    ctx.fillRect(l, t, x(hover.col + 1) - l, y(hover.row + 1) - t);
    ctx.globalAlpha = 1;
  }
  if (selected) {
    const { col, row } = selected;
    const lot = { left: col, top: row, right: col, bottom: row };
    outline(bigIn(city, lot)[0] ?? lot, colors.highlight);
  }
}
