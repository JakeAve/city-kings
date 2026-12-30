import type { Troubles } from "../sim/income";
import {
  endsOf,
  type Explain,
  heldBack,
  MINUTE,
  type Quote,
  type Riders,
  SIZE,
  toolOf,
  type Undoes,
  xOf,
  yOf,
} from "../sim";

// Turns the engine's own names and numbers into text, so that new ones show up by themselves.

/** Things whose name says too little by itself. All others are only split into words. */
const PLAIN: Record<string, string> = {
  coal: "Coal power plant",
  gas: "Gas power plant",
  nuclear: "Nuclear power plant",
  solar: "Solar power plant",
  wind: "Wind power plant",
  hydro: "Dam for power",
  waste: "Waste power plant",
  biogas: "Biogas power plant",
  pump: "Water pump",
  tower: "Water tower",
  treatment: "Water treatment plant",
  police1: "Small police station",
  police2: "Medium police station",
  police3: "Large police station",
  fire1: "Small fire station",
  fire2: "Medium fire station",
  fire3: "Large fire station",
  stadium1: "Small stadium",
  stadium2: "Medium stadium",
  stadium3: "Large stadium",
  "clear: surface": "Clear: Roads, lots and buildings",
  "clear: bus": "Clear: Bus routes and stops",
  "heritage: end": "Heritage: Make ordinary again",

  shops: "Retail",
  offices: "Office",

  homesWithoutShop: "Homes without a Shop in reach",
  homesWithoutWork: "Homes without work in reach",

  low: "Low income",
  middle: "Middle income",
  high: "High income",

  // What keeps people from work.
  noJobs: "No job is open",
  nothingOpen: "Nothing is open",
  noWay: "No way leads there",
  noStop: "No stop is near",
  tooFar: "Too far away",
  crowded: "Traffic is too slow",
  bridgeFull: "A full bridge is in the way",
  streetsFull: "Full streets are in the way",
};
/** Names of numbers in a report or a tile. Not for rules, where the same name can mean something else. */
const LABELS: Record<string, string> = {
  is: "What is here",
  staff: "Who works here",
  worksAt: "Shares of workers by workplace",
  city: "City buildings and transit",
  businesses: "Stadiums, airports and seaports",
  beyondMap: "Beyond the map",
  on: "Has it",
  lack: "What is wrong",
  breakAt: "Mend it at",
  missing: "Tiles missing",
  dark: "Lots without power",
  dry: "Lots without water",
  waiting: "Lots that wait only for this",
  idle: "Made for nobody",
  desire: "Desire to build, 0 to 1",
  valueParts: "Land value moves toward this sum",
  next: "Checks for the next level",
  short: "No room for another",
  monthsLeft: "Months until the money is gone",
  half: "Half travel less than, minutes",
  long: "Nine in ten travel less than, minutes",
  shopsAround: "Shops and offices around",
  can: "Room for",
  jobless: "Without a job",
  shopless: "Without a Shop",
  noWork: "Found no job",
  noShop: "Found no Shop",
  full: "Full tiles",
  fullest: "Fullest, where 1 is full",
  path: "To",
};
export type Reason = Parameters<typeof heldBack>[1];
const REASONS: Partial<Record<Reason, string>> = {
  density: "As big as their density allows",
  heritage: "Heritage sites keep their size",
  desire: "Too little desire to build",
  landValue: "Land value is too low",
  boost: "Too little boost from airports and seaports",
  fire: "Too little fire cover",
  betterRoad: "It needs a better road",
  jobless: "Too many people without a job",
  jobs: "Too few open jobs in reach",
  workers: "Too few workers",
  shoppers: "Too few shoppers in reach",
  officeWorkers: "Too few people of high or middle income",
  demand: "The city needs more jobs or people",
  power: "Too little power",
  water: "Too little water",
  growing: "Nothing, they have all they need",
  noStreet: "No street near",
};
/** What stops lots from growing. */
export const reasonWords = (reason: Reason) => REASONS[reason] ?? words(reason);
/** What the numbers of a map layer mean, where "pale is 0" isn't enough. */
export const LEGENDS: Record<string, string> = {
  traffic: "1 is a full road.",
  homesWithoutShop: "It is the percent of people who reach no Shop. Gray has no people.",
  homesWithoutWork: "It is the percent of people who find no work. Gray has no people.",
  income: "1 is low, 2 is middle and 3 is high.",
  power: "Dark has power, and half dark goes without.",
  water: "Dark has water, and half dark goes without.",
};

/** "landValue" becomes "Land value", and "track: rail" becomes "Track: Rail". */
export function words(name: string): string {
  if (name in PLAIN) return PLAIN[name]!;
  if (name.includes(": ")) return name.split(": ").map(words).join(": ");
  const text = name.replace(/([a-z])([A-Z\d])/g, "$1 $2").toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}
export const number = (n: number) =>
  n
    .toLocaleString("en-US", { maximumFractionDigits: Math.abs(n) < 100 ? 2 : 0 })
    .replace(/^-0$/, "0");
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
/** What an action would cost or do, or why it is not allowed. */
export const costs = ({
  ok,
  price,
  upkeep,
  why,
  fits,
  net,
  serves,
  riders,
  asks,
  undoes,
}: Quote) => {
  if (ok && riders) return fareWords(riders);
  if (ok && net !== undefined)
    return `The city then has ${signed(net)} a month, before anybody moves`;
  const now = price < 0 ? `${dollars(-price)} back` : `${dollars(price)} now`;
  const main = ok || asks ? `${now}, ${signed(upkeep)} upkeep a month` : why;
  const near =
    serves && `In reach of ${number(serves.people)} people and ${number(serves.jobs)} jobs`;
  return [undoes && undoWords(undoes), main, fits, near].filter(Boolean).join(". ");
};
/** What undo takes back, and what goes with it. */
export function undoWords({ action, weeks, lots, people, owed }: Undoes): string {
  const [from, to] = endsOf(action) ?? [];
  const isOne = from?.[0] === to?.[0] && from?.[1] === to?.[1];
  const where = !from || !to ? "" : isOne ? ` at ${at(from)}` : ` from ${at(from)} to ${at(to)}`;
  const when = weeks ? `${weeks} week${weeks === 1 ? "" : "s"} after` : "in the week";
  const said = [
    `${words(toolOf(action)?.name ?? action.do)}${where} is taken back, ${when} it was done`,
  ];
  if (lots) {
    const gone = lots === 1 ? "The building on it goes" : `The ${number(lots)} buildings on it go`;
    said.push(`${gone} too${people ? `, and ${number(people)} people move out` : ""}`);
  }
  if (owed) said.push(`The upkeep for that time, ${dollars(owed)}, is still owed`);
  return said.join(". ");
}
const at = ([x, y]: readonly [number, number]) => `${x}, ${y}`;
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
/** The name of a number in a report or a tile. */
export const label = (name: string) => LABELS[name] ?? words(name);
const place = (tile: number) => `${xOf(tile)}, ${yOf(tile)}`;
/** Numbers that only the engine needs. */
export const HIDDEN = ["tile", "id"];
/** A value as one line, or null if it has parts to show below each other. Some names hold tiles or times. */
export function line(value: unknown, name = ""): string | null {
  if (value === null || value === undefined) return "none";
  if (name === "street" && typeof value === "number") return value < 0 ? "none" : place(value);
  if (name === "time" && typeof value === "number") return `${number(value / MINUTE)} minutes`;
  // Nodes of the network, which has the whole map once for each way to travel.
  if (name === "path" && Array.isArray(value)) return place((value.at(-1) as number) % SIZE);
  if (typeof value === "number") return number(value);
  if (typeof value === "boolean") return value ? "yes" : "no";
  // Sentences have spaces, and names of the engine don't.
  if (typeof value === "string") return /^[a-z][A-Za-z\d]*$/.test(value) ? words(value) : value;
  if (!Array.isArray(value)) return null;
  if (!value.length) return "none";
  if (value.length > LONGEST_LIST) return `${number(value.length)} of them`;
  if (!value.every((each) => typeof each === "number")) return null;
  return name === "homes" ? value.map(place).join("; ") : value.map(number).join(", ");
}

const TROUBLES: Record<keyof Troubles, string> = {
  utilities: "power or water that is missing or comes and goes",
  crime: "high crime",
  jobs: "few jobs",
  pollution: "pollution",
  parks: "no parks or water near",
};
/** Why people of low income live here, the most important first. */
function lowWords(troubles: Troubles): string {
  const found = (Object.entries(troubles) as [keyof Troubles, number][])
    .filter(([, part]) => part >= 0.01)
    .sort(([, a], [, b]) => b - a)
    .map(([name, part]) => `${TROUBLES[name]} (${Math.round(part * 100)}%)`);
  // The reasons are of today, and people move only once a week.
  if (!found.length) return "Low income, but nothing here is bad any more, so others can move in";
  return `Low income because of ${found.join(", ")}`;
}
/** The place is good enough for others. */
const LOW_BY_WISH =
  "Low income because the tax is too high for others, or they get too little here";

/** The most important about a tile, in sentences: why it doesn't grow, and what doesn't work here. */
export function tileWords(tile: Explain): string[] {
  const { lot, power, water, givesWater, site, staff } = tile;
  const said: string[] = [];
  if (lot) {
    const land = lot.density ? `, ${lot.density} density, level ${lot.level}` : "";
    said.push(`${words(tile.is)}${land}`, lot.needs);
    if (lot.income === "low" && lot.troubles)
      said.push(lot.isPoor ? lowWords(lot.troubles) : LOW_BY_WISH);
  }
  // A lot without a street has no power or water either, and that is no news.
  if (!lot || lot.street >= 0) {
    if (power?.lack.why) said.push(`Power: ${power.lack.why}`);
    if (water?.lack.why) said.push(`Water: ${water.lack.why}`);
  }
  if (givesWater?.why) said.push(givesWater.why);
  if (staff && staff.street < 0) said.push("It has no street in reach, so nobody works here");
  else if (staff)
    said.push(`${number(Math.round(staff.filled))} of its ${number(staff.jobs)} jobs are taken`);
  if (site && site.street < 0) said.push("It has no street in reach, so it is of no use");
  for (const ride of [tile.metro, tile.bus, tile.ferry])
    if (ride) said.push(...[ride.why, ride.crowd].filter((why) => why !== null));
  return said;
}
