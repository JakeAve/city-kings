import { newCity, noBuildings, type City } from "./city";

const LANDS = {
  ".": "empty",
  "#": "road",
  H: "homes",
  S: "shops",
  W: "works",
  P: "park",
  C: "coal",
  L: "solar",
} as const;

/** A city for tests from rows of letters, as `map.kings` writes them. Always the same seed. */
export function cityOf(...rows: string[]): City {
  const [width, height] = [rows[0]!.length, rows.length];
  const tiles = rows
    .join("")
    .split("")
    .map((letter) => LANDS[letter as keyof typeof LANDS]);
  return { ...newCity("Test"), seed: 7, width, height, tiles, sizes: noBuildings(width, height) };
}

/**
 * A street grid with blocks of 6 by 6 lots, zoned in turn as `zones` says. `apart` puts the same blocks side by side
 * instead, with Works at one end and Shops between them and Homes.
 */
export function streets(size: number, zones: string, apart = false): City {
  const across = Math.ceil((size - 1) / 7);
  const blocks = Array.from(
    { length: across ** 2 },
    (_, at) => zones[(Math.floor(at / across) * 3 + (at % across)) % zones.length]!,
  );
  // Homes, Shops and Works happen to be in alphabetical order.
  const sorted = [...blocks].sort();
  const block = (row: number, col: number) => {
    const [down, over] = [Math.floor(row / 7), Math.floor(col / 7)];
    return apart ? sorted[over * across + down]! : blocks[down * across + over]!;
  };
  const line = (row: number) =>
    Array.from({ length: size }, (_, col) => (row % 7 && col % 7 ? block(row, col) : "#")).join("");
  return cityOf(...Array.from({ length: size }, (_, row) => line(row)));
}
