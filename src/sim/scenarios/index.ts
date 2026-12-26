// Eight invented towns, each with a trouble to get out of and a time to do it in.

import {
  type Goal,
  type Measure,
  MONTHS_IN_YEAR,
  SCENARIO_RULES,
  STEPS_IN_YEAR,
} from "../../balance";
import { type City, newCity, stepOf, tell } from "../city";
import { type Disaster, strike } from "../disasters";
import { readingOf } from "../report";
import { makeLand } from "../terrain";
import { wake } from "../tick";
import { type Draft, draft } from "./draft";
import * as towns from "./towns";

export type ScenarioId = keyof typeof SCENARIO_RULES;
type Trouble = Disaster | "boredom" | "traffic" | "crime" | "debt";
type Script = {
  id: ScenarioId;
  name: string;
  trouble: Trouble;
  story: string;
  seed: number;
  layout: (draft: Draft) => void;
};

const SCRIPTS: Script[] = [
  {
    id: "drowsyHollow",
    name: "Drowsy Hollow",
    trouble: "boredom",
    story:
      "One street, one church, and a bridge that nobody is in a hurry to cross. The young leave on the first cart they see. Give them a reason to stay.",
    seed: 15,
    layout: towns.drowsyHollow,
  },
  {
    id: "shaleRidge",
    name: "Shale Ridge",
    trouble: "earthquake",
    story:
      "The mine made this hill town rich, and the miners dug a little deeper every year. This morning the cups are rattling on the shelves. The ground is about to move, and more than once.",
    seed: 37,
    layout: towns.shaleRidge,
  },
  {
    id: "threeWeirs",
    name: "Three Weirs",
    trouble: "flood",
    story:
      "Two rivers meet in the middle of town, and everyone wants a house with a view of them. The snow in the hills is deep this year. Expect wet feet, again and again, for two years.",
    seed: 4,
    layout: towns.threeWeirs,
  },
  {
    id: "cartwheel",
    name: "Cartwheel",
    trouble: "traffic",
    story:
      "Every street in Cartwheel leads to the green in the middle. That was lovely when people had horses. Now they have cars, and the cars have nowhere to go.",
    seed: 7,
    layout: towns.cartwheel,
  },
  {
    id: "portBarbel",
    name: "Port Barbel",
    trouble: "monster",
    story:
      "For fifty years the docks have poured everything they didn't want into the bay. Something down there has been eating it, and growing. Tonight it is coming up to see the cook.",
    seed: 5,
    layout: towns.portBarbel,
  },
  {
    id: "boltham",
    name: "Boltham",
    trouble: "crime",
    story:
      "The mills still run, but the last police station closed ten years ago to save money. People lock their doors at noon. Make the streets safe without emptying them.",
    seed: 22,
    layout: towns.boltham,
  },
  {
    id: "everlight",
    name: "Everlight",
    trouble: "meltdown",
    story:
      "The brochure promised a lake, a lawn and power that never goes out. A warning light has been on at the plant since Tuesday. The brochure has nothing to say about that.",
    seed: 11,
    layout: towns.everlight,
  },
  {
    id: "pennywhistle",
    name: "Pennywhistle",
    trouble: "debt",
    story:
      "They built avenues, a stadium and six proud stations for a boom that never came. Now the grass grows through the road, and there is hardly enough in the bank to cut it.",
    seed: 38,
    layout: towns.pennywhistle,
  },
];

export type Scenario = Omit<Script, "seed" | "layout"> & {
  year: number;
  years: number;
  difficulty: City["difficulty"];
  /** What to do and by when, for the player. */
  goal: string;
};

const count = (n: number) => n.toLocaleString("en-US");
const WANTS: Record<Measure, (n: number) => string> = {
  people: (n) => `have ${count(n)} people`,
  funds: (n) => `have $${count(n)} in the bank`,
  score: (n) => `have a score of ${count(n)}`,
  crime: (n) => `bring crime down to ${count(n)}`,
  traffic: (n) => `bring traffic down to ${count(n)}`,
};
const limitOf = (goal: Goal) => ("atLeast" in goal ? goal.atLeast : goal.atMost);
function goalText(id: ScenarioId) {
  const { goals, year, years } = SCENARIO_RULES[id];
  const wants = goals.map((goal) => WANTS[goal.measure](limitOf(goal))).join(" and ");
  const text = wants.replace(" and have ", " and keep ");
  return `${text[0]!.toUpperCase()}${text.slice(1)} by January ${year + years}.`;
}

/** For the menu. */
export const SCENARIOS: readonly Scenario[] = SCRIPTS.map(
  ({ seed: _seed, layout: _layout, ...script }) => {
    const { year, years, difficulty } = SCENARIO_RULES[script.id];
    return { ...script, year, years, difficulty, goal: goalText(script.id) };
  },
);

/** The scenario's town, on the day its trouble starts. */
export function startScenario(id: ScenarioId): City {
  const { name, seed, layout } = SCRIPTS.find((each) => each.id === id)!;
  const rules = SCENARIO_RULES[id];
  const city = newCity(name, seed, rules.difficulty);
  city.scenario = id;
  city.startYear = rules.year;
  city.taxRate = rules.taxRate;
  // Its own trouble is enough.
  city.disasters = false;

  makeLand(city);
  city.funds = Infinity;
  const tools = draft(city);
  layout(tools);
  tools.joinPower();
  tools.joinLots();
  city.funds = rules.funds;
  tools.clearDark();

  wake(city);
  // A past, so that what has been there for years isn't news or growth, and people know about the jobs.
  const past = readingOf(city);
  city.months = [past, { ...past }];
  city.years = [{ ...past }];
  city.demand = { homes: 0, shops: 0, works: 0 };
  // Again, now that land value and crime know about each other and demand has a past.
  wake(city);
  return city;
}

export type Progress = { goal: Goal; now: number; met: boolean };

/** How each of the scenario's goals stands today. */
export function progressOf(city: City): Progress[] {
  const rules = rulesOf(city);
  if (!rules) return [];
  const year = city.months.slice(-MONTHS_IN_YEAR);
  const average = (key: "crime" | "traffic") =>
    year.reduce((sum, month) => sum + month[key], 0) / year.length;
  const measures: Record<Measure, () => number> = {
    people: () => city.people,
    funds: () => city.funds,
    score: () => city.report?.score ?? 0,
    crime: () => average("crime"),
    traffic: () => average("traffic"),
  };
  return rules.goals.map((goal: Goal) => {
    const now = measures[goal.measure]();
    return { goal, now, met: "atLeast" in goal ? now >= goal.atLeast : now <= goal.atMost };
  });
}

const rulesOf = (city: City) => SCENARIO_RULES[city.scenario as ScenarioId] ?? null;

/** Starts the trouble when it is due, and decides each January whether the player has won or lost. `tick` calls it once a step. */
export function stepScenario(city: City): void {
  const rules = rulesOf(city);
  if (!rules || city.outcome) return;
  const step = stepOf(city);
  const { trouble } = SCRIPTS.find((each) => each.id === city.scenario)!;
  if ((rules.strikes as readonly number[]).includes(step)) strike(city, trouble as Disaster);

  const year = step / STEPS_IN_YEAR;
  if (!Number.isInteger(year) || year < rules.from) return;
  if (progressOf(city).every(({ met }) => met)) {
    city.outcome = "won";
    tell(city, `You did it! ${city.name} will remember you.`, "good");
  } else if (year >= rules.years) {
    city.outcome = "lost";
    tell(city, `Time is up, and ${city.name} is still in trouble.`, "danger");
  }
}
