import { expect, test } from "vite-plus/test";
import { RULES } from "../balance";
import { TOOLS } from "../sim";
import { GROUPS, priceOf } from "./catalog";

test("every tool of the engine is on the screen once, with a price", () => {
  const shown = GROUPS.flatMap((group) => group.kinds.flatMap((kind) => kind.tools));
  expect([...shown].sort()).toEqual(TOOLS.map((tool) => tool.name).sort());
  for (const name of shown) {
    const { price, upkeep } = priceOf(RULES, name);
    expect(price + upkeep, name).toSatisfy(Number.isFinite);
  }
});
