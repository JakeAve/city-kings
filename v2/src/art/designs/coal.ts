import { BRICK, COPPERDARK, type Design, IRON, LIMESTONE, STONE, TINROOF } from "../lot";

const COAL = "#26252a";
const AMBER = "#ffb52e";

/** Four brick stacks in a row behind an amber turbine hall, and heaps of coal. */
export const coal: Design = ({ add, flat, pool }) => {
  flat(0, 0, 4, 4, "lot");
  flat(0.1, 3.0, 3.8, 0.9, "dirt");
  const amber = { glow: AMBER, lantern: AMBER };
  add(0.25, 1.45, 3.5, 1.35, 0, 0.95, LIMESTONE, { floors: 1, busy: 3, style: "tall", ...amber });
  add(0.22, 1.42, 3.56, 1.41, 0.95, 1.5, COPPERDARK, { ridge: 1.5 });
  add(0.6, 1.96, 2.8, 0.34, 1.5, 1.72, "#33414d", { ring: true, ...amber });
  add(0.55, 1.91, 2.9, 0.44, 1.72, 1.86, TINROOF, { ridge: 1.86 });
  for (const x of [0.9, 2.0, 3.1]) pool(x, 2.9, 1.2, AMBER, 0.7);
  for (let i = 0; i < 4; i++) {
    const [x, y, w, h] = [0.35 + i * 0.93, 0.4, 0.46, 2.4];
    add(x - 0.06, y - 0.06, w + 0.12, w + 0.12, 0, 0.3, STONE);
    add(x, y, w, w, 0.3, h - 0.3, BRICK, { round: true });
    add(x, y, w, w, h - 0.3, h - 0.14, "#33414d", { round: true });
    add(x - 0.04, y - 0.04, w + 0.08, w + 0.08, h - 0.14, h, LIMESTONE, { round: true });
    add(x + 0.05, y + 0.05, w - 0.1, w - 0.1, h, h + 0.04, IRON, { round: true });
  }
  add(0.3, 3.1, 1.0, 0.75, 0, 0.3, COAL, { hip: true });
  add(1.5, 3.15, 0.9, 0.7, 0, 0.25, COAL, { hip: true });
  add(2.6, 3.1, 1.1, 0.8, 0, 0.35, COAL, { hip: true });
};
