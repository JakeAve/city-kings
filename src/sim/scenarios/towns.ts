// The streets and buildings of each scenario's town, drawn over the land its seed makes.
// Zones go down in order: what is there first stays.

import type { Draft } from "./draft";

/** One street of farm supplies and front porches, and a bridge to the fields. */
export function drowsyHollow({ middle, road, wire, zone, parks, civic }: Draft) {
  middle([61, 55], 26);
  road([32, 55], [84, 55]);
  road([57, 47], [57, 64]);
  road([66, 49], [66, 62], [57, 62]);
  road([34, 48], [34, 63], [27, 63]);
  road([66, 49], [80, 49], [80, 55]);
  civic("coal", [86, 53]);
  wire([56, 57], [35, 57]);
  wire([82, 54], [86, 54]);
  civic("church", [58, 51]);
  parks([61, 51, 63, 53]);
  zone("shops", [55, 53, 70, 57], 1.6, { reach: 2 });
  zone("works", [72, 50, 84, 58], 1.8);
  zone("homes", [53, 46, 71, 65], 1.5, { empty: 0.12, reach: 2 });
  middle([34, 56], 14);
  zone("homes", [29, 48, 38, 63], 1.2, { empty: 0.2, reach: 2 });
}

/** Three streets climb the hill in steps, with the pit and its railway above them. */
export function shaleRidge({ middle, road, rail, slope, zone, parks, civic }: Draft) {
  middle([52, 28], 38);
  const [low, center, high] = [
    slope([22, 48], [70, 30], 6),
    slope([20, 41], [68, 23], 6),
    slope([24, 32], [66, 16], 6),
  ];
  for (const street of [low, center, high]) road(...street);
  for (const [x, top, bottom] of [
    [31, 28, 47],
    [47, 23, 41],
    [63, 16, 35],
  ] as const)
    road([x, top], [x, bottom]);
  rail([0, 10], [82, 10], [82, 34]);
  road([66, 16], [78, 16], [78, 30], [70, 30]);
  road([47, 23], [47, 14]);
  civic("coal", [84, 14]);
  civic("coal", [84, 19]);
  civic("fire", [48, 26]);
  civic("church", [43, 25]);
  civic("hospital", [59, 26]);
  parks([44, 33, 46, 36], [32, 40, 34, 41]);
  zone("works", [62, 7, 88, 28], 2.7);
  zone("works", [40, 7, 61, 15], 2.1);
  zone("shops", [40, 24, 58, 40], 3.6, { reach: 1 });
  zone("homes", [36, 14, 77, 42], 2.4);
  zone("homes", [16, 26, 35, 52], 1.8, { empty: 0.1 });
}

/** Where two rivers meet, with a quarter on each bank and a bridge between every two. */
export function threeWeirs({ middle, road, wire, zone, parks, civic }: Draft) {
  middle([72, 54], 50);
  road([22, 48], [98, 48]);
  road([62, 40], [62, 70]);
  road([62, 58], [98, 58]);
  road([62, 68], [92, 68]);
  road([74, 42], [74, 76]);
  road([86, 42], [86, 74]);
  road([98, 48], [98, 58]);
  road([30, 38], [30, 90]);
  road([40, 40], [40, 55]);
  road([22, 41], [40, 41]);
  road([10, 74], [38, 74]);
  road([14, 84], [36, 84]);
  road([18, 74], [18, 84]);
  road([36, 74], [36, 84]);
  wire([61, 50], [46, 50]);
  wire([32, 49], [32, 69]);
  civic("coal", [100, 60]);
  wire([97, 61], [100, 61]);
  civic("coal", [100, 66]);
  wire([101, 64], [101, 66]);
  civic("stadium", [87, 43]);
  civic("police", [75, 54]);
  civic("fire", [31, 75]);
  civic("hospital", [71, 59]);
  civic("church", [27, 44]);
  parks([63, 45, 66, 47], [31, 70, 34, 73], [36, 51, 39, 54]);
  zone("shops", [61, 47, 80, 59], 3.8, { reach: 1 });
  zone("shops", [27, 47, 44, 49], 2.8, { reach: 1 });
  zone("works", [87, 57, 99, 72], 3.8);
  zone("works", [70, 69, 86, 77], 3.4);
  zone("homes", [60, 40, 98, 68], 2.5);
  zone("homes", [20, 38, 48, 56], 2.0);
  middle([28, 78], 22);
  zone("shops", [26, 73, 36, 76], 2.4, { reach: 1 });
  zone("homes", [10, 68, 41, 88], 1.7, { empty: 0.1 });
}

/** Three rings and eight spokes. Every spoke leads to the hub, and so does everyone. */
export function cartwheel({ middle, road, slope, zone, parks, civic, wire }: Draft) {
  // Smoke stays on the far side of the river.
  middle([38, 58], 26);
  road([28, 58], [83, 58]);
  zone("works", [28, 54, 48, 62], 3.8);
  middle([88, 58], 30);
  const [x, y] = [88, 58];
  // A ring is four straight sides, and four corners that step round.
  const ring = (far: number, flat: number, treads: number) => {
    const quarter = [
      [flat, -far],
      [far, -flat],
      [far, flat],
      [flat, far],
      [-flat, far],
      [-far, flat],
      [-far, -flat],
      [-flat, -far],
    ] as const;
    quarter.forEach(([ax, ay], n) => {
      const [bx, by] = quarter[(n + 1) % quarter.length]!;
      road(...slope([x + ax, y + ay], [x + bx, y + by], n % 2 ? 1 : treads));
    });
  };
  ring(5, 3, 1);
  ring(14, 7, 3);
  ring(24, 11, 5);
  road([x, 30], [x, y - 5]);
  road([x, y + 5], [x, 88]);
  road([x + 5, y], [117, y]);
  for (const [dx, dy] of [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ] as const)
    road(...slope([x + dx * 4, y + dy * 5], [x + dx * 19, y + dy * 17], 6));
  civic("church", [87, 57]);
  parks([84, 54, 92, 62]);
  civic("stadium", [97, 60]);
  civic("police", [92, 47]);
  civic("fire", [82, 67]);
  civic("hospital", [74, 54]);
  civic("coal", [40, 51]);
  civic("coal", [36, 51]);
  civic("coal", [32, 51]);
  wire([44, 60], [62, 60]);
  zone("shops", [76, 46, 100, 70], 4, { reach: 1 });
  zone("works", [104, 36, 118, 62], 3.7);
  zone("homes", [75, 45, 101, 71], 3.0, { empty: 0.03 });
  zone("homes", [60, 30, 117, 90], 1.8);
}

/** Docks and smoke all along the bay, and the town packed in behind them. */
export function portBarbel({ middle, road, rail, wire, zone, parks, civic }: Draft) {
  middle([66, 68], 40);
  road([20, 60], [44, 60], [44, 66], [54, 66], [54, 72], [74, 72], [74, 97]);
  road([44, 66], [104, 66]);
  road([88, 62], [88, 94]);
  road([98, 66], [98, 88], [74, 88]);
  road([74, 80], [98, 80]);
  road([44, 60], [44, 49], [24, 49]);
  road([58, 60], [58, 72]);
  road([44, 60], [68, 60], [68, 72]);
  road([34, 49], [34, 60]);
  rail([119, 74], [92, 74], [92, 98]);
  civic("seaport", [68, 84]);
  civic("coal", [94, 90]);
  civic("coal", [100, 90]);
  wire([98, 91], [100, 91]);
  civic("police", [75, 67]);
  civic("fire", [80, 77]);
  civic("hospital", [62, 61]);
  civic("church", [54, 61]);
  civic("stadium", [100, 67]);
  parks([45, 61, 48, 63], [89, 69, 91, 71]);
  zone("works", [68, 73, 80, 98], 3.9);
  zone("works", [44, 73, 67, 79], 3.7);
  zone("works", [89, 73, 97, 98], 3.7);
  zone("shops", [56, 59, 90, 68], 3.8, { reach: 1 });
  zone("homes", [45, 57, 104, 89], 2.7);
  zone("homes", [16, 46, 44, 63], 1.8, { empty: 0.1 });
}

/** Mills by the river and row after row of narrow streets. The other bank is where the owners live. */
export function boltham({ middle, road, rail, wire, slope, zone, parks, civic }: Draft) {
  middle([40, 72], 34);
  for (const y of [64, 69, 74, 79, 84]) road([16, y], [48, y]);
  for (const x of [16, 32, 48]) road([x, 64], [x, 84]);
  road([48, 64], [48, 46], [30, 46]);
  road([48, 60], [84, 60]);
  road(...slope([48, 84], [58, 92], 2));
  road([70, 60], [70, 76], [86, 76], [86, 60], [84, 60]);
  rail([0, 89], [47, 89]);
  rail([42, 40], [42, 62]);
  civic("coal", [36, 50]);
  wire([40, 52], [43, 52]);
  wire([35, 50], [35, 50]);
  wire([37, 54], [37, 54]);
  wire([49, 61], [66, 61]);
  civic("coal", [36, 55]);
  civic("coal", [31, 48]);
  civic("church", [33, 70]);
  civic("hospital", [71, 65]);
  civic("fire", [28, 75]);
  parks([73, 63, 80, 65], [80, 70, 83, 73]);
  zone("works", [43, 44, 52, 63], 3.4);
  zone("works", [49, 63, 60, 92], 3.2);
  zone("works", [22, 85, 47, 92], 2.6);
  zone("shops", [29, 63, 35, 85], 3.6, { reach: 1 });
  zone("homes", [13, 61, 47, 84], 3.1, { empty: 0.03 });
  middle([72, 64], 22);
  zone("shops", [66, 59, 74, 62], 3, { reach: 1 });
  zone("homes", [66, 57, 89, 79], 1.6, { reach: 2 });
}

/** A planned town of loops and lawns along the lake, all of it run from one plant. */
export function everlight({ middle, road, wire, zone, parks, civic }: Draft) {
  middle([90, 74], 32);
  const loop = (x0: number, y0: number, x1: number, y1: number) => {
    road(
      [x0, y0 + 2],
      [x0 + 2, y0 + 2],
      [x0 + 2, y0],
      [x1 - 2, y0],
      [x1 - 2, y0 + 2],
      [x1, y0 + 2],
    );
    road([x1, y0 + 2], [x1, y1 - 2], [x1 - 2, y1 - 2], [x1 - 2, y1], [x0 + 2, y1]);
    road([x0 + 2, y1], [x0 + 2, y1 - 2], [x0, y1 - 2], [x0, y0 + 2]);
  };
  road([60, 77], [116, 77]);
  road([90, 42], [90, 95]);
  loop(74, 63, 86, 73);
  loop(94, 63, 107, 73);
  loop(74, 81, 86, 92);
  loop(94, 81, 107, 92);
  loop(98, 45, 110, 58);
  for (const x of [80, 100]) road([x, 73], [x, 81]);
  for (const y of [68, 86]) road([86, y], [94, y]);
  road([90, 51], [98, 51]);
  road([103, 58], [103, 63]);
  civic("nuclear", [64, 72]);
  wire([68, 73], [72, 73], [72, 70], [73, 70]);
  civic("stadium", [98, 66]);
  civic("police", [79, 66]);
  civic("fire", [99, 84]);
  civic("hospital", [79, 85]);
  civic("church", [103, 50]);
  parks(
    [76, 65, 84, 71],
    [96, 65, 105, 71],
    [76, 83, 84, 90],
    [96, 83, 105, 90],
    [100, 47, 108, 56],
  );
  zone("shops", [86, 74, 98, 80], 4, { reach: 2 });
  zone("works", [108, 74, 118, 82], 4.2);
  zone("works", [87, 41, 93, 50], 4.2, { reach: 2 });
  zone("shops", [88, 62, 92, 92], 4, { reach: 1 });
  zone("homes", [71, 42, 111, 95], 1.7);
}

/** Avenues for a hundred thousand people. A few thousand came. */
export function pennywhistle({ middle, road, zone, parks, civic, wire }: Draft) {
  middle([50, 80], 48);
  for (const y of [77, 85, 93]) road([14, y], [108, y]);
  for (let x = 14; x <= 108; x += 10) road([x, 77], [x, 93]);
  road([44, 77], [44, 54]);
  road([26, 56], [44, 56]);
  road([34, 56], [34, 63], [44, 63]);
  civic("stadium", [65, 79]);
  civic("coal", [95, 87]);
  civic("coal", [99, 87]);
  for (const x of [55, 85]) {
    civic("police", [x, 82]);
    civic("fire", [x, 86]);
  }
  civic("police", [35, 57]);
  civic("fire", [25, 78]);
  civic("church", [40, 57]);
  wire([46, 66], [46, 76]);
  parks([75, 78, 83, 84]);
  zone("shops", [40, 76, 66, 86], 2.6, { reach: 1, empty: 0.5 });
  zone("works", [85, 78, 108, 92], 2.6, { empty: 0.55 });
  zone("homes", [24, 53, 46, 66], 1.7, { empty: 0.15 });
  zone("homes", [35, 78, 74, 92], 1.4, { empty: 0.45 });
  zone("homes", [15, 78, 34, 84], 1.2, { empty: 0.8 });
}
