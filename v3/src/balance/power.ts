export const power = {
  makes: { coal: 700, gas: 500, nuclear: 2_000, solar: 250, wind: 30, hydro: 900 },
  /** These need something: people for waste, farm tiles for biogas. */
  waste: { most: 400, peopleEach: 100 },
  biogas: { most: 120, farmsEach: 4 },
  /** What a lot uses, by level. */
  uses: [0, 0, 1, 1, 2, 2],
};
