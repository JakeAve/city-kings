// Prints how a small town and the cities of several robots grow, and how long a tick takes.
// Run with `npx vpx scripts/measure-city.ts`. Takes about a minute, in 4 processes. Add a name, like `"careful, hard"`, to play
// only those cities.

// @ts-expect-error The repo has no types for Node, which only this script needs.
import { fork } from "node:child_process";
// @ts-expect-error The same.
import process from "node:process";
import { HEIGHT, MONTHS_IN_YEAR, TICKS_IN_STEP, TOP_LEVEL, WIDTH } from "../src/balance";
import { type City, type Difficulty, isZone, newCity } from "../src/sim/city";
import { type Disaster, strike } from "../src/sim/disasters";
import {
  CAREFUL,
  CARELESS,
  civic,
  describe,
  GREEDY,
  type Habits,
  pave,
  robot,
  run,
  smallTown,
  zone,
} from "../src/sim/robot";
import { makeLand } from "../src/sim/terrain";
import { tick, wake } from "../src/sim/tick";

type Job = {
  group: string;
  seed: number;
  years: number;
  habits: Habits;
  difficulty?: Difficulty;
  /** The disasters that always come, by year, in place of the usual dice. */
  strikes?: Record<number, Disaster>;
};
type Life = {
  people: number[];
  first: Record<string, number>;
  end: ReturnType<typeof describe>;
};

const PROCESSES = 4;
const MARKS = [2, 5, 10, 15, 25, 40, 55, 70];
const GOALS = [10_000, 50_000, 100_000];

const seeds = (count: number, job: Omit<Job, "seed">): Job[] =>
  Array.from({ length: count }, (_, n) => ({ ...job, seed: n + 1 }));
const TRIALS: Record<string, Habits> = {
  "all of it": {},
  "no parks": { parks: false },
  "no police": { police: false },
  "no fire stations": { fire: false },
  "no rail": { rail: false },
  "roads get 50%": { roads: 50 },
  "roads get 0%": { roads: 0 },
  "tax always 4%": { tax: 4 },
  "tax always 7%": { tax: 7 },
  "tax always 12%": { tax: 12 },
};
const strikes = { 8: "fire", 14: "fire", 20: "earthquake", 26: "fire", 32: "fire" } as const;
/** Only the groups that start with this are played, if it is given. */
const ONLY = process.argv[2] ?? "";
const JOBS: Job[] = [
  ...seeds(6, { group: "careful, easy", years: 70, habits: CAREFUL }),
  ...seeds(3, { group: "careful, medium", years: 70, habits: CAREFUL, difficulty: 1 }),
  ...seeds(4, { group: "careful, hard", years: 70, habits: CAREFUL, difficulty: 2 }),
  ...seeds(3, { group: "careless, easy", years: 40, habits: CARELESS }),
  ...seeds(3, { group: "greedy, easy", years: 40, habits: GREEDY }),
  ...Object.entries(TRIALS).flatMap(([group, change]) =>
    seeds(3, { group, years: 40, habits: { ...CAREFUL, ...change }, strikes }),
  ),
].filter((job) => job.group.startsWith(ONLY));

function live({ seed, years, habits, difficulty, strikes: due }: Job): Life {
  const city = newCity("Robot", seed, difficulty);
  makeLand(city);
  wake(city);
  if (due) city.disasters = false;
  const play = robot(city, habits);
  const people: number[] = [];
  const first: Life["first"] = {};
  for (let month = 1; month <= years * MONTHS_IN_YEAR; month++) {
    play(1);
    const year = month / MONTHS_IN_YEAR;
    if (due?.[year]) strike(city, due[year]);
    if (MARKS.includes(year)) people.push(city.people);
    for (const goal of GOALS) if (city.people >= goal) first[goal] ??= year;
    for (const [need, isNeeded] of Object.entries(city.needs)) if (isNeeded) first[need] ??= year;
  }
  return { people, first, end: describe(city) };
}

const mean = (all: number[]) => all.reduce((sum, n) => sum + n, 0) / (all.length || 1);
const round = (n: number) => Math.round(n * 10) / 10;

function showLives(lives: Map<Job, Life>) {
  const groups = [...new Set(JOBS.map((job) => job.group))].map(
    (group) => [group, JOBS.filter((job) => job.group === group)] as const,
  );
  const row = (all: Life[]) => {
    const at = (key: string) => {
      const years = all.map((life) => life.first[key]).filter((n) => n !== undefined);
      return years.length
        ? `${Math.round(mean(years))}${years.length < all.length ? ` (${years.length}/${all.length})` : ""}`
        : "-";
    };
    const end = (key: keyof Life["end"]) => Math.round(mean(all.map((l) => Number(l.end[key]))));
    return {
      ...Object.fromEntries(
        MARKS.slice(0, all[0]!.people.length).map((year, n) => [
          `y${year}`,
          Math.round(mean(all.map((l) => l.people[n]!))),
        ]),
      ),
      "10k": at("10000"),
      "50k": at("50000"),
      "100k": at("100000"),
      stadium: at("stadium"),
      seaport: at("seaport"),
      airport: at("airport"),
      funds: end("funds"),
      "empty %": end("empty %"),
      "2x2": end("2x2"),
      "3x3": end("3x3"),
      value: end("value"),
      crime: end("crime"),
      dirt: end("dirt"),
      cars: end("cars"),
      score: end("score"),
    };
  };
  const isTrial = (group: string) => group in TRIALS;
  for (const trials of [false, true]) {
    const shown = groups.filter(([group]) => isTrial(group) === trials);
    if (!shown.length) continue;
    console.log(
      trials
        ? "A careful robot without one thing, easy, 4 fires and an earthquake in 40 years"
        : "People by year, the year each size was reached, the year each big building was needed, and the end",
    );
    console.table(
      Object.fromEntries(
        shown.map(([group, jobs]) => [group, row(jobs.map((j) => lives.get(j)!))]),
      ),
    );
    if (!trials || ONLY)
      console.table(
        Object.fromEntries(
          shown.flatMap(([group, jobs]) =>
            jobs.map((job) => [`${group}, ${job.seed}`, lives.get(job)!.people]),
          ),
        ),
      );
  }
}

async function measureRobots() {
  const lives = new Map<Job, Life>();
  const waiting = JOBS.map((_, n) => n).sort((a, b) => JOBS[b]!.years - JOBS[a]!.years);
  const worker = () =>
    new Promise<void>((done, fail) => {
      const child = fork(process.argv[1]!, [ONLY, "worker"]);
      const next = () => {
        const n = waiting.shift();
        if (n === undefined) child.disconnect();
        else child.send(n);
      };
      child.on("message", ([n, life]: [number, Life]) => {
        lives.set(JOBS[n]!, life);
        next();
      });
      child.on("exit", (code: number | null) =>
        code ? fail(new Error(`A robot stopped: ${code}`)) : done(),
      );
      next();
    });
  await Promise.all(Array.from({ length: PROCESSES }, worker));
  showLives(new Map(JOBS.map((job) => [job, lives.get(job)!])));
}

/** The research's small town, against the figures it gives. */
function measureTowns() {
  const TOWNS = 20;
  const towns = Array.from({ length: TOWNS }, (_, seed) => smallTown({ seed: seed + 1 }));
  const each = (of: (city: City) => number) => round(mean(towns.map(of)));
  console.log(`The research's small town, the average of ${TOWNS}`);
  console.table(
    [1, 2, 3, 4, 5].map((year) => {
      for (const town of towns) run(town, MONTHS_IN_YEAR);
      return {
        year,
        homes: each((c) => c.count.homes),
        shops: each((c) => c.count.shops),
        works: each((c) => c.count.works),
        people: each((c) => c.people),
        demand: (["homes", "shops", "works"] as const)
          .map((z) => each((c) => c.demand[z]))
          .join(" / "),
        tax: each((c) => c.lastBudget!.tax),
        funds: each((c) => c.funds),
      };
    }),
  );
}

/** Every block of the map in use, and every lot full. */
function measureSpeed() {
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
  full.tiles.forEach((tile, i) => {
    if (isZone(tile)) full.level[i] = TOP_LEVEL;
  });
  wake(full);
  run(full, 1);
  const times = Array.from({ length: TICKS_IN_STEP * 200 }, () => {
    const start = performance.now();
    tick(full);
    return performance.now() - start;
  });
  console.log(
    `Full map, ${full.people} people:`,
    `average ${mean(times).toFixed(3)} ms a tick, worst ${Math.max(...times).toFixed(2)} ms`,
  );
}

if (process.argv[3] === "worker")
  process.on("message", (n: number) => process.send!([n, live(JOBS[n]!)]));
else {
  if (!ONLY) measureTowns();
  await measureRobots();
  if (!ONLY) measureSpeed();
}
