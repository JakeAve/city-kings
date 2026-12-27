import { expect, test } from "vite-plus/test";
import { act, explain, newCity, tileAt, TOOLS } from "../sim";
import { leaves } from "./rules";
import { dollars, fareWords, label, line, number, outlook, tileWords, words } from "./words";

test("money has cents under $100, and says when it runs out or a debt is paid back", () => {
  expect([0.5, 0.06, 12, 1_234.5].map(dollars)).toEqual(["$0.50", "$0.06", "$12", "$1,235"]);
  expect(outlook(500, 1_250, null)).toBe("+$1,250 a month");
  expect(outlook(500, -100, 4.2)).toBe("−$100 a month. Runs out in 5 months");
  expect(outlook(-50, 100, null)).toBe("+$100 a month. In debt, paid back in 1 month");
  expect(outlook(-50, -10, 0)).toBe("−$10 a month. In debt");
});

test("another fare says how many riders it loses or brings, and what is left of the money", () => {
  const say = (now: number, later: number) => fareWords({ now, later, fares: 40, net: -5 });
  const rest = ". Fares then bring $40 a month, and the city has −$5";
  expect(say(4_000, 2_800)).toBe(`About 1,200 of 4,000 riders stop${rest}`);
  expect(say(4_000, 4_500)).toBe(`About 500 more people ride, besides the 4,000 now${rest}`);
  expect(say(4_000, 4_000)).toBe(`About as many ride as now, 4,000 a day${rest}`);
  expect(say(0, 0)).toBe(`Nobody rides${rest}`);
});

test("no code words: names, tiles and minutes read as plain English", () => {
  expect(TOOLS.map(({ name }) => words(name)).filter((name) => /[a-z][A-Z\d]/.test(name))).toEqual(
    [],
  );
  expect(["track: rail", "build: police1", "landValue"].map(words)).toEqual([
    "Track: Rail",
    "Build: Small police station",
    "Land value",
  ]);
  expect(line("noJobs")).toBe("No job is open");
  expect(line("It needs a street")).toBe("It needs a street");
  expect([line(tileAt(60, 24), "street"), line(-1, "street")]).toEqual(["60, 24", "none"]);
  expect([line(29, "time"), number(-0.001)]).toEqual(["9.67 minutes", "0"]);
});

test("a tile first says why it doesn't grow", () => {
  const city = newCity({ name: "Test", seed: 1, map: "empty" });
  act(city, { do: "zone", use: "homes", density: "light", from: [5, 5], to: [6, 5] });
  const say = () => tileWords(explain(city, tileAt(5, 5)));
  const homes = "Homes, light density, level 0";
  expect(say()).toEqual([homes, "It needs a street within 3 tiles"]);
  act(city, { do: "road", kind: "road", from: [4, 6], to: [9, 6] });
  expect(say()[1]).toContain("no job in the city is open");
  expect(say()[2]).toBe("Power: The city has no power plant");
});

test("a rule keeps its own name, also when a report uses that name for something else", () => {
  const names = leaves({}).map(({ path }) => path.map(words).join(", "));
  expect(names).toContain("Sites, Airport, Runway, Long");
  expect(names).toContain("Buildings, Coal power plant, Price");
  expect(label("long")).toBe("Nine in ten travel less than, minutes");
});
