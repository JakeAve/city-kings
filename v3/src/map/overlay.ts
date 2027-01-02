import { HEIGHT, tileAt, Use, WIDTH } from "../sim";
import { type Circle, drawMarks, letterOf, type Mark } from "../page/draw";
import type { Shown } from "../page/host";
import type { Camera } from "./camera.svelte";
import { DENSITY, type Renderer } from "./renderer";

/** Screen pixels a tile from which each lot has its letter, and pixels a side from which a square has its name. */
const [LETTERS_FROM, NAMES_FROM] = [28, 36];
/** In pixels, and as a part of a tile. */
const TEXT = { most: 14, part: 0.5 };

/** Draws what goes over the city, flat on the ground, and words that always stand upright. */
export function drawOver(
  canvas: HTMLCanvasElement,
  camera: Camera,
  city: Shown,
  /** What stands there, or null if nothing does. */
  standing: Renderer | null,
  mark: Mark | null,
  chosen: number | null,
  circles: Circle[],
) {
  const { width, height, zoom } = camera;
  const density = Math.min(DENSITY, devicePixelRatio);
  const [across, down] = [Math.round(width * density), Math.round(height * density)];
  const on = canvas.getContext("2d")!;
  if (canvas.width !== across || canvas.height !== down)
    [canvas.width, canvas.height] = [across, down];
  on.setTransform(density, 0, 0, density, 0, 0);
  on.clearRect(0, 0, width, height);
  const isOn = (x: number, y: number) =>
    x > -zoom && y > -zoom && x < width + zoom && y < height + zoom;

  on.textAlign = "center";
  on.textBaseline = "middle";
  const size = Math.min(TEXT.most, zoom * TEXT.part);
  on.font = `${size}px "Lexend Variable", sans-serif`;
  if (zoom >= LETTERS_FROM) {
    const corners = [
      camera.groundAt(0, 0),
      camera.groundAt(width, 0),
      camera.groundAt(0, height),
      camera.groundAt(width, height),
    ];
    const [xs, ys] = [corners.map(([x]) => x), corners.map(([, y]) => y)];
    const right = Math.min(WIDTH, Math.ceil(Math.max(...xs)));
    const bottom = Math.min(HEIGHT, Math.ceil(Math.max(...ys)));
    for (let y = Math.max(0, Math.floor(Math.min(...ys))); y < bottom; y++)
      for (let x = Math.max(0, Math.floor(Math.min(...xs))); x < right; x++) {
        const i = tileAt(x, y);
        // A farm shows what it is, unless its crops are hidden.
        const letter = standing && city.use[i] === Use.Farm ? "" : letterOf(city, i);
        if (!letter) continue;
        const [px, py] = camera.screenAt(x + 0.5, y + 0.5);
        if (!isOn(px, py) || (standing?.tallAt(camera, px, py) ?? -1) >= 0) continue;
        on.fillStyle = city.use[i] === Use.Road ? "#fff" : "#000";
        on.fillText(letter, px, py);
      }
  }
  on.fillStyle = "#000";
  if (!camera.isFlat)
    for (const { name, x, y, across, down } of standing?.placed.plain ?? []) {
      const side = Math.max(across, down) * zoom;
      const [px, py] = camera.screenAt(x + across / 2, y + down / 2);
      if (side < NAMES_FROM || !isOn(px, py)) continue;
      const lines = name.split(" ");
      lines.forEach((word, n) =>
        on.fillText(word, px, py + (n - (lines.length - 1) / 2) * size, side),
      );
    }

  const [a, b, c, d, e, f] = camera.matrix;
  on.transform(a / zoom, b / zoom, c / zoom, d / zoom, e, f);
  drawMarks(on, city, zoom, mark, chosen, circles);
}
