import { MAP, type RuleChanges } from "../balance";
import { type City, Ground, type MapSize, SIZE, sizeProblem, useMap } from "./city";
import { makeLand } from "./terrain";
import { noTrips } from "./trips";
import { rulesOf } from "./world";

export interface NewCity {
  name: string;
  seed: number;
  /** All land, lakes and a river made from the seed, or land with water on these tiles. */
  map: "empty" | "river" | number[];
  size?: MapSize;
  funds?: number;
  rules?: RuleChanges;
}

export function newCity({ name, seed, map, size = MAP, funds, rules = {} }: NewCity): City {
  const problem = sizeProblem(size);
  if (problem) throw new Error(problem);
  useMap(size);
  const city: City = {
    name,
    width: size.width,
    height: size.height,
    seed: seed >>> 0,
    dice: seed >>> 0,
    week: 0,
    counting: 1,
    funds: 0,
    monthSoFar: 0,
    lastMonth: null,
    rules: structuredClone(rules),
    taxes: { low: 0, middle: 0, high: 0, shops: 0, offices: 0, works: 0 },
    fare: null,
    prices: { stadium: 0, runway: 0, pier: 0 },
    ground: new Uint8Array(SIZE),
    use: new Uint8Array(SIZE),
    kind: new Uint8Array(SIZE),
    level: new Uint8Array(SIZE),
    heritage: new Uint8Array(SIZE),
    income: new Uint8Array(SIZE),
    natural: new Uint8Array(SIZE),
    hardship: new Uint8Array(SIZE),
    outage: new Uint8Array(SIZE),
    office: new Uint8Array(SIZE),
    value: new Float32Array(SIZE),
    track: new Uint8Array(SIZE),
    powerLine: new Uint8Array(SIZE),
    bus: new Uint8Array(SIZE),
    stops: new Uint8Array(SIZE),
    buildings: [],
    ferries: [],
    trips: noTrips(),
  };
  const { money, value, business } = rulesOf(city);
  city.funds = funds ?? money.start;
  // A file can't hold anything else.
  if (!Number.isFinite(city.funds)) throw new Error("A city needs a sum of money");
  city.value.fill(value.start);
  for (const key in city.taxes) city.taxes[key as keyof City["taxes"]] = money.tax;
  for (const key in city.prices) city.prices[key as keyof City["prices"]] = business.price;
  if (map === "river") makeLand(city);
  else if (map !== "empty") for (const i of map) city.ground[i] = Ground.Water;
  return city;
}
