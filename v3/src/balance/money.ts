export const money = {
  start: 20_000,
  /** Dollars a year for 1,000 people, filled jobs or fields, for each percent of tax. */
  pays: { low: 4, middle: 7, high: 15, shops: 8, offices: 8, works: 7, farm: 72, business: 8 },
  /** Dollars a year for the land of each lot in use, for each percent of tax. A house has few people and still needs its street. */
  land: { low: 0.04, middle: 0.07, high: 0.15, shops: 0.07, offices: 0.07, works: 0.07 },
  tax: 8,
  /** Dollars a year for 1,000 riders a day. The game proposes it, and test cities and robots ask it. */
  fare: 50,
  mostTax: 20,
  mostFare: 500,
};
