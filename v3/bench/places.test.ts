import { expect, test } from "vite-plus/test";
import { RULES } from "../src/sim/index";
import { counts, PLACES, type Plant, play } from "./places";

// Only the small places, their strongest rivals, and four years. `plants.ts` plays all plants in all eight.
test.each<[string, [Plant, number][]]>([
  [
    "hamlet",
    [
      ["wind", 1],
      ["gas", 1],
    ],
  ],
  [
    "farm town",
    [
      ["biogas", 1],
      ["wind", 4],
      ["gas", 1],
    ],
  ],
])("the right plant is the best choice for a %s", (place, plants) => {
  const [own, ...others] = plants.map(([plant, count]) =>
    play({ place, plant, count, seed: 1, tries: {} }, 4)!,
  );
  expect(plants[0]![0]).toBe(PLACES.find(({ id }) => id === place)!.best);
  for (const other of others) {
    expect(own!.money).toBeGreaterThan(other.money);
    expect(own!.people).toBeGreaterThan(other.people * 0.95);
  }
});

// In a metropolis three coal plants cost less, but take room and spoil the land. Only the script sees that.
test.each<[string, Plant[]]>([
  ["clean suburb", ["solar", "wind", "gas", "coal"]],
  ["young town", ["gas", "wind", "solar", "coal"]],
  ["works town", ["coal", "gas", "solar", "nuclear"]],
  ["river town", ["hydro", "coal", "gas", "nuclear"]],
  ["crowded city", ["waste", "gas", "coal", "solar", "wind"]],
])("ten years of enough power cost least with the right plant in a %s", (id, plants) => {
  const place = PLACES.find((each) => each.id === id)!;
  const { power, buildings } = RULES;
  const makes = { ...power.makes, waste: power.waste.most, biogas: power.biogas.most };
  const cost = (plant: Plant) => {
    const { price, upkeep } = buildings[plant];
    return (counts(place, plant, makes)[0] ?? Infinity) * (price + 10 * upkeep);
  };
  const [own, ...others] = plants.map(cost);
  expect(plants[0]).toBe(place.best);
  expect(own).toBeLessThan(Math.min(...others));
});
