import { expect, test } from "vite-plus/test";
import { SCENARIO_RULES, STEPS_IN_YEAR, TICKS_IN_STEP } from "../../balance";
import { isBuilding, isZone, Tile } from "../city";
import { heldBackBy } from "../zones";
import { SCENARIOS, startScenario, stepScenario } from ".";
import { play, PLAYERS } from "./players";

// `scripts/measure-scenarios.ts` plays all eight to the end. That is too slow here.

test.each(SCENARIOS)("$name starts as a working town", ({ id }) => {
  const city = startScenario(id);
  const buildings = [...city.tiles.keys()].filter((i) => isBuilding(city.tiles[i]!));
  expect(buildings.filter((i) => !city.powered[i])).toEqual([]);
  const lots = buildings.filter((i) => isZone(city.tiles[i]!) && city.plot[i] === i);
  expect(lots.filter((i) => heldBackBy(city, i) === "road")).toEqual([]);
  expect(city.people).toBeGreaterThan(4_000);
  expect(city.outcome).toBeNull();
  expect(startScenario(id).tiles.join()).toBe(city.tiles.join());
});

test("after the meltdown, a new power plant saves the town", () => {
  expect(play("everlight", PLAYERS.everlight()).outcome).toBe("won");
});

test("it is decided in January, once every goal is met or time is up", () => {
  const january = (year: number, funds: number) => {
    const city = startScenario("pennywhistle");
    city.people = 1_000_000;
    city.funds = funds;
    city.tick = year * STEPS_IN_YEAR * TICKS_IN_STEP;
    stepScenario(city);
    return city.outcome;
  };
  const { years } = SCENARIO_RULES.pennywhistle;
  expect(january(1, 1_000_000)).toBe("won");
  expect(january(1.5, 1_000_000)).toBeNull();
  expect(january(1, 0)).toBeNull();
  expect(january(years, 0)).toBe("lost");
});

test("the people who were always there don't count as growth", () => {
  const city = startScenario("boltham");
  expect(city.years.at(-1)?.people).toBe(city.people);
});

test("the trouble strikes on time", () => {
  const city = startScenario("everlight");
  city.tick = SCENARIO_RULES.everlight.strikes[0] * TICKS_IN_STEP;
  stepScenario(city);
  expect(city.tiles).not.toContain(Tile.Nuclear);
});
