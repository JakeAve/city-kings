/** `size` is the side of the square plot. Upkeep is dollars a year. `pollution` is for each of its tiles. */
export const buildings = {
  coal: { size: 4, price: 3_000, upkeep: 120, pollution: 6 },
  gas: { size: 3, price: 2_000, upkeep: 180, pollution: 1.5 },
  nuclear: { size: 4, price: 10_000, upkeep: 350, pollution: 0 },
  solar: { size: 4, price: 3_000, upkeep: 40, pollution: 0 },
  wind: { size: 2, price: 400, upkeep: 8, pollution: 0 },
  hydro: { size: 4, price: 6_000, upkeep: 60, pollution: 0 },
  waste: { size: 3, price: 2_800, upkeep: 40, pollution: 2 },
  biogas: { size: 2, price: 900, upkeep: 25, pollution: 0.5 },
  pump: { size: 2, price: 400, upkeep: 20, pollution: 0 },
  tower: { size: 2, price: 300, upkeep: 15, pollution: 0 },
  treatment: { size: 3, price: 2_000, upkeep: 80, pollution: 0 },
  police1: { size: 1, price: 250, upkeep: 40, pollution: 0 },
  police2: { size: 2, price: 800, upkeep: 140, pollution: 0 },
  police3: { size: 3, price: 3_500, upkeep: 500, pollution: 0 },
  fire1: { size: 1, price: 250, upkeep: 40, pollution: 0 },
  fire2: { size: 2, price: 800, upkeep: 140, pollution: 0 },
  fire3: { size: 3, price: 3_500, upkeep: 500, pollution: 0 },
  stadium1: { size: 3, price: 2_000, upkeep: 160, pollution: 0 },
  stadium2: { size: 4, price: 4_500, upkeep: 340, pollution: 0 },
  stadium3: { size: 6, price: 9_600, upkeep: 700, pollution: 0 },
};
/**
 * Jobs that the city pays: its upkeep stands for their pay. For each building, station, bus stop (its drivers) and ferry
 * dock. What isn't here has none, such as parks, wind mills and water towers. Stadiums, airports and seaports are in
 * `business`.
 */
export const cityJobs = {
  coal: 150,
  gas: 60,
  nuclear: 400,
  solar: 10,
  hydro: 40,
  waste: 60,
  biogas: 15,
  pump: 10,
  treatment: 40,
  police1: 40,
  police2: 140,
  police3: 500,
  fire1: 40,
  fire2: 140,
  fire3: 500,
  station: 20,
  busStop: 3,
  dock: 10,
};
/**
 * Pumps and piers need water within `reach` tiles. For a pump or a dam it is one piece of at least `least` tiles, as all
 * water of a new map is, so that a hole in the ground is no river.
 */
export const shore = { reach: 3, least: 20 };
