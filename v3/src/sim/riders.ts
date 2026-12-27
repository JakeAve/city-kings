import type { Rules } from "../balance";
import { type City, tripKey, Use } from "./city";
import { Layer, type Network, node, rideAt, seek, travel } from "./network";
import { fareTime } from "./transit";
import { MINUTE, roomOf } from "./trips";
import type { Layout, Life } from "./world";

export interface Riders {
  now: number;
  later: number;
  /** Dollars a month: the fares they would pay, and the whole city's money with them. */
  fares: number;
  net: number;
}

/** The same network, where getting on and off feels this much longer. */
function withFare(net: Network, more: number): Network {
  const extra = net.extra.slice();
  for (let at = 0; at + 1 < net.first.length; at++)
    for (let e = net.first[at]!; e < net.first[at + 1]!; e++)
      if ((rideAt(at) === null) !== (rideAt(net.to[e]!) === null)) extra[e]! += more;
  return { ...net, extra };
}

/** About how many would ride for another fare. It asks some homes where they would go, one by one, and moves nobody. */
export function ridersWith(
  city: City,
  rules: Rules,
  layout: Layout,
  { traffic }: Life,
  fare: number,
): Omit<Riders, "net"> | null {
  const { net, streets } = layout;
  const more = fareTime(rules, fare) - fareTime(rules, city.fare);
  const homes = streets.lots.filter((i) => city.use[i] === Use.Homes && city.level[i]);
  if (city.fare === null || !homes.length) return null;
  const { workMinutes, shopMinutes } = rules.trips;
  const room = roomOf(city, rules, layout);
  const tried = withFare(net, more);
  // Lots are in the city's own random order, so the first ones live all over it.
  const asked = more ? homes.slice(0, rules.transit.asked) : [];
  let [before, after] = [0, 0];
  for (const home of asked)
    for (const kind of ["work", "shop"] as const)
      for (const hasCar of [true, false]) {
        const trip = city[kind].get(tripKey(home, hasCar));
        if (!trip?.count) continue;
        const limit = Math.round((kind === "work" ? workMinutes : shopMinutes) * MINUTE);
        const door = streets.door[home]!;
        // They leave their places, look for new ones, and take the old ones again.
        travel(net, trip.routes, -1);
        room[kind].giveBack(trip.routes);
        const ridersOn = (each: Network) =>
          seek(each, room[kind], node(Layer.Foot, door), trip.count, hasCar, limit)
            .routes.filter(({ path }) => path.some(rideAt))
            .reduce((sum, { count }) => sum + count, 0);
        before += ridersOn(net);
        after += ridersOn(tried);
        travel(net, trip.routes, 1);
        room[kind].take(trip.routes);
      }
  const now = traffic.fares;
  const later = Math.round(
    before ? (now * after) / before : now + (after * homes.length) / Math.max(1, asked.length),
  );
  return { now, later, fares: ((later / 1000) * fare) / 12 };
}
