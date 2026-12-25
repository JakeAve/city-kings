import { newCity, noBuildings, type City } from "./city";

const LANDS = { ".": "empty", "#": "road", H: "homes", S: "shops", W: "works" } as const;

/** A city for tests from rows of letters, as `map.kings` writes them. Always the same seed. */
export function cityOf(...rows: string[]): City {
  const [width, height] = [rows[0]!.length, rows.length];
  const tiles = rows
    .join("")
    .split("")
    .map((letter) => LANDS[letter as keyof typeof LANDS]);
  return { ...newCity("Test"), seed: 7, width, height, tiles, sizes: noBuildings(width, height) };
}

/** A street grid with blocks of 6 by 6 lots, zoned in turn as `zones` says. */
export function streets(size: number, zones: string): City {
  const block = (row: number, col: number) =>
    zones[(Math.floor(row / 7) * 3 + Math.floor(col / 7)) % zones.length]!;
  const line = (row: number) =>
    Array.from({ length: size }, (_, col) => (row % 7 && col % 7 ? block(row, col) : "#")).join("");
  return cityOf(...Array.from({ length: size }, (_, row) => line(row)));
}
