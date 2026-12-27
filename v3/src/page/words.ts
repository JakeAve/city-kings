import type { Riders } from "../sim";

// Turns the engine's own names and numbers into text, so that new ones show up by themselves.

/** "landValue" becomes "Land value". */
export function words(name: string): string {
  const text = name.replace(/([a-z])([A-Z\d])/g, "$1 $2").toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}
export const number = (n: number) =>
  n.toLocaleString("en-US", { maximumFractionDigits: Math.abs(n) < 100 ? 2 : 0 });
/** Cents have two places: $0.50. */
export const dollars = (n: number) => {
  const text = number(Math.abs(n));
  return `${n < 0 ? "−" : ""}$${/\.\d$/.test(text) ? `${text}0` : text}`;
};
/** What another fare would do, before the player agrees. */
export function fareWords({ now, later, fares, net }: Riders): string {
  const change = later - now;
  const people =
    !now && !later
      ? "Nobody rides"
      : !change
        ? `About as many ride as now, ${number(now)} a day`
        : change < 0
          ? `About ${number(-change)} of ${number(now)} riders stop`
          : `About ${number(change)} more people ride, besides the ${number(now)} now`;
  return `${people}. Fares then bring ${dollars(fares)} a month, and the city has ${signed(net)}`;
}
export const signed = (n: number) => (n < 0 ? "" : "+") + dollars(n);

/** The money a month, and when it runs out or a debt is paid back. */
export function outlook(funds: number, net: number, monthsLeft: number | null): string {
  const months = (n: number) => `${number(Math.ceil(n))} month${Math.ceil(n) === 1 ? "" : "s"}`;
  const now = `${signed(net)} a month`;
  if (funds < 0) return `${now}. In debt${net > 0 ? `, paid back in ${months(-funds / net)}` : ""}`;
  return monthsLeft === null ? now : `${now}. Runs out in ${months(monthsLeft)}`;
}

/** Longer lists are only counted, such as every home that uses a road. */
const LONGEST_LIST = 12;
/** A value as one line, or null if it has parts to show below each other. */
export function line(value: unknown): string | null {
  if (value === null || value === undefined) return "none";
  if (typeof value === "number") return number(value);
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return null;
  if (!value.length) return "none";
  if (value.length > LONGEST_LIST) return `${number(value.length)} of them`;
  return value.every((each) => typeof each === "number") ? value.map(number).join(", ") : null;
}
