import {
  act,
  type Action,
  type City,
  Ground,
  newCity,
  type NewCity,
  explain,
  quote,
  report,
  step,
  tileAt,
  WEEKS_A_MONTH,
  withChanges,
} from "../src/sim";

/** A whole game as plain data: how it began, and what was done in which week. */
export interface Game {
  start: NewCity;
  weeks: number;
  turns: [week: number, action: Action][];
}

/** What a player at the page has: the rules, the map, what things cost, and what the city says about itself. Never the city. */
export type Seat = ReturnType<typeof sit>["seat"];

/** Starts a city, with a seat for a player who writes down everything they do. */
export function sit(start: NewCity) {
  const city = newCity(start);
  const game: Game = { start, weeks: 0, turns: [] };
  /** Dollars by kind of action. */
  const spent: Record<string, number> = {};
  const seat = {
    rules: withChanges(city.rules),
    isWater: (x: number, y: number) => city.ground[tileAt(x, y)] === Ground.Water,
    quote: (action: Action) => quote(city, action),
    act: (action: Action) => {
      const answer = act(city, action);
      if (answer.ok) {
        game.turns.push([city.week, structuredClone(action)]);
        const name = "type" in action ? action.type : "use" in action ? action.use : action.do;
        spent[name] = (spent[name] ?? 0) + answer.price;
      }
      return answer;
    },
    report: () => report(city),
    explain: (x: number, y: number) => explain(city, tileAt(x, y)),
  };
  const month = () => {
    for (let n = 0; n < WEEKS_A_MONTH; n++) step(city);
    game.weeks = city.week;
  };
  return { city, game, seat, month, spent };
}

/** Plays a game again from its list. Throws if something isn't allowed any more, because then it is another game. */
export function replay({ start, weeks, turns }: Game): City {
  const city = newCity(start);
  let next = 0;
  for (;;) {
    for (; next < turns.length && turns[next]![0] === city.week; next++) {
      const { why } = act(city, turns[next]![1]);
      if (why) throw new Error(`Week ${city.week}, ${JSON.stringify(turns[next]![1])}: ${why}`);
    }
    if (city.week >= weeks) break;
    step(city);
  }
  if (next < turns.length) throw new Error(`${turns.length - next} actions were never reached`);
  return city;
}
