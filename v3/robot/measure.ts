// Lets every robot play on several maps, on all cores, and prints how it went. About two minutes for 6 maps of 15 years.
//   npx vpx v3/robot/measure.ts [robot ...] [--years 15] [--seeds 6] [--rules '{"money":{"start":10000}}'] [--save folder]
// `--save` writes each city as a file the page can open, and its game as a list of actions for `replay`.

// @ts-expect-error The repo has no types for Node, which only scripts need.
import { mkdirSync, writeFileSync } from "node:fs";
// @ts-expect-error The same.
import { parseArgs } from "node:util";
import { onAllCores } from "../bench/cores";
import { type RuleChanges, withChanges } from "../src/sim";
import { type RobotName, ROBOTS } from "./habits";
import { GOALS, type Job, type Life, MONTHS_A_YEAR } from "./play";

interface Options {
  positionals: string[];
  values: { years: string; seeds: string; rules?: string; save?: string };
}
const { positionals, values }: Options = parseArgs({
  allowPositionals: true,
  options: {
    years: { type: "string", default: "15" },
    seeds: { type: "string", default: "6" },
    rules: { type: "string" },
    save: { type: "string" },
  },
});
const [years, seeds] = [Number(values.years), Number(values.seeds)];
if (!(Number.isInteger(years) && years > 0 && Number.isInteger(seeds) && seeds > 0))
  throw new Error("--years and --seeds are whole numbers from 1");
const unknown = positionals.find((name) => !Object.hasOwn(ROBOTS, name));
if (unknown) throw new Error(`No robot is called ${unknown}: ${Object.keys(ROBOTS).join(", ")}`);
const names = (positionals.length ? positionals : Object.keys(ROBOTS)) as RobotName[];
const rules = values.rules ? (JSON.parse(values.rules) as RuleChanges) : undefined;
if (rules) withChanges(rules);

const jobs: Job[] = Array.from({ length: seeds }, (_, n) => n + 1).flatMap((seed) =>
  names.map((robot) => ({ robot, seed, years, ...(rules && { rules }), keep: !!values.save })),
);
const lives = await onAllCores<Job, Life>(new URL("./worker.ts", import.meta.url), jobs);

if (values.save) {
  mkdirSync(values.save, { recursive: true });
  lives.forEach(({ city, game }, n) => {
    const name = `${values.save}/${jobs[n]!.robot} ${jobs[n]!.seed}`;
    writeFileSync(`${name}.city3`, city);
    writeFileSync(`${name}.game.json`, JSON.stringify(game));
  });
}

const mean = (all: number[]) => all.reduce((sum, n) => sum + n, 0) / (all.length || 1);
const shortest = (n: number) =>
  Math.abs(n) >= 1_000 ? `${(n / 1_000).toFixed(1)}k` : `${Math.round(n)}`;
/** The mean of the maps where it happened, in years, and how many those were. */
function when(months: (number | null)[]): string {
  const known = months.filter((n) => n !== null);
  if (!known.length) return "-";
  const year = (mean(known) / MONTHS_A_YEAR).toFixed(1);
  return known.length === months.length ? year : `${year} (${known.length}/${months.length})`;
}
const of = (name: RobotName) => lives.filter((_, n) => jobs[n]!.robot === name);
const table = (row: (all: Life[]) => Record<string, string>) =>
  console.table(Object.fromEntries(names.map((name) => [name, row(of(name))])));

console.log(`People by year, with the least and most at the end. ${seeds} maps, ${years} years.`);
const marks = [1, 2, 3, 5, 10, 15, 20, 30, 40].filter((year) => year < years);
table((all) => {
  const last = all.map((life) => life.years[years]!.people);
  return {
    ...Object.fromEntries(
      marks.map((year) => [`y${year}`, shortest(mean(all.map((l) => l.years[year]!.people)))]),
    ),
    [`y${years}`]: shortest(mean(last)),
    least: shortest(Math.min(...last)),
    most: shortest(Math.max(...last)),
  };
});

console.log("The year it reached each size, had no money, and earned money from then on.");
table((all) => ({
  ...Object.fromEntries(
    GOALS.map((goal, n) => [shortest(goal), when(all.map((l) => l.goals[n]!))]),
  ),
  broke: when(all.map((l) => l.broke)),
  earns: when(all.map((l) => l.earns)),
  "least money": shortest(mean(all.map((l) => l.poorest.funds))),
  "in year": when(all.map((l) => l.poorest.month)),
}));

console.log("What it did in a month, % of months. And the last year: $ a month, and incomes in %.");
table((all) => {
  const share = (parts: Record<string, number>[], key: string) =>
    `${Math.round(mean(parts.map((each) => (100 * each[key]!) / (mean(Object.values(each)) * Object.keys(each).length || 1))))}`;
  const [months, incomes] = [all.map((l) => l.months), all.map((l) => l.incomes)];
  return {
    ...Object.fromEntries(
      Object.keys(months[0]!).map((outcome) => [outcome, share(months, outcome)]),
    ),
    brings: shortest(mean(all.map((l) => Object.values(l.budget.brings).reduce((a, b) => a + b)))),
    costs: shortest(mean(all.map((l) => Object.values(l.budget.costs).reduce((a, b) => a + b)))),
    net: shortest(mean(all.map((l) => l.budget.net))),
    "low/middle/high": ["low", "middle", "high"].map((who) => share(incomes, who)).join("/"),
    jobless: `${Math.round(100 * mean(all.map((l) => l.years[years]!.jobless)))}%`,
  };
});

console.log("What the last year's budget costs, $ a month.");
table((all) =>
  Object.fromEntries(
    Object.keys(all[0]!.budget.costs).map((line) => [
      line,
      shortest(mean(all.map((l) => l.budget.costs[line as keyof Life["budget"]["costs"]]))),
    ]),
  ),
);

console.log("What holds lots back first in the last year, % of all lots.");
const needs = [...new Set(lives.flatMap((l) => Object.keys(l.years[years]!.heldBack)))];
table((all) =>
  Object.fromEntries(
    needs.map((need) => [
      need,
      `${Math.round(
        mean(
          all.map(({ years: each }) => {
            const { heldBack } = each[years]!;
            const lots = Object.values(heldBack).reduce((sum, n) => sum + n, 0);
            return (100 * (heldBack[need] ?? 0)) / Math.max(1, lots);
          }),
        ),
      )}`,
    ]),
  ),
);
