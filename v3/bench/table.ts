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

/** Two groups of seeds differ for sure when their averages are more than this many standard errors apart. */
const SURE = 2.2;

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
  return { by, sure: Math.abs(by) > SURE * Math.sqrt(doubt(now) + doubt(before)) };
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

/**
 * One line for each city, as averages over its seeds. With `before`, a cell also says what changed: "~" is less than
 * chance, "?" can't be known. `show` adds more numbers of `report` by their path, such as "riders.train".
 */
export function table(
  rows: readonly Row[],
  { before = [], show = [] }: { before?: readonly Row[]; show?: readonly string[] } = {},
): string {
  const columns = [
    ...COLUMNS,
    // What holds lots back is only in a report when it does.
    ...show.map((path): Column => ({
      title: path,
      of: (numbers) => numbers[path] ?? 0,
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
  const widths = lines[0]!.map((_, n) => Math.max(...lines.map((line) => line[n]!.length)));
  const text = (line: string[]) =>
    `| ${line.map((cell, n) => (n ? cell.padStart(widths[n]!) : cell.padEnd(widths[n]!))).join(" | ")} |`;
  const rule = `|${widths.map((width, n) => (n ? `${"-".repeat(width + 1)}:` : "-".repeat(width + 2))).join("|")}|`;
  return [text(lines[0]!), rule, ...lines.slice(1).map(text)].join("\n");
}
