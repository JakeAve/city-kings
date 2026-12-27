import { expect, test } from "vite-plus/test";
import { dollars, outlook } from "./words";

test("money has cents under $100, and says when it runs out or a debt is paid back", () => {
  expect([0.5, 0.06, 12, 1_234.5].map(dollars)).toEqual(["$0.50", "$0.06", "$12", "$1,235"]);
  expect(outlook(500, 1_250, null)).toBe("+$1,250 a month");
  expect(outlook(500, -100, 4.2)).toBe("−$100 a month. Runs out in 5 months");
  expect(outlook(-50, 100, null)).toBe("+$100 a month. In debt, paid back in 1 month");
  expect(outlook(-50, -10, 0)).toBe("−$10 a month. In debt");
});
