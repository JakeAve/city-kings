import type { Rules } from "../balance";
import { type City, density, Use } from "./city";
import { type Cover, coverOf } from "./cover";
import { crimeOf } from "./crime";
import { each, spread, wider } from "./fields";
import { plotOf } from "./land";
import { topOf } from "./levels";
import { loadAt } from "./network";
import type { Traffic } from "./trips";
import type { Due } from "./turns";
import type { Layout } from "./world";

/** What is around each tile. */
export interface Surroundings {
  /** Levels of homes, Shops and offices nearby, near ones counting more, and of Shops and offices alone. */
  crowd: Float32Array;
  shops: Float32Array;
  /** Points of land value that pollution takes. */
  pollution: Float32Array;
  cover: Cover;
  /** How far the lots around are built, from 0 to 1. */
  neighbors: Float32Array;
  crime: Float32Array;
}

/** How much crime a home brings after so many weeks without power, water or work, from 0 to 1. */
function troubleOf({ income }: Rules, weeks: number): number {
  const [from, to] = income.hardship.crime as [number, number];
  return Math.max(0, Math.min(1, (weeks - from) / (to - from)));
}

/** With `due` it is only worked out where that says. */
export function surroundingsOf(
  city: City,
  rules: Rules,
  layout: Layout,
  traffic: Traffic,
  due?: Due,
): Surroundings {
  const areas = due?.areas ?? layout.built;
  const dirtyAreas = due ? [...areas, ...due.districts.watched] : areas;
  const { crowd: crowdRule, shopsAround, pollution: dirt } = rules.value;
  const { door } = layout.streets;
  const levelOf = (i: number) => (door[i]! >= 0 ? city.level[i]! : 0);
  const levels = each(wider(areas, crowdRule.reach), (i) =>
    city.use[i] === Use.Homes || city.use[i] === Use.Shops ? levelOf(i) : 0,
  );
  const shopLevels = each(wider(areas, shopsAround.reach), (i) =>
    city.use[i] === Use.Shops ? levelOf(i) : 0,
  );
  // Cars are on the first layer of the network, whose nodes are the tiles themselves.
  const dirty = each(wider(dirtyAreas, dirt.reach), (i) => {
    if (city.use[i] === Use.Works) return levelOf(i) * dirt.works[density(city, i)];
    if (city.use[i] !== Use.Road) return 0;
    return Math.min(dirt.mostRoad, loadAt(layout.net, i) / dirt.traffic);
  });
  for (const building of city.buildings)
    for (const i of plotOf(rules, building)) dirty[i] = rules.buildings[building.type].pollution;
  for (const { zone, tiles } of layout.sites)
    for (const i of tiles) dirty[i] = rules.land[zone].pollution;

  const crowd = spread(levels, crowdRule.reach, areas);
  const near = spread(dirty, dirt.reach, dirtyAreas);
  const cover = coverOf(city, rules, layout, areas);
  const { reach } = rules.value.neighbors;
  const isLot = (i: number) =>
    door[i]! >= 0 && city.use[i]! >= Use.Homes && city.use[i]! <= Use.Works;
  const wide = wider(areas, reach);
  const lots = spread(
    each(wide, (i) => (isLot(i) ? 1 : 0)),
    reach,
    areas,
  );
  const built = spread(
    each(wide, (i) => (isLot(i) ? city.level[i]! / topOf(city, rules, i) : 0)),
    reach,
    areas,
  );
  const { troubleReach } = rules.crime;
  const trouble = spread(
    each(wider(areas, troubleReach), (i) => troubleOf(rules, city.hardship[i]!)),
    troubleReach,
    areas,
  );
  return {
    crowd,
    shops: spread(shopLevels, shopsAround.reach, areas),
    pollution: each(dirtyAreas, (i) =>
      near[i] ? dirt.most * (1 - Math.exp((-near[i]! * dirt.each) / dirt.most)) : 0,
    ),
    cover,
    neighbors: each(areas, (i) => (lots[i] ? Math.min(1, built[i]! / lots[i]!) : 0)),
    crime: crimeOf(rules, crowd, traffic.jobless, trouble, cover.police, areas, !due),
  };
}
