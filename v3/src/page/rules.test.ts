import { expect, test } from "vite-plus/test";
import { RULES, withChanges } from "../sim";
import { leaves, withNumber } from "./rules";

test("one number of the rules can be changed and put back", () => {
  const { start } = RULES.money;
  let changes = withNumber({}, ["money", "start"], 5);
  expect(changes).toEqual({ money: { start: 5 } });
  changes = withNumber(changes, ["land", "holds", "homes", "1"], 99);
  expect(withChanges(changes).land.holds.homes).toEqual(RULES.land.holds.homes.with(1, 99));
  const different = leaves(changes).filter(({ value, base }) => value !== base);
  expect(different.map(({ path }) => path.join("."))).toEqual([
    "land.holds.homes.1",
    "money.start",
  ]);
  changes = withNumber(changes, ["land", "holds", "homes", "1"], RULES.land.holds.homes[1]!);
  expect(withNumber(changes, ["money", "start"], start)).toEqual({});
});
