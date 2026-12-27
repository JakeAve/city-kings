import type { Rules } from "../balance";
import { type City, Use } from "./city";
import { timesTo } from "./flow";
import { FAR, footOf, nextNodes, type Ride, rideAt, tileOf } from "./network";
import { type Kind, limitOf, sizeOf, withoutCar } from "./trips";
import type { Layout, Life } from "./world";

/** Why people without a car can't get to an open job, or to a Shop with room. `workProblemOf` says it for drivers. */
export const FOOT_PROBLEMS = ["nothingOpen", "noWay", "noStop", "tooFar", "crowded"] as const;
export type FootProblem = (typeof FOOT_PROBLEMS)[number];

export interface WithoutCar {
  people: number;
  /** How they go to work. Someone who changes counts for each. */
  goBy: Record<"walking" | Ride, number>;
  /** People who find no job, and why. */
  noWork: number;
  whyNoWork: string | null;
  /** Of those who go shopping: how many find no Shop, and why. */
  noShop: number;
  whyNoShop: string | null;
}

interface Reach {
  now: Uint16Array;
  /** As if nobody else were on the way. */
  empty: Uint16Array;
  ever: Uint16Array;
}
// Three searches of the whole map for each kind, made when somebody asks and kept as long as the traffic.
const reaches = new WeakMap<Life["traffic"], Partial<Record<Kind, Reach>>>();
function reachOf(rules: Rules, { net }: Layout, { traffic }: Life, kind: Kind): Reach {
  const known = reaches.get(traffic) ?? {};
  reaches.set(traffic, known);
  if (known[kind]) return known[kind];
  const [open, limit] = [traffic.open[kind], limitOf(rules, kind)];
  return (known[kind] = {
    now: timesTo(net, open, 1, limit, false),
    empty: timesTo(net, open, 1, limit, false, net.time),
    ever: timesTo(net, open, 1, FAR - 1, false, net.time),
  });
}
const minutesFor = ({ trips }: Rules, kind: Kind) =>
  kind === "work" ? trips.workMinutes : trips.shopMinutes;

/** What keeps people without a car on this street from work or Shops, or null if they can get there. */
export function footProblemOf(
  rules: Rules,
  layout: Layout,
  life: Life,
  kind: Kind,
  street: number,
): FootProblem | null {
  const { traffic } = life;
  if (traffic.left[kind] < 1) return "nothingOpen";
  const { now, empty, ever } = reachOf(rules, layout, life, kind);
  const door = footOf(layout.net, street);
  if (now[door]! < FAR) return null;
  if (empty[door]! < FAR) return "crowded";
  if (ever[door] === FAR) return "noWay";
  return nextNodes(layout.net, layout.net.nodeAt[door]!).some(rideAt) ? "tooFar" : "noStop";
}

function say(rules: Rules, kind: Kind, problem: FootProblem | null): string {
  const minutes = minutesFor(rules, kind);
  const [place, places] =
    kind === "work" ? ["an open job", "open jobs"] : ["a Shop with room", "Shops with room"];
  switch (problem) {
    case "nothingOpen":
      return kind === "work" ? "No job in the city is open" : "No Shop in the city has room";
    case "noWay":
      return `Nothing leads to ${place}: no street, bus, metro or ferry`;
    case "noStop":
      return `Walking to ${place} takes more than ${minutes} minutes, and no bus stop, station or dock is near`;
    case "tooFar":
      return `There is a stop near, but the way to ${place} takes more than ${minutes} minutes`;
    case "crowded":
      return `Traffic and full buses or ferries make the way to ${place} longer than ${minutes} minutes`;
    default:
      return `There are ${places} in reach now, and they will look again soon`;
  }
}

/** The people of a home who have no car. */
export function withoutCarAt(
  city: City,
  rules: Rules,
  layout: Layout,
  life: Life,
  home: number,
): WithoutCar | null {
  const street = layout.streets.door[home]!;
  if (city.use[home] !== Use.Homes || street < 0) return null;
  const people = withoutCar(city, rules, home, sizeOf(city, rules, home));
  if (!people) return null;
  const { net, trips } = layout;
  const { crowd, looking } = life.traffic;
  const at = footOf(net, street);
  // All of a street go the same ways, and this is the part of them who live here.
  const share = people / crowd.onFoot[at]!;
  const [noWork, noShop] = (["work", "shop"] as const).map((kind) =>
    Math.round(looking[kind].onFoot[at]! * share),
  ) as [number, number];
  const { metro, bus, ferry } = trips.work;
  const by = (ride: Float32Array) => ride[at]! * share;
  const riding = by(metro) + by(bus) + by(ferry);
  const goBy = {
    walking: Math.max(0, people - noWork - riding),
    metro: by(metro),
    bus: by(bus),
    ferry: by(ferry),
  };
  for (const ride of ["walking", "metro", "bus", "ferry"] as const)
    goBy[ride] = Math.round(goBy[ride]);
  const why = (kind: Kind) => say(rules, kind, footProblemOf(rules, layout, life, kind, street));
  return {
    people,
    goBy,
    noWork,
    whyNoWork: noWork ? why("work") : null,
    noShop,
    whyNoShop: noShop ? why("shop") : null,
  };
}

/** Everyone without a car and without a job, by the reason. */
export function footProblems(rules: Rules, layout: Layout, life: Life) {
  const people = Object.fromEntries(FOOT_PROBLEMS.map((name) => [name, 0]));
  const { onFoot } = life.traffic.looking.work;
  for (const at of layout.net.feet) {
    if (!onFoot[at]) continue;
    const problem = footProblemOf(rules, layout, life, "work", tileOf(layout.net.nodeAt[at]!));
    if (problem) people[problem]! += onFoot[at]!;
  }
  for (const problem of FOOT_PROBLEMS) people[problem] = Math.round(people[problem]!);
  return people as Record<FootProblem, number>;
}
