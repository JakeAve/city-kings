import type { Rules } from "../balance";
import { type City, density, SIZE, Use } from "./city";
import { type Cover, coverOf } from "./cover";
import { crimeOf } from "./crime";
import { spread } from "./fields";
import { plotOf } from "./land";
import { loadAt } from "./network";
import type { Traffic } from "./trips";
import type { Layout } from "./world";

/** What is around each tile. */
export interface Surroundings {
  /** Levels of homes and Shops nearby, near ones counting more, and of Shops alone. */
  crowd: Float32Array;
  shops: Float32Array;
  /** Points of land value that pollution takes. */
  pollution: Float32Array;
  cover: Cover;
  crime: Float32Array;
}

export function surroundingsOf(
  city: City,
  rules: Rules,
  layout: Layout,
  traffic: Traffic,
): Surroundings {
  const { crowd: crowdRule, shopsAround, pollution: dirt } = rules.value;
  const [dirty, levels, shopLevels] = [
    new Float32Array(SIZE),
    new Float32Array(SIZE),
    new Float32Array(SIZE),
  ];
  for (const i of layout.streets.inRows) {
    const [use, level] = [city.use[i], city.level[i]!];
    if (use === Use.Works) dirty[i] = level * dirt.works[density(city, i)];
    if (use === Use.Homes || use === Use.Shops) levels[i] = level;
    if (use === Use.Shops && !city.office[i]) shopLevels[i] = level;
  }
  for (const building of city.buildings)
    for (const i of plotOf(rules, building)) dirty[i] = rules.buildings[building.type].pollution;
  for (const { zone, tiles } of layout.sites)
    for (const i of tiles) dirty[i] = rules.land[zone].pollution;
  // Cars are on the first layer of the network, whose nodes are the tiles themselves.
  for (let i = 0; i < SIZE; i++)
    if (city.use[i] === Use.Road)
      dirty[i] = Math.min(dirt.mostRoad, loadAt(layout.net, i) / dirt.traffic);

  const crowd = spread(levels, crowdRule.reach);
  const cover = coverOf(city, rules, layout);
  return {
    crowd,
    shops: spread(shopLevels, shopsAround.reach),
    pollution: spread(dirty, dirt.reach).map((n) =>
      n ? dirt.most * (1 - Math.exp((-n * dirt.each) / dirt.most)) : 0,
    ),
    cover,
    crime: crimeOf(rules, crowd, traffic.jobless, cover.police),
  };
}
