import { expect, test } from "vite-plus/test";
import { pack } from "../src/sim";
import { type Game, replay } from "./game";
import { play } from "./play";

test("the careful robot starts poor and grows a city, and its game can be played again from a file", () => {
  const { years, broke, city, game } = play({ robot: "careful", seed: 1, years: 1, keep: true });
  expect(years.at(-1)!.people).toBeGreaterThan(5_000);
  expect(years.at(-1)!.net).toBeGreaterThan(0);
  expect(broke).toBeNull();
  const again = JSON.parse(JSON.stringify(game)) as Game;
  expect(pack(replay(again))).toBe(city);
});
