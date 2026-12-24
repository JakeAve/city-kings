import type { City, Tile } from "./city";
import type { Size, View } from "./view";

const COLORS = {
  outside: "--color-bg",
  edge: "--color-border",
  land: "--color-map-land",
  grid: "--color-map-grid",
  highlight: "--color-highlight",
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
};

/** Below this many pixels a tile, grid lines would blur into a gray sheet. */
const GRID_FROM = 6;

export function drawMap(canvas: HTMLCanvasElement, scene: Scene) {
  const { city, view, pixels, density, colors, hover, selected } = scene;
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

  if (view.scale >= GRID_FROM) {
    ctx.fillStyle = colors.grid;
    const tile = view.scale * density;
    const firstCol = Math.max(1, Math.floor(-left / tile));
    const lastCol = Math.min(city.width - 1, Math.ceil((pixels.width - left) / tile));
    for (let col = firstCol; col <= lastCol; col++) ctx.fillRect(x(col), top, line, bottom - top);
    const firstRow = Math.max(1, Math.floor(-top / tile));
    const lastRow = Math.min(city.height - 1, Math.ceil((pixels.height - top) / tile));
    for (let row = firstRow; row <= lastRow; row++) ctx.fillRect(left, y(row), right - left, line);
  }

  const box = ({ col, row }: Tile) =>
    [x(col), y(row), x(col + 1) - x(col), y(row + 1) - y(row)] as const;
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
