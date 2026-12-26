import type { Rules } from "../balance";
import { type Building, type City, Use } from "./city";
import type { Supply } from "./growth";
import type { Layout, Life } from "./world";

/** What a building makes now. */
export function powerFrom(city: City, rules: Rules, { traffic }: Life, { type }: Building): number {
  const { makes, waste, biogas } = rules.power;
  if (type === "waste") return Math.min(waste.most, traffic.people / waste.peopleEach);
  if (type === "biogas") {
    const farms = city.use.reduce((sum, use) => sum + (use === Use.Farm ? 1 : 0), 0);
    return Math.min(biogas.most, farms / biogas.farmsEach);
  }
  return type in makes ? makes[type as keyof typeof makes] : 0;
}

// ponytail: every paved road counts as joined to every plant. The power story makes it run along roads.
export function powerOf(city: City, rules: Rules, layout: Layout, life: Life): Supply {
  return {
    makes: city.buildings.reduce((sum, each) => sum + powerFrom(city, rules, life, each), 0),
    uses: layout.streets.lots.reduce((sum, i) => sum + rules.power.uses[city.level[i]!]!, 0),
  };
}
