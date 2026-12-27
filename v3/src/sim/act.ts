import { type RuleChanges, type Rules, withChanges } from "../balance";
import {
  type At,
  type BuildingType,
  type Business,
  type City,
  type Density,
  type RoadKind,
  type Taxes,
  tileAt,
  type TrackKind,
} from "./city";
import { planReshape } from "./ground";
import { type ClearWhat, type LotUse, planBuilding, planClear, planLots } from "./land";
import { planHeritage } from "./heritage";
import { type Serves, servesOf } from "./lines";
import { netIf } from "./money";
import { free, type Plan, refuse } from "./plan";
import { planPowerLine } from "./power";
import { type Riders, ridersWith } from "./riders";
import { planRoad } from "./roads";
import { planBus, planBusStop, planFerry, planStation, planTrack } from "./transit";
import { planUndo, type Undoes, watch } from "./undo";
import { changed, forget, layoutOf, lifeOf, rulesOf } from "./world";

/** Everything a player can do. Plain data: it can be written to a file and played again. */
export type Action =
  | { do: "road"; kind: RoadKind; from: At; to: At }
  | { do: "zone"; use: LotUse; density: Density; from: At; to: At }
  | { do: "farm"; from: At; to: At }
  | { do: "park"; from: At; to: At }
  /** Marks land in any shape. Runways, terminals and piers fill it by themselves. */
  | { do: "airport" | "seaport"; from: At; to: At }
  /** `at` is the top left tile. */
  | { do: "build"; type: BuildingType; at: At }
  | { do: "powerLine"; from: At; to: At }
  | { do: "track"; kind: TrackKind; from: At; to: At }
  | { do: "station"; at: At }
  /** `every` is the distance between stops, 0 for none. Without it the rules decide. */
  | { do: "bus"; from: At; to: At; every?: number }
  | { do: "busStop"; at: At }
  | { do: "ferry"; from: At; to: At }
  /** Homes, Shops and Works that keep their size for good, or not any more. */
  | { do: "heritage"; on: boolean; from: At; to: At }
  | { do: "clear"; what: ClearWhat; from: At; to: At }
  /** Land into water, and water into land. */
  | { do: "dredge" | "fill"; from: At; to: At }
  | { do: "taxes"; rates: Partial<Taxes> }
  | { do: "fare"; dollars: number }
  | { do: "price"; business: Business; share: number }
  /** Takes back the last action that changed the map. */
  | { do: "undo" }
  /** Replaces all changes to the rules. `{}` puts them back. */
  | { do: "rules"; changes: RuleChanges };

export interface Quote {
  ok: boolean;
  /** Dollars, once. */
  price: number;
  /** Change in dollars a month. */
  upkeep: number;
  /** Why it isn't allowed. Null when it is. */
  why: string | null;
  /** The city's money a month with this tax, fare or price, before anybody comes or leaves because of it. */
  net?: number;
  /** Only one thing is missing: the player's choice of free rides or a fare. Do the action `fare`, then this one again. */
  asks?: "fare";
  /** For another fare: riders a day now, about how many there would be, and the fares they would pay a month. Only `quote` says it. */
  riders?: Riders;
  /** For a new station or bus stop: who could walk to it. Only `quote` says it. */
  serves?: Serves;
  /** What the whole piece of land will hold: "1 runway", or what it is too small for. For airports, seaports, farms and parks. What a pump would give. */
  fits?: string;
  /** For undo: what it takes back. */
  undoes?: Undoes;
}

const isIn = (n: number, from: number, to: number) => Number.isFinite(n) && n >= from && n <= to;

function planFor(city: City, rules: Rules, action: Action): Plan {
  switch (action.do) {
    case "road":
      return planRoad(city, rules, action.kind, action.from, action.to);
    case "zone":
      return planLots(city, rules, action.use, action.density, action.from, action.to);
    case "farm":
    case "park":
    case "airport":
    case "seaport":
      return planLots(city, rules, action.do, null, action.from, action.to);
    case "build":
      return planBuilding(city, rules, action.type, action.at);
    case "powerLine":
      return planPowerLine(city, rules, action.from, action.to);
    case "track":
      return planTrack(city, rules, action.kind, action.from, action.to);
    case "station":
      return planStation(city, rules, action.at);
    case "bus": {
      const every = action.every ?? rules.transit.bus.every;
      return planBus(city, rules, action.from, action.to, every);
    }
    case "busStop":
      return planBusStop(city, rules, action.at);
    case "ferry":
      return planFerry(city, rules, action.from, action.to);
    case "heritage":
      return planHeritage(city, rules, action.on, action.from, action.to);
    case "clear":
      return planClear(city, rules, action.what, action.from, action.to);
    case "dredge":
    case "fill":
      return planReshape(city, rules, action.do, action.from, action.to);
    case "taxes": {
      const { mostTax } = rules.money;
      const known = Object.entries(action.rates).every(
        ([key, rate]) => key in city.taxes && isIn(rate, 0, mostTax),
      );
      if (!known) return refuse(`A tax is between 0 and ${mostTax}%`);
      return free(() => Object.assign(city.taxes, action.rates));
    }
    case "fare": {
      const { mostFare } = rules.money;
      if (!isIn(action.dollars, 0, mostFare))
        return refuse(`A fare is between $0 and $${mostFare}`);
      return free(() => (city.fare = action.dollars));
    }
    case "price":
      if (!isIn(action.share, 0, 1) || !(action.business in city.prices))
        return refuse("A price is between 0 and 1");
      return free(() => (city.prices[action.business] = action.share));
    case "undo":
      return planUndo(city, rules);
    case "rules":
      try {
        withChanges(action.changes);
      } catch (error) {
        return refuse((error as Error).message);
      }
      return free(() => {
        city.rules = structuredClone(action.changes);
        forget(city);
      });
  }
}

/**
 * Below $0 the city owes money. It costs nothing extra and nobody leaves for it, but until it is paid back the city
 * can't take on anything that costs. Taxes, fares, prices, clearing and undo stay free, so there is always a way out.
 */
function lackOfMoney({ funds }: City, { price, upkeep }: Plan, isUndo: boolean): string | null {
  const costs = price > 0 || (upkeep > 0 && !isUndo);
  if (funds < 0 && costs)
    return `The city owes $${Math.ceil(-funds)}. It has to pay that back first`;
  if (price <= 0 || price <= funds) return null;
  return `It costs $${price} and the city has $${Math.floor(funds)}`;
}

/** What the city would earn a month with other taxes, fares or prices. */
function netWith(city: City, action: Action): number | undefined {
  const change =
    action.do === "taxes"
      ? { taxes: { ...city.taxes, ...action.rates } }
      : action.do === "fare"
        ? { fare: action.dollars }
        : action.do === "price"
          ? { prices: { ...city.prices, [action.business]: action.share } }
          : null;
  return change ? netIf(city, rulesOf(city), layoutOf(city), lifeOf(city), change) : undefined;
}

function read(city: City, action: Action, plan: Plan): Quote {
  const { price, upkeep, fits, undoes } = plan;
  let why = plan.why ?? lackOfMoney(city, plan, action.do === "undo");
  const asks = why === null && plan.isStop && city.fare === null;
  if (asks) why = "First choose if rides are free or have a fare";
  const answer: Quote = { ok: why === null, price, upkeep: upkeep / 12, why };
  if (asks) answer.asks = "fare";
  if (fits) answer.fits = fits;
  if (undoes) answer.undoes = undoes;
  const net = why === null ? netWith(city, action) : undefined;
  if (net !== undefined) answer.net = net;
  return answer;
}

/** What an action would cost, and why it isn't allowed. Changes nothing. */
export function quote(city: City, action: Action): Quote {
  const rules = rulesOf(city);
  const answer = read(city, action, planFor(city, rules, action));
  if ((action.do === "station" || action.do === "busStop") && (answer.ok || answer.asks)) {
    const kind = action.do === "station" ? "metro" : "bus";
    answer.serves = servesOf(city, rules, layoutOf(city), kind, tileAt(...action.at));
  }
  if (action.do === "fare" && answer.ok) {
    const riders = ridersWith(city, rules, layoutOf(city), lifeOf(city), action.dollars);
    // `net` is with all of today's riders, and some of them would stop.
    if (riders) {
      const net = answer.net! + riders.fares - ((riders.now / 1000) * action.dollars) / 12;
      answer.riders = { ...riders, net };
    }
  }
  return answer;
}

/** Does an action and pays for it, or says why not and changes nothing. */
export function act(city: City, action: Action): Quote {
  const rules = rulesOf(city);
  const plan = planFor(city, rules, action);
  const answer = read(city, action, plan);
  if (!answer.ok) return answer;
  const remember = action.do === "undo" ? null : watch(city, action, plan, rules);
  city.funds -= plan.price;
  plan.apply();
  changed(city, action.do === "taxes" || action.do === "price" ? "people" : "map");
  // These can close routes. People must notice at once, or it would matter when somebody next looks at the city.
  if (city.work.size && ["road", "track", "bus", "clear", "rules", "undo"].includes(action.do))
    layoutOf(city);
  remember?.();
  return answer;
}
