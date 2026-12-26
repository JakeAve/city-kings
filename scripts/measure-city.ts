// Prints how a small town and a robot's cities grow, and how long a tick takes.
// Run with `npx vpx scripts/measure-city.ts`. Takes about half a minute.

import { HEIGHT, TOP_LEVEL, WIDTH } from "../src/balance";
import { type City, isZone, newCity } from "../src/sim/city";
import { averages } from "../src/sim/fields";
import { civic, describe, pave, robot, run, smallTown, zone } from "../src/sim/robot";
import { tick, wake } from "../src/sim/tick";

const [TOWNS, YEAR] = [20, 12];
const round = (n: number) => Math.round(n * 10) / 10;

const towns = Array.from({ length: TOWNS }, (_, seed) => smallTown({ seed: seed + 1 }));
const mean = (of: (city: City) => number) =>
  round(towns.reduce((sum, t) => sum + of(t), 0) / TOWNS);
const rows = [1, 2, 3, 4, 5].map((year) => {
  for (const town of towns) run(town, YEAR);
  return {
    year,
    homes: mean((c) => c.count.homes),
    shops: mean((c) => c.count.shops),
    works: mean((c) => c.count.works),
    people: mean((c) => c.people),
    demand: (["homes", "shops", "works"] as const).map((z) => mean((c) => c.demand[z])).join(" / "),
    tax: mean((c) => c.lastBudget!.tax),
    funds: mean((c) => c.funds),
  };
});
console.log(`The research's small town, the average of ${TOWNS}`);
console.table(rows);

for (const rail of [false, true]) {
  const city = newCity("Robot", 1);
  city.disasters = false;
  wake(city);
  const play = robot(city, { rail });
  const years = [5, 20, 25, 50].map((more) => {
    play(more * YEAR);
    const { landValue, crime, pollution, traffic } = averages(city);
    const figures = { value: landValue, crime, pollution, traffic };
    return {
      ...describe(city),
      ...Object.fromEntries(Object.entries(figures).map(([k, n]) => [k, round(n)])),
    };
  });
  console.log(
    rail ? "A robot's city, with rail on every second street" : "A robot's city, with roads only",
  );
  console.table(years);
}

// Every block of the map in use, and every lot full.
const full = newCity("Full", 1);
full.funds = 1e9;
const uses = ["homes", "homes", "shops", "homes", "works", "homes", "shops", "homes"] as const;
for (let y = 0; y < Math.floor((HEIGHT - 1) / 7); y++)
  for (let x = 0; x < Math.floor((WIDTH - 1) / 7); x++) {
    pave(full, [x, y]);
    const use = uses[(x + y * 3) % (uses.length + 1)];
    if (use) zone(full, [x, y], use);
    else civic(full, [x, y], y % 2 ? ["nuclear"] : ["police", "fire"]);
  }
for (let i = 0; i < full.tiles.length; i++) if (isZone(full.tiles[i]!)) full.level[i] = TOP_LEVEL;
wake(full);
run(full, 1);
const times = Array.from({ length: 768 * 4 }, () => {
  const start = performance.now();
  tick(full);
  return performance.now() - start;
});
console.log(
  `Full map, ${full.people} people:`,
  `average ${(times.reduce((sum, n) => sum + n, 0) / times.length).toFixed(3)} ms a tick, worst ${Math.max(...times).toFixed(2)} ms`,
);
