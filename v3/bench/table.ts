import { type Row, works } from "./grow";

interface Column {
  title: string;
  of: (numbers: Record<string, number>) => number;
  digits?: number;
}
const share = (title: string, path: string): Column => ({
  title,
  of: (numbers) => (100 * numbers[path]!) / Math.max(1, numbers.people!),
});
const COLUMNS: Column[] = [
  { title: "people", of: (numbers) => numbers.people! },
  share("low %", "incomes.low"),
  share("mid %", "incomes.middle"),
  share("high %", "incomes.high"),
  { title: "$/month", of: (numbers) => numbers["budget.net"]! },
  { title: "commute", of: (numbers) => numbers["commute.half"]!, digits: 1 },
  { title: "jobless %", of: (numbers) => 100 * numbers.jobless!, digits: 1 },
  { title: "crime", of: (numbers) => numbers.crime! },
];

/**
 * By how many standard errors two averages must differ before we call it real, by the number of seeds in each. Chance
 * alone gets there in 1 of 100 cells (Student's t), because a whole table has more than 100 of them.
 */
const SURE = [NaN, NaN, 9.92, 4.6, 3.71, 3.36, 3.17, 3.05, 2.98];

const mean = (all: readonly number[]) => all.reduce((sum, n) => sum + n, 0) / all.length;
/** The variance of an average over the seeds. */
const doubt = (all: readonly number[]) => {
  const middle = mean(all);
  return mean(all.map((n) => (n - middle) ** 2)) / (all.length - 1);
};
/** The difference of two averages, and if it is more than chance. With one seed nobody can know. */
export function compare(now: readonly number[], before: readonly number[]) {
  const by = mean(now) - mean(before);
  if (now.length < 2 || before.length < 2) return { by, sure: null };
  const limit = SURE[Math.min(now.length, before.length)] ?? SURE.at(-1)!;
  return { by, sure: Math.abs(by) > limit * Math.sqrt(doubt(now) + doubt(before)) };
}

const say = (n: number, digits = 0) => {
  const text = n.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return /^-[0.]+$/.test(text) ? text.slice(1) : text;
};
function byId(rows: readonly Row[]) {
  const groups = new Map<string, Row[]>();
  for (const row of rows) groups.set(row.id, [...(groups.get(row.id) ?? []), row]);
  return groups;
}

/** From 1 for the same traffic everywhere to 0 for no likeness. */
export function likeness(a: readonly number[], b: readonly number[]): number {
  const [x, y] = [mean(a), mean(b)];
  const sum = (of: (n: number) => number) => a.reduce((all, _, n) => all + of(n), 0);
  const both = sum((n) => (a[n]! - x) * (b[n]! - y));
  return both / Math.sqrt(sum((n) => (a[n]! - x) ** 2) * sum((n) => (b[n]! - y) ** 2));
}

/** What two ways of counting have to agree on. A `part` is compared in percent of itself, and the others in points. */
const AGREE: (Column & { part?: true })[] = [
  { title: "people", of: (numbers) => numbers.people!, part: true },
  { title: "jobs", of: (numbers) => numbers.jobs!, part: true },
  { title: "$/month", of: (numbers) => numbers["budget.net"]!, part: true },
  { title: "jobless", of: (numbers) => 100 * numbers.jobless! },
  { title: "shopless", of: (numbers) => 100 * numbers.shopless! },
  { title: "jobless on foot", of: (numbers) => 100 * numbers["withoutCar.jobless"]! },
  { title: "shopless on foot", of: (numbers) => 100 * numbers["withoutCar.shopless"]! },
  { title: "commute", of: (numbers) => numbers["commute.half"]! },
  {
    title: "riders",
    of: (numbers) =>
      100 * (numbers["riders.train"]! + numbers["riders.bus"]! + numbers["riders.ferry"]!),
  },
];

/**
 * How far each number is from the one of `before`, and after the slash how far apart two averages of so many seeds are by
 * dice alone, one time in three farther. With "!" it is more than dice do. Traffic is compared street by street.
 */
export function agreement(rows: readonly Row[], before: readonly Row[]): string {
  const old = byId(before);
  const lines = [["", ...AGREE.map(({ title }) => title), "traffic alike / dice"]];
  for (const [id, now] of byId(rows)) {
    const was = old.get(id);
    if (!was) continue;
    const cells = AGREE.map(({ of, part }) => {
      const [a, b] = [now, was].map((all) => all.map((row) => of(row.numbers))) as [
        number[],
        number[],
      ];
      const { by, sure } = compare(a, b);
      const unit = part ? 100 / Math.abs(mean(b)) : 1;
      const dice = say(unit * Math.sqrt(2 * doubt(b)), 1);
      return `${by > 0 ? "+" : ""}${say(unit * by, 1)}${part ? "%" : ""} / ${dice}${sure ? " !" : ""}`;
    });
    const alike = (of: (n: number) => Row) =>
      say(mean(was.map((row, n) => likeness(row.traffic!, of(n).traffic!))), 3);
    const dice = alike((n) => was[(n + 1) % was.length]!);
    lines.push([now[0]!.name, ...cells, `${alike((n) => now[n]!)} / ${dice}`]);
  }
  return inColumns(lines);
}

/**
 * One line for each city, as averages over its seeds. With `before`, a cell also says what changed: "~" is less than
 * chance, "?" can't be known. `show` adds more numbers of `report` by their path, such as "riders.train".
 */
export function table(
  rows: readonly Row[],
  { before = [], show = [] }: { before?: readonly Row[]; show?: readonly string[] } = {},
): string {
  // What holds lots back is only in a report when it does.
  const none = (path: string) => (path.startsWith("heldBack.") ? 0 : NaN);
  const columns = [
    ...COLUMNS,
    ...show.map((path): Column => ({
      title: path,
      of: (numbers) => numbers[path] ?? none(path),
      digits: 2,
    })),
  ];
  const old = byId(before);
  const lines = [["", ...columns.map(({ title }) => title), "works"]];
  for (const [id, now] of byId(rows)) {
    const was = old.get(id);
    const cells = columns.map(({ of, digits }) => {
      const values = now.map((row) => of(row.numbers));
      const text = say(mean(values), digits);
      if (!was) return text;
      const { by, sure } = compare(
        values,
        was.map((row) => of(row.numbers)),
      );
      if (Number.isNaN(by)) return `${text} (new)`;
      const change = say(by, digits);
      if (sure === false || Number(change.replaceAll(",", "")) === 0) return `${text} ~`;
      return `${text} (${by > 0 ? "+" : ""}${change}${sure ? "" : "?"})`;
    });
    const count = (all: readonly Row[]) => `${all.filter(works).length}/${all.length}`;
    const changed = was && count(was) !== count(now) ? ` (was ${count(was)})` : "";
    const restless = now.filter((row) => !row.settled).length;
    const note = restless ? `, ${restless} not settled` : "";
    lines.push([now[0]!.name, ...cells, count(now) + changed + note]);
  }
  return inColumns(lines);
}

function inColumns(lines: string[][]): string {
  const widths = lines[0]!.map((_, n) => Math.max(...lines.map((line) => line[n]!.length)));
  const text = (line: string[]) =>
    `| ${line.map((cell, n) => (n ? cell.padStart(widths[n]!) : cell.padEnd(widths[n]!))).join(" | ")} |`;
  const rule = `|${widths.map((width, n) => (n ? `${"-".repeat(width + 1)}:` : "-".repeat(width + 2))).join("|")}|`;
  return [text(lines[0]!), rule, ...lines.slice(1).map(text)].join("\n");
}
