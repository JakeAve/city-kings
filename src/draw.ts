import { after, isIn, type Area, type Tool } from "./build";
import { ZONES, type City, type Land, type Tile, type Zone } from "./city";
import type { Size, View } from "./view";

const COLORS = {
  outside: "--color-bg",
  edge: "--color-border",
  land: "--color-map-land",
  grid: "--color-map-grid",
  highlight: "--color-highlight",
  danger: "--color-danger",
  road: "--color-map-road",
  lane: "--color-map-lane",
  homes: "--color-map-homes",
  shops: "--color-map-shops",
  works: "--color-map-works",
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

export type Scene = {
  city: City;
  view: View;
  /** The canvas's size in the screen's own pixels, and how many of them make a CSS pixel. */
  pixels: Size;
  density: number;
  colors: Colors;
  hover: Tile | null;
  selected: Tile | null;
  /**
   * What the tool would build now. `begun` once a drag has started, before that it only follows the pointer.
   * `refused` if it costs too much.
   */
  preview: { tool: Tool; area: Area; begun: boolean; refused: boolean } | null;
};

/** Below this many pixels a tile, grid lines would blur into a gray sheet. */
const GRID_FROM = 6;
/** Below this many, lane marks would crowd out the road. */
const DETAIL_FROM = 16;
/** How strong a zone's color is, and the red over what a bulldoze will clear. */
const ZONE_TINT = 0.2;
const GOING_TINT = 0.45;
/** The same, by the size of the building, where a lot is too small to show its shape. */
const SIZE_TINTS = [ZONE_TINT, 0.45, 0.7, 1];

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
  ],
  shops: [
    [0.4, 0.4],
    [0.2, 0.2],
    [0.44, 0.44],
    [0.72, 0.72],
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

/** What to show on a tile. A tool's result looks built already, but bulldozing shows what will go. */
function landAt({ city, preview }: Scene, col: number, row: number): Land {
  const at = row * city.width + col;
  const land = city.tiles[at]!;
  return preview && preview.tool !== "bulldoze" && isIn(preview.area, col, row)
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
  const { city, colors, preview } = scene;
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
    homes: zone(colors.homes),
    shops: zone(colors.shops),
    works: zone(colors.works),
  };
  const going = { ...usual };
  for (const each of ["road", ...ZONES] as const)
    going[each] = usual[each].map((color) => mix(colors.danger, GOING_TINT, color));
  const cleared = preview?.tool === "bulldoze" ? preview.area : null;

  const image = new ImageData(city.width, city.height);
  image.data.fill(255);
  for (let row = 0, at = 0; row < city.height; row++)
    for (let col = 0; col < city.width; col++, at += 4) {
      const look = cleared && isIn(cleared, col, row) ? going : usual;
      image.data.set(look[landAt(scene, col, row)][sizeAt(scene, col, row)]!, at);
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
  const { city, view, pixels, density, colors, preview } = scene;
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
  /** Fills all the tiles with this on them, neighbors in one go. */
  const fill = (land: Land) => {
    for (let row = firstRow; row <= lastRow; row++)
      for (let col = firstCol; col <= lastCol; col++) {
        if (landAt(scene, col, row) !== land) continue;
        const from = col;
        while (col < lastCol && landAt(scene, col + 1, row) === land) col++;
        ctx.fillRect(x(from), y(row), x(col + 1) - x(from), y(row + 1) - y(row));
      }
  };

  ctx.globalAlpha = ZONE_TINT;
  for (const zone of ZONES) {
    ctx.fillStyle = colors[zone];
    fill(zone);
  }
  ctx.globalAlpha = 1;

  ctx.fillStyle = colors.grid;
  for (let col = Math.max(1, firstCol); col <= lastCol; col++)
    ctx.fillRect(x(col), top, line, bottom - top);
  for (let row = Math.max(1, firstRow); row <= lastRow; row++)
    ctx.fillRect(left, y(row), right - left, line);

  ctx.fillStyle = colors.road;
  fill("road");
  if (view.scale >= DETAIL_FROM) {
    ctx.fillStyle = colors.lane;
    const [near, long, wide] = [0.1, 0.3, 0.05].map((part) => Math.max(1, Math.round(part * tile)));
    const joins = (col: number, row: number) =>
      col >= 0 &&
      row >= 0 &&
      col < city.width &&
      row < city.height &&
      landAt(scene, col, row) === "road";
    each("road", (col, row) => {
      const [l, t, r, b] = [x(col), y(row), x(col + 1), y(row + 1)];
      const [midX, midY] = [Math.round((l + r - wide!) / 2), Math.round((t + b - wide!) / 2)];
      if (joins(col - 1, row)) ctx.fillRect(l + near!, midY, long!, wide!);
      if (joins(col + 1, row)) ctx.fillRect(r - near! - long!, midY, long!, wide!);
      if (joins(col, row - 1)) ctx.fillRect(midX, t + near!, wide!, long!);
      if (joins(col, row + 1)) ctx.fillRect(midX, b - near! - long!, wide!, long!);
    });
  }

  // Each zone has its own shape, so color is never the only sign of it: in outline, then filled by its building.
  ctx.lineWidth = Math.max(line, Math.round(tile * 0.05));
  for (const zone of ZONES) {
    ctx.fillStyle = ctx.strokeStyle = colors[zone];
    const [outlines, buildings] = [new Path2D(), new Path2D()];
    each(zone, (col, row) => {
      const [midX, midY] = [(x(col) + line + x(col + 1)) / 2, (y(row) + line + y(row + 1)) / 2];
      const add = (path: Path2D, shape: number) => {
        const [wide, high] = SHAPES[zone][shape]!.map((part) => part * tile) as [number, number];
        if (zone === "homes") {
          path.moveTo(midX + wide / 2, midY);
          path.arc(midX, midY, wide / 2, 0, Math.PI * 2);
        } else path.rect(midX - wide / 2, midY - high / 2, wide, high);
      };
      const size = sizeAt(scene, col, row);
      if (size < FILLS_FROM) add(outlines, 0);
      if (size) add(buildings, size);
    });
    ctx.stroke(outlines);
    ctx.fill(buildings);
  }

  if (preview?.tool === "bulldoze") {
    const { area } = preview;
    ctx.fillStyle = ctx.strokeStyle = colors.danger;
    ctx.lineWidth = Math.max(line, Math.round(tile * 0.07));
    ctx.beginPath();
    for (let row = Math.max(firstRow, area.top); row <= Math.min(lastRow, area.bottom); row++)
      for (let col = Math.max(firstCol, area.left); col <= Math.min(lastCol, area.right); col++) {
        if (landAt(scene, col, row) === "empty") continue;
        const [l, t] = [x(col), y(row)];
        const [w, h] = [x(col + 1) - l, y(row + 1) - t];
        ctx.globalAlpha = GOING_TINT;
        ctx.fillRect(l, t, w, h);
        ctx.moveTo(l + w * 0.28, t + h * 0.28);
        ctx.lineTo(l + w * 0.72, t + h * 0.72);
        ctx.moveTo(l + w * 0.72, t + h * 0.28);
        ctx.lineTo(l + w * 0.28, t + h * 0.72);
      }
    ctx.globalAlpha = 1;
    ctx.stroke();
  }
}

export function drawMap(canvas: HTMLCanvasElement, scene: Scene) {
  const { city, view, pixels, density, colors, hover, selected, preview } = scene;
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

  const box = ({ col, row }: Tile) =>
    [x(col), y(row), x(col + 1) - x(col), y(row + 1) - y(row)] as const;
  if (preview?.begun) {
    const { left, top, right, bottom } = preview.area;
    const [l, t] = [x(left), y(top)];
    ctx.strokeStyle =
      preview.tool === "bulldoze" || preview.refused ? colors.danger : colors.highlight;
    ctx.lineWidth = line * 2;
    ctx.strokeRect(l - line, t - line, x(right + 1) - l + line * 2, y(bottom + 1) - t + line * 2);
  }
  if (hover) {
    ctx.fillStyle = colors.highlight;
    ctx.globalAlpha = 0.16;
    ctx.fillRect(...box(hover));
    ctx.globalAlpha = 1;
  }
  if (selected) {
    // Just outside the tile, so it never covers what is built there.
    const [l, t, w, h] = box(selected);
    ctx.strokeStyle = colors.highlight;
    ctx.lineWidth = line * 2;
    ctx.strokeRect(l - line, t - line, w + line * 2, h + line * 2);
  }
}
