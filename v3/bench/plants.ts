// Which power plant is the best choice where: the same town with each kind of plant, played for ten years.
//   npx vpx v3/bench/plants.ts                               all places, 3 seeds
//   ... places=hamlet,river seeds=1 buildings.gas.price=2000    fewer, and other numbers of RULES

// @ts-expect-error The repo has no types for Node, which only scripts need.
import process from "node:process";
import { withChanges } from "../src/sim/index";
import { onAllCores } from "./cores";
import { type Tries, withTries } from "./grow";
import { counts, type Job, PLACES, PLANTS, type Result } from "./places";
import { compare } from "./table";

/** The best plant lets the town grow to at least this part of the most people any plant gives. */
const ENOUGH = 0.95;

async function main() {
  const args: string[] = process.argv.slice(2);
  const option = (name: string) =>
    args.find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1);
  const seeds = Number(option("seeds") ?? 3);
  const wanted = option("places")?.split(",") ?? PLACES.map(({ id }) => id);
  const tries: Tries = {};
  for (const arg of args.filter((each) => each.includes("."))) {
    const [path, value] = arg.split("=");
    tries[path!] = Number(value);
  }
  const { power } = withChanges(withTries({}, tries));
  const makes = { ...power.makes, waste: power.waste.most, biogas: power.biogas.most };
  const places = PLACES.filter(({ id }) => wanted.includes(id));
  const jobs = places.flatMap((place) =>
    PLANTS.flatMap((plant) =>
      counts(place, plant, makes).flatMap((count) =>
        Array.from({ length: seeds }, (_, n): Job => ({
          place: place.id,
          plant,
          count,
          seed: n + 1,
          tries,
        })),
      ),
    ),
  );
  // The big places are last in the list, so they start first.
  const done = await onAllCores<Job, Result | null>(
    new URL("./places-worker.ts", import.meta.url),
    jobs.toReversed(),
  );
  done.reverse();
  for (const { id, best } of places) {
    const rows = jobs.flatMap((job, n) => {
      if (job.place !== id || job.seed !== 1) return [];
      const all = done.slice(n, n + seeds).filter((each) => each !== null);
      if (all.length < seeds) return [];
      const mean = (of: (each: Result) => number) =>
        Math.round(all.reduce((sum, each) => sum + of(each), 0) / seeds);
      return {
        all: all.map((each) => each.money),
        plants: `${job.count} ${job.plant}`,
        money: mean((each) => each.money),
        people: mean((each) => each.people),
        power: `${mean((each) => each.uses)} of ${mean((each) => each.makes)}`,
        waiting: mean((each) => each.waiting),
      };
    });
    // A plant that keeps the town small is no answer, however cheap.
    const most = Math.max(...rows.map((row) => row.people));
    const isEnough = (row: { people: number }) => row.people >= most * ENOUGH;
    rows.sort((a, b) => Number(isEnough(b)) - Number(isEnough(a)) || b.money - a.money);
    const won = rows[0]?.plants.endsWith(best);
    console.log(`\n${id}: ${best} should be best${won ? "" : ", and ISN'T"}`);
    const rival = rows.find((row) => !row.plants.endsWith(best));
    if (won && rival) {
      const { by, sure } = compare(rows[0]!.all, rival.all);
      console.log(
        `  $${Math.round(by)} more than ${rival.plants}: ${sure ? "sure" : "can be chance"}`,
      );
    }
    for (const row of rows)
      console.log(
        `  ${row.plants.padEnd(11)} $${String(row.money).padStart(7)}  ${String(row.people).padStart(6)} people  ${row.power} used, ${row.waiting} lots wait${isEnough(row) ? "" : "  (too small)"}`,
      );
  }
}

await main();
