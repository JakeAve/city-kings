export const money = {
  start: 20_000,
  /** Dollars a year for 1,000 people, filled jobs or fields, for each percent of tax. */
  pays: { low: 4, middle: 7, high: 15, shops: 8, offices: 8, works: 7, farm: 36, business: 8 },
  tax: 8,
  /** Dollars a year for 1,000 riders a day. The game proposes it, and test cities and robots ask it. */
  fare: 50,
  mostTax: 20,
  mostFare: 500,
};
