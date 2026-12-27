import type { Rules } from "../balance";
import { type City, tripKey, Use } from "./city";
import { FAR, Layer, node, rideAt, type Ride, withinReach } from "./network";
import { MINUTE } from "./trips";
import type { Layout, Life } from "./world";

/** Why people without a car can't get to an open job, or to a Shop with room. `workProblemOf` says it for drivers. */
export const FOOT_PROBLEMS = ["nothingOpen", "noWay", "noStop", "tooFar", "crowded"] as const;
export type FootProblem = (typeof FOOT_PROBLEMS)[number];
type Kind = "work" | "shop";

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
  now: Uint8Array;
  /** As if nobody else were on the way. */
  empty: Uint8Array;
  ever: Uint8Array;
}
// Three searches of the whole map for each kind, made when somebody asks and kept as long as the traffic.
const reaches = new WeakMap<Life["traffic"], Partial<Record<Kind, Reach>>>();
function reachOf(rules: Rules, { net }: Layout, { traffic }: Life, kind: Kind): Reach {
  const known = reaches.get(traffic) ?? {};
  reaches.set(traffic, known);
  const places = kind === "work" ? traffic.openPlaces : traffic.openShops;
  const limit = minutesFor(rules, kind) * MINUTE;
  const empty = { ...net, now: net.time };
  return (known[kind] ??= {
    now: withinReach(net, places, limit, false),
    empty: withinReach(empty, places, limit, false),
    ever: withinReach(empty, places, FAR - 1, false),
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
  if ((kind === "work" ? traffic.openPlaces : traffic.openShops).open <= 0) return "nothingOpen";
  const { now, empty, ever } = reachOf(rules, layout, life, kind);
  const door = node(Layer.Foot, street);
  if (now[door]) return null;
  if (empty[door]) return "crowded";
  if (!ever[door]) return "noWay";
  const { first, to } = layout.net;
  for (let e = first[door]!; e < first[door + 1]!; e++) if (rideAt(to[e]!)) return "tooFar";
  return "noStop";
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
  const work = city.work.get(tripKey(home, false));
  if (city.use[home] !== Use.Homes || street < 0 || !work?.count) return null;
  const goBy = { walking: 0, metro: 0, bus: 0, ferry: 0 };
  for (const { count, path } of work.routes) {
    const rides = new Set(path.map(rideAt).filter((ride) => ride !== null));
    if (!rides.size) goBy.walking += count;
    for (const ride of rides) goBy[ride] += count;
  }
  const noShop = city.shop.get(tripKey(home, false))?.left ?? 0;
  const why = (kind: Kind) => say(rules, kind, footProblemOf(rules, layout, life, kind, street));
  return {
    people: work.count,
    goBy,
    noWork: work.left,
    whyNoWork: work.left ? why("work") : null,
    noShop,
    whyNoShop: noShop ? why("shop") : null,
  };
}

/** Everyone without a car and without a job, by the reason. */
export function footProblems(city: City, rules: Rules, layout: Layout, life: Life) {
  const people = Object.fromEntries(FOOT_PROBLEMS.map((name) => [name, 0]));
  for (const home of layout.streets.lots) {
    const left = city.work.get(tripKey(home, false))?.left;
    if (!left || city.use[home] !== Use.Homes) continue;
    const problem = footProblemOf(rules, layout, life, "work", layout.streets.door[home]!);
    if (problem) people[problem]! += left;
  }
  return people as Record<FootProblem, number>;
}
