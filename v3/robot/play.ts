import { pack, report, type RuleChanges, type Budget, WEEKS_A_MONTH } from "../src/sim";
import { type Game, sit } from "./game";
import { type RobotName, ROBOTS } from "./habits";
import { type Outcome, robot } from "./robot";

export const MONTHS_A_YEAR = 12;
/** City sizes it notes the month of. */
export const GOALS = [1_000, 10_000, 50_000] as const;

export interface Job {
  robot: RobotName;
  seed: number;
  years: number;
  /** Changes to the rules, to try a number. */
  rules?: RuleChanges;
  /** Whether to give back the city's file and the list of actions. */
  keep?: boolean;
}
/** How the city was at the start of a year. */
export interface Year {
  people: number;
  funds: number;
  net: number;
  jobless: number;
  /** Lots by what holds them back. */
  heldBack: Record<string, number>;
}
export interface Life {
  /** The month each goal was reached, or null. */
  goals: (number | null)[];
  /** The month the money was gone, and the least there ever was. */
  broke: number | null;
  poorest: { funds: number; month: number };
  /** The month from which the city always earned money, or null. */
  earns: number | null;
  /** Months by what came of wanting to build. */
  months: Record<Outcome, number>;
  /** One for each year, and the last. */
  years: Year[];
  incomes: Record<string, number>;
  /** Jobs that are taken, by kind of workplace. */
  filled: Record<string, number>;
  budget: Budget;
  /** Dollars by kind of action, all years together. */
  spent: Record<string, number>;
  city?: string;
  game?: Game;
}

/** Plays one city from empty land. */
export function play({ robot: name, seed, years, rules, keep }: Job): Life {
  const start = { name: `${name} ${seed}`, seed, map: "river", ...(rules && { rules }) } as const;
  const { city, game, seat, month, spent } = sit(start);
  const turn = robot(seat, ROBOTS[name]);
  const life: Omit<Life, "incomes" | "filled" | "budget" | "spent"> = {
    goals: GOALS.map(() => null),
    broke: null,
    poorest: { funds: city.funds, month: 0 },
    earns: null,
    months: { built: 0, "nothing wanted": 0, "no money": 0, "no room": 0 },
    years: [],
  };
  for (;;) {
    const now = report(city);
    const at = city.week / WEEKS_A_MONTH;
    GOALS.forEach((goal, n) => {
      if (now.people >= goal) life.goals[n] ??= at;
    });
    if (city.funds <= 0) life.broke ??= at;
    if (city.funds < life.poorest.funds) life.poorest = { funds: city.funds, month: at };
    if (now.budget.net <= 0) life.earns = null;
    else life.earns ??= at;
    if (at % MONTHS_A_YEAR === 0)
      life.years.push({
        people: now.people,
        funds: now.funds,
        net: now.budget.net,
        jobless: now.jobless,
        heldBack: now.heldBack,
      });
    if (at >= years * MONTHS_A_YEAR) {
      const { incomes, filled, budget } = now;
      return { ...life, incomes, filled, budget, spent, ...(keep && { city: pack(city), game }) };
    }
    life.months[turn(now)]++;
    month();
  }
}
