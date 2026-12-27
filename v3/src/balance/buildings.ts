/** `size` is the side of the square plot. Upkeep is dollars a year. `pollution` is for each of its tiles. */
export const buildings = {
  coal: { size: 4, price: 3_000, upkeep: 120, pollution: 6 },
  gas: { size: 3, price: 2_000, upkeep: 180, pollution: 1.5 },
  nuclear: { size: 4, price: 10_000, upkeep: 350, pollution: 0 },
  solar: { size: 4, price: 3_000, upkeep: 40, pollution: 0 },
  wind: { size: 2, price: 400, upkeep: 8, pollution: 0 },
  hydro: { size: 4, price: 6_000, upkeep: 60, pollution: 0 },
  waste: { size: 3, price: 3_000, upkeep: 40, pollution: 2 },
  biogas: { size: 2, price: 900, upkeep: 25, pollution: 0.5 },
  pump: { size: 2, price: 400, upkeep: 20, pollution: 0 },
  police1: { size: 2, price: 250, upkeep: 60, pollution: 0 },
  police2: { size: 3, price: 500, upkeep: 100, pollution: 0 },
  police3: { size: 4, price: 1_200, upkeep: 200, pollution: 0 },
  fire1: { size: 2, price: 250, upkeep: 60, pollution: 0 },
  fire2: { size: 3, price: 500, upkeep: 100, pollution: 0 },
  fire3: { size: 4, price: 1_200, upkeep: 200, pollution: 0 },
  stadium1: { size: 3, price: 2_000, upkeep: 160, pollution: 0 },
  stadium2: { size: 4, price: 5_000, upkeep: 400, pollution: 0 },
  stadium3: { size: 6, price: 12_000, upkeep: 900, pollution: 0 },
  runway: { size: 6, price: 4_500, upkeep: 500, pollution: 2 },
  pier: { size: 4, price: 1_500, upkeep: 120, pollution: 1.5 },
};
/** Pumps and piers need water within this many tiles. */
export const shore = { reach: 3 };
