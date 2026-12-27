import type { Rules } from "../balance";
import { noGoers } from "./flow";
import { type Network, rideAt, withLonger } from "./network";
import { fareTime } from "./transit";
import { fullOf, KINDS, limitOf, sendAll } from "./trips";
import type { Layout, Life } from "./world";

export interface Riders {
  now: number;
  later: number;
  /** Dollars a month: the fares they would pay, and the whole city's money with them. */
  fares: number;
  net: number;
}

/** The same network, where getting on and off feels this much longer. */
const withFare = (net: Network, more: number) =>
  withLonger(net, (a, b) => ((rideAt(a) === null) !== (rideAt(b) === null) ? more : 0));

/** About how many would ride for another fare. It sends everybody out from home once with each, and moves nobody. */
export function ridersWith(
  rules: Rules,
  { net }: Layout,
  { traffic }: Life,
  from: number | null,
  fare: number,
): Omit<Riders, "net"> | null {
  const { crowd } = traffic;
  if (from === null || !crowd.people) return null;
  const more = fareTime(rules, fare) - fareTime(rules, from);
  const ridersOn = (each: Network) => {
    let riders = 0;
    for (const kind of KINDS) {
      const goers = noGoers(net.nodeAt.length);
      const share = crowd.goes[kind];
      const [onFoot, byCar] = [crowd.onFoot, crowd.byCar].map((all) => all.map((n) => n * share));
      const size = crowd.size[kind];
      const look = { onFoot: onFoot!, byCar: byCar!, room: size.slice(), size };
      const all = { ...look, limit: limitOf(rules, kind), full: fullOf(rules, 1) };
      sendAll(each, rules, all, goers, crowd.people);
      for (const n of goers.boards) riders += n;
    }
    return riders;
  };
  const now = traffic.fares;
  const [before, after] = more ? [ridersOn(net), ridersOn(withFare(net, more))] : [1, 1];
  const later = Math.round(before ? (now * after) / before : now + after);
  return { now: Math.round(now), later, fares: ((later / 1000) * fare) / 12 };
}
