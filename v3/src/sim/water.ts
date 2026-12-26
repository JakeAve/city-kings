import type { Rules } from "../balance";
import type { City } from "./city";
import type { Supply } from "./growth";
import type { Layout } from "./world";

// ponytail: one sum for the whole city, as for power. The water story makes it run along roads.
export function waterOf(city: City, rules: Rules, layout: Layout): Supply {
  return {
    makes: city.buildings.filter(({ type }) => type === "pump").length * rules.water.pump,
    uses: layout.streets.lots.reduce((sum, i) => sum + rules.water.uses[city.level[i]!]!, 0),
  };
}
