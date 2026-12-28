import type { Rules } from "../balance";
import { type City, HEIGHT, SIZE, tileAt, WIDTH, xOf, yOf } from "./city";
import type { Area } from "./fields";
import { plotOf } from "./land";
import { arrivalsOf } from "./visitors";
import type { Kind } from "./trips";
import type { Layout } from "./world";

// Hardly anything changes in most of a big city from week to week. So above the first line the map is cut into districts, and
// a quiet one is counted every few weeks: its lots then change as much as in all those weeks. What the whole city shares,
// such as money, traffic and who has work, is right every week.

/** What a city that is counted in turns remembers. It is saved. The lists have one number for each district, row by row. */
export interface Turns {
  /** The week that was counted last. */
  last: number[];
  /** The last week in which the player changed something here or near. */
  touched: number[];
  /** The last week in which the player changed the taxes, which are felt everywhere. */
  taxed: number;
  /** Lots that got bigger or smaller since `last`, and 1 where that was so much that the next week is counted too. */
  changed: number[];
  busy: number[];
  /** The harvest of each farm when it was counted last, from 0 to 1, by its first tile. */
  harvest: Record<number, number>;
  /** What each lot waits for: bits of `Waits`. */
  waits: Uint8Array;
}
export const Waits = {
  /** It has all it needs, and grows in the next week for that. */
  Grows: 1,
  /** It opens as an office. */
  AsOffice: 2,
  /** People would move in if they had a job. */
  ForJobs: 4,
} as const;

/** What is counted this week. */
export interface Due {
  turns: Turns;
  /** By district: the weeks since it was counted, or 0 where it isn't now, and how many of them count for growing. */
  weeks: number[];
  grows: number[];
  /** The lots that are counted, in the city's own order. */
  lots: number[];
  /** Farms that are counted. */
  farms: Set<Layout["farms"][number]>;
  /** Where the week needs to know what is around a tile. */
  areas: Area[];
  districts: Districts;
  /** People look for work or for Shops at the end of this week, for so many weeks, or not. */
  looks: Record<Kind, number | false>;
  /** Homes grow now. The first lots of a street open now. */
  isForHomes: boolean;
  isForFirsts: boolean;
}

/** What the map alone says about its districts. */
export interface Districts {
  /** The district of each tile, and how many lots each has. */
  of: Uint16Array;
  size: number[];
  /** Where every week needs the pollution and the Shops nearby: at pumps, and where visitors come. */
  watched: Area[];
}
function districtsIn(city: City, rules: Rules, layout: Layout): Districts {
  const of = Uint16Array.from({ length: SIZE }, (_, i) => districtOf(rules, i));
  const size = Array.from({ length: countOf(rules) }, () => 0);
  for (const i of layout.streets.lots) size[of[i]!]!++;
  // In small squares, because these are few tiles all over the map.
  const { block } = rules.counting;
  const corners = new Set<number>();
  const watch = (i: number) => {
    corners.add(tileAt(xOf(i) - (xOf(i) % block), yOf(i) - (yOf(i) % block)));
  };
  for (const building of city.buildings)
    if (building.type === "pump" || building.type.startsWith("stadium"))
      plotOf(rules, building).forEach(watch);
  arrivalsOf(city, rules, layout).sights.forEach(watch);
  return { of, size, watched: [...corners].map((i) => squareAt(xOf(i), yOf(i), block)) };
}

const across = ({ counting }: Rules) => Math.ceil(WIDTH / counting.district);
const countOf = (rules: Rules) => across(rules) * Math.ceil(HEIGHT / rules.counting.district);
const districtOf = (rules: Rules, i: number) =>
  Math.floor(yOf(i) / rules.counting.district) * across(rules) +
  Math.floor(xOf(i) / rules.counting.district);
const squareAt = (x: number, y: number, side: number): Area => ({
  x,
  y,
  right: Math.min(WIDTH, x + side),
  bottom: Math.min(HEIGHT, y + side),
});
function areaOf(rules: Rules, district: number): Area {
  const { district: side } = rules.counting;
  return squareAt(
    (district % across(rules)) * side,
    Math.floor(district / across(rules)) * side,
    side,
  );
}

/** Every district was counted last week, and waits for its turn. So what a new level changes comes over some weeks. */
function newTurns(city: City, rules: Rules): Turns {
  const each = (n: number) => Array.from({ length: countOf(rules) }, () => n);
  return {
    last: each(city.week - 1),
    touched: each(0),
    taxed: 0,
    changed: each(0),
    busy: each(0),
    harvest: {},
    waits: new Uint8Array(city.use.length),
  };
}

/** The districts whose turn it is, or undefined in a city where all is counted every week. */
export function dueNow(city: City, rules: Rules, layout: Layout): Due | undefined {
  if (city.counting === 1) return undefined;
  // A file of before has no turns yet, and other rules can make other districts.
  if (city.turns?.last.length !== countOf(rules)) city.turns = newTurns(city, rules);
  const { turns, week } = city;
  const { counting } = rules;
  const [every, ask] = [counting.every, counting.ask].map((all) => all[city.counting - 1]!) as [
    number,
    number,
  ];
  const look = {
    work: counting.look.work[city.counting - 1]!,
    shop: counting.look.shop[city.counting - 1]!,
  };
  const isTurn = (each: number, later: number) => (week + later) % each === 0;
  const since = turns.touched.map((touched) => week - Math.max(touched, turns.taxed));
  const weeks = turns.last.map((last, n) => {
    const isBusy = turns.busy[n] || since[n]! < every;
    return isBusy || (week + n) % every === 0 ? week - last : 0;
  });
  // A park of today isn't paid as if it had stood there for weeks.
  const grows = weeks.map((n, at) => Math.min(n, since[at]! + 1));
  const districts = (layout.districts ??= districtsIn(city, rules, layout));
  const { of } = districts;
  const lots = layout.streets.lots.filter((i) => weeks[of[i]!]);
  const farms = new Set(
    layout.farms.filter(
      ({ tiles: [first] }) => weeks[of[first!]!] || turns.harvest[first!] === undefined,
    ),
  );
  const near = new Set<number>();
  weeks.forEach((n, at) => n && near.add(at));
  for (const { tiles } of farms) for (const i of tiles) near.add(of[i]!);
  return {
    turns,
    weeks,
    grows,
    lots,
    farms,
    areas: [...near].map((at) => areaOf(rules, at)),
    districts,
    looks: {
      work: isTurn(look.work, 0) && look.work,
      // In between, so that no week has all of it.
      shop: isTurn(look.shop, look.shop >> 1) && look.shop,
    },
    isForHomes: isTurn(ask, 0),
    isForFirsts: isTurn(ask, ask >> 1),
  };
}

/** Say this after the lots of a week grew. Where much changed, the next week is counted too. */
export function endTurn(city: City, rules: Rules, { turns, weeks, districts }: Due) {
  weeks.forEach((n, at) => {
    if (!n) return;
    turns.busy[at] = turns.changed[at]! > rules.counting.much * districts.size[at]! * n ? 1 : 0;
    turns.changed[at] = 0;
    turns.last[at] = city.week;
  });
}

/** The player changed something at these tiles, so what is around them is counted every week for a while. */
export function touch(city: City, rules: Rules, tiles: Iterable<number>) {
  const { turns } = city;
  if (!turns) return;
  const { near, district } = rules.counting;
  const [columns, rows] = [across(rules), turns.touched.length / across(rules)];
  const at = (n: number, count: number) =>
    Math.min(count - 1, Math.max(0, Math.floor(n / district)));
  for (const i of tiles) {
    const [x, y] = [xOf(i), yOf(i)];
    for (let row = at(y - near, rows); row <= at(y + near, rows); row++)
      for (let column = at(x - near, columns); column <= at(x + near, columns); column++)
        turns.touched[row * columns + column] = city.week;
  }
}
