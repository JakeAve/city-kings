import { expect, test } from "vite-plus/test";
import { SLOW } from "../bench/quick";
import { pack } from "../src/sim";
import { type Game, replay } from "./game";
import { play } from "./play";

test("the careful robot starts poor and grows a city, and its game can be played again from a file", () => {
  const { years, broke, city, game } = play({ robot: "careful", seed: 1, years: 1, keep: true });
  expect(years.at(-1)!.people).toBeGreaterThan(2_000);
  expect(years.at(-1)!.net).toBeGreaterThan(0);
  expect(broke).toBeNull();
  const again = JSON.parse(JSON.stringify(game)) as Game;
  expect(pack(replay(again))).toBe(city);
});

test("a start is quick but not instant, and care pays while carelessness only slows a city down", () => {
  const [careful, careless] = (["careful", "careless"] as const).map(
    (robot) => play({ robot, seed: 3, years: 3, rules: SLOW }).years,
  );
  expect(careful![1]!.people).toBeLessThan(8_000);
  expect(careful![3]!.people).toBeGreaterThan(2 * careful![1]!.people);
  expect(careful![3]!.people).toBeGreaterThan(1.3 * careless![3]!.people);
  expect(careless![3]!.people).toBeGreaterThan(1_500);
  expect(careless![3]!.net).toBeGreaterThan(0);
});
