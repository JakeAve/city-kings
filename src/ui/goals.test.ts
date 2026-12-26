import { expect, test } from "vite-plus/test";
import { startScenario } from "../sim/scenarios";
import { goalsOf, timeLeft } from "./goals";

test("a goal never looks reached before it is", () => {
  const city = startScenario("boltham");
  city.months = [{ ...city.months[0]!, crime: 95.2 }];
  city.people = 25_000;
  expect(goalsOf(city)).toMatchObject([
    { name: "Crime", now: "96", met: false },
    { name: "People", now: "25,000", met: true, part: 1 },
  ]);
});

test("the score isn't known before the first January", () => {
  expect(goalsOf(startScenario("everlight"))[0]).toMatchObject({
    now: "Not yet known",
    met: false,
  });
});

test("time left reads well", () => {
  expect([1, 12, 27].map(timeLeft)).toEqual(["1 month", "1 year", "2 years 3 months"]);
});
