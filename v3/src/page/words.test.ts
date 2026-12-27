import { expect, test } from "vite-plus/test";
import { dollars, fareWords, outlook } from "./words";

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
