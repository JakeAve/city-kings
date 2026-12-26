import { BRICK, type Design, LIMESTONE, SLATE, STONE } from "../lot";

const BLUE = "#4f8dff";

/** A brick station with a square corner tower and a blue lantern. */
export const police: Design = ({ add, flat, pool, car, cornice, lamp, tree }) => {
  flat(0, 0, 3, 3, "lot");
  flat(0, 2.82, 3, 0.18, "walk");

  add(0.2, 0.2, 2.6, 0.95, 0, 0.16, STONE);
  add(0.2, 0.2, 2.6, 0.95, 0.16, 0.72, BRICK, { floors: 2, busy: 1.5 });
  cornice(0.2, 0.2, 2.6, 0.95, 0.72);
  add(0.3, 0.3, 2.4, 0.75, 0.76, 1.0, SLATE, { hip: true });
  add(0.2, 1.22, 0.9, 0.68, 0, 0.4, BRICK, { bays: 2 });
  cornice(0.2, 1.22, 0.9, 0.68, 0.4);

  const cruiser = (x: number, y: number) => {
    add(x, y, 0.14, 0.27, 0, 0.07, "#e8e6df", { kind: "car" });
    add(x + 0.01, y + 0.07, 0.12, 0.12, 0.07, 0.115, "#2c3440", { kind: "car" });
    add(x + 0.025, y + 0.11, 0.09, 0.04, 0.115, 0.135, "#3f63c8", { kind: "car" });
  };
  for (let i = 0; i < 5; i++) cruiser(1.35 + i * 0.28, 1.4);
  for (let i = 0; i < 4; i++) cruiser(1.5 + i * 0.28, 2.2);
  car(2.65, 2.2);
  lamp(1.25, 2.75);
  lamp(2.85, 2.75);
  tree(2.8, 1.3);

  const [x, y, h] = [0.2, 1.98, 1.9];
  add(x, y, 0.85, 0.85, 0, 0.25, STONE, { door: true });
  add(x + 0.03, y + 0.03, 0.79, 0.79, 0.25, h, BRICK, { floors: 6, busy: 0.7, style: "tall" });
  cornice(x + 0.03, y + 0.03, 0.79, 0.79, h);
  add(x + 0.11, y + 0.11, 0.63, 0.63, h + 0.04, h + 0.46, "#33414d", { ring: true, glow: BLUE });
  cornice(x + 0.11, y + 0.11, 0.63, 0.63, h + 0.46, LIMESTONE);
  add(x + 0.08, y + 0.08, 0.69, 0.69, h + 0.5, h + 1.01, SLATE, { hip: true });
  pool(x + 0.42, y + 0.39, 1.7, BLUE, 0.7);
};
