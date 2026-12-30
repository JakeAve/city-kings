const HELP = `Grows every kind of city on the real rules and prints how each one lives.

  npx vpx v3/bench/bench.ts                        all cities, 6 seeds
  ... cities=farms,everyday seeds=2                a quick look
  ... crime.base=20,30                             tries numbers of RULES and shows what they change
  ... crime.base=30 growth.needs.shops=0/5/20/50/70/90   both at once; a list has slashes
  ... against=origin/main                          compares your files with a commit (its result is made once, then kept)
  ... save=now.json, and later against=now.json    the same with a file
  ... city=my-city.city3                           a city saved from the page. It keeps its own taxes
  ... density=light, taxes=7/9/13/9/9/9              the same cities on other land, or with taxes for low/middle/high/Retail/Office/Works
  ... counting=alike counting.from=0/0/1e9         do two ways of counting agree? How far each number is off, beside other dice
  ... show=riders.train,heldBack.jobs              more numbers of report()`;

// @ts-expect-error The repo has no types for Node, which only scripts need.
import { execFileSync } from "node:child_process";
// @ts-expect-error The same.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
// @ts-expect-error The same.
import { tmpdir } from "node:os";
// @ts-expect-error The same.
import { basename, join } from "node:path";
// @ts-expect-error The same.
import process from "node:process";
import { DENSITIES, type Density, RULES, type Taxes, unpack, withChanges } from "../src/sim/index";
import { CITIES } from "./cities";
import { onAllCores } from "./cores";
import { type Job, type Row, type Tries, withTries } from "./grow";
import { agreement, table } from "./table";

interface Saved {
  seeds: number;
  rows: Row[];
}
const OPTIONS = [
  "cities",
  "seeds",
  "against",
  "save",
  "city",
  "show",
  "density",
  "taxes",
  "counting",
];
const list = (text: string | undefined) => [...new Set(text?.split(",").filter(Boolean))];

function read(args: readonly string[]) {
  const options: Record<string, string> = {};
  let tries: Tries[] = [{}];
  for (const arg of args) {
    const at = arg.indexOf("=");
    const [key, value] = [arg.slice(0, at), arg.slice(at + 1)];
    if (at < 1 || !value || !(key.includes(".") || OPTIONS.includes(key)))
      throw new Error(`What is "${arg}"?\n\n${HELP}`);
    if (!key.includes(".")) {
      options[key] = value;
      continue;
    }
    const values = list(value).map((each) =>
      each.includes("/") ? each.split("/").map(Number) : Number(each),
    );
    // Every value with every value of the other rules.
    tries = tries.flatMap((one) => values.map((n) => ({ ...one, [key]: n })));
  }
  for (const one of tries) withChanges(withTries({}, one));
  const seeds = Number(options.seeds ?? 6);
  if (!Number.isInteger(seeds) || seeds < 1) throw new Error("seeds is a whole number from 1");
  const known = CITIES.map(({ id }) => id);
  const cities = options.cities ? list(options.cities) : options.city ? [] : known;
  const wrong = cities.find((id) => !known.includes(id));
  if (wrong) throw new Error(`There is no city "${wrong}". There are: ${known.join(", ")}`);
  const { density, taxes } = options;
  if (density && !DENSITIES.includes(density as Density))
    throw new Error(`density is one of ${DENSITIES.join(", ")}`);
  const rates = taxes?.split("/").map(Number);
  if (rates && (rates.length !== 6 || !rates.every((n) => n >= 0 && n <= RULES.money.mostTax)))
    throw new Error("taxes has six numbers, such as 7/9/13/9/9/9");
  if (options.counting && options.counting !== "alike") throw new Error("Write counting=alike");
  const [low, middle, high, shops, offices, works] = rates ?? [];
  const choices = {
    ...(density && { density: density as Density }),
    ...(options.counting && { traffic: true }),
    ...(rates && { taxes: { low, middle, high, shops, offices, works } as Taxes }),
  };
  return { options, choices, cities, seeds, tries: tries.filter((one) => Object.keys(one).length) };
}

/** The result of a file, or of a commit: then that commit's own bench grows its cities, once. */
async function savedResult(from: string, cities: readonly string[], seeds: number): Promise<Saved> {
  if (existsSync(from)) return JSON.parse(readFileSync(from, "utf8"));
  const git = (...args: string[]): string =>
    execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  let commit: string;
  try {
    commit = git("rev-parse", "--verify", "--end-of-options", `${from}^{commit}`);
  } catch {
    throw new Error(`against=${from} is no file and no commit`);
  }
  console.log(`Against ${git("log", "-1", "--format=%h %s", commit)}`);
  const folder = join(tmpdir(), "city-kings-bench", commit);
  const file = join(folder, `${seeds}-${cities.join("-")}.json`);
  if (!existsSync(file)) {
    mkdirSync(folder, { recursive: true });
    const archive = join(folder, "code.tar");
    const root = git("rev-parse", "--show-toplevel");
    try {
      git("-C", root, "archive", `--output=${archive}`, commit, "v3/src", "v3/bench");
    } catch {
      throw new Error(`There is no bench in ${from} yet`);
    }
    execFileSync("tar", ["-xf", archive, "-C", folder]);
    // Your files may have a city that the commit doesn't know yet.
    const theirs: { CITIES: { id: string }[] } = await import(join(folder, "v3/bench/cities.ts"));
    const both = cities.filter((id) => theirs.CITIES.some((each) => each.id === id));
    if (!both.length) throw new Error(`${from} has none of these cities`);
    const args = [`cities=${both.join(",")}`, `seeds=${seeds}`, `save=${file}`];
    const script = join(folder, "v3/bench/bench.ts");
    execFileSync(process.execPath, [...process.execArgv, script, ...args], {
      stdio: ["ignore", "ignore", "inherit"],
    });
  }
  return JSON.parse(readFileSync(file, "utf8"));
}

async function main() {
  const { options, choices, cities, seeds, tries } = read(process.argv.slice(2));
  const { against, save, city } = options;
  if (city && against && !existsSync(against))
    throw new Error("A saved city can only be compared with a saved result: against=file.json");
  if (save && tries.length)
    throw new Error("save= keeps only the rules as they are, so use it without numbers to try");
  // A damaged file stops here, before any work.
  const text: string | undefined = city && readFileSync(city, "utf8");
  if (text) unpack(text);
  const saved = against ? await savedResult(against, cities, seeds) : null;
  if (saved && saved.seeds !== seeds)
    throw new Error(`${against} has ${saved.seeds} seeds, so run this with seeds=${saved.seeds}`);

  const starts = cities.map((id): Pick<Job, "id" | "text"> => ({ id }));
  if (city) starts.push({ id: basename(city), text });
  // The big cities are last in the list and take longest, so they start first.
  const jobs = [{}, ...tries].flatMap((each) =>
    starts.flatMap((start) =>
      Array.from({ length: seeds }, (_, n): Job => ({
        ...start,
        ...choices,
        seed: n + 1,
        tries: each,
      })),
    ),
  );
  const order = jobs
    .map((job, n) => ({ n, big: starts.findIndex(({ id }) => id === job.id) }))
    .sort((a, b) => b.big - a.big);
  const began = performance.now();
  const done = await onAllCores<Job, Row>(
    new URL("./grow-worker.ts", import.meta.url),
    order.map(({ n }) => jobs[n]!),
  );
  const rows: Row[] = [];
  order.forEach(({ n }, at) => (rows[n] = done[at]!));

  const size = starts.length * seeds;
  const show = list(options.show);
  const normal = rows.slice(0, size);
  const unknown = show.find(
    (path) =>
      !path.startsWith("heldBack.") && !rows.some((row) => Object.hasOwn(row.numbers, path)),
  );
  if (unknown) throw new Error(`report() has no number ${unknown}`);
  console.log(`\n${saved ? "Your files" : "The rules as they are"}, ${seeds} seeds`);
  console.log(table(normal, { before: saved?.rows, show }));
  if (saved) {
    const same = normal.filter(({ id, seed, hash }) =>
      saved.rows.some((row) => row.id === id && row.seed === seed && row.hash === hash),
    );
    console.log(`\n${same.length} of ${normal.length} cities are the same to the last byte`);
  }
  if (saved && options.counting) console.log(`\n${agreement(normal, saved.rows)}`);
  tries.forEach((each, n) => {
    const name = Object.entries(each).map(([path, value]) => `${path} = ${String(value)}`);
    console.log(`\n${name.join(", ")}`);
    const own = rows.slice((n + 1) * size, (n + 2) * size);
    console.log(table(own, { before: normal, show }));
    if (options.counting) console.log(`\n${agreement(own, normal)}`);
  });
  if (saved || tries.length)
    console.log(
      `\n(+1) is a change, "~" can be chance between seeds. Chance alone gives about one (+1) in 100 cells.`,
    );
  if (seeds < 6)
    console.log(
      `Only ${seeds} of 6 seeds: good for a look, not for a decision. Small changes hide behind "~".`,
    );
  if (city)
    console.log(
      `${city} was already grown. A rule about how big things grow needs a city that starts empty.`,
    );
  if (save) {
    const result: Saved = { seeds, rows: normal };
    writeFileSync(save, `${JSON.stringify(result)}\n`);
  }
  console.log(`${jobs.length} cities in ${Math.round((performance.now() - began) / 1000)} s`);
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
