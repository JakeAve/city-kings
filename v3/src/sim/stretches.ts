import { type Goers, type Look, noGoers, ON_THE_WAY } from "./flow";
import { CAR, Layer, layerOf, MINUTE, type Network, rideAt, type Ways } from "./network";

// In a big city people stream over stretches: tiles in a row with no crossing, stop or change of road between them. The time
// over a stretch is the sum of its tiles. What is saved stays by tile: a week adds up what belongs to the tiles of each
// stretch, sends the people, and shares the result out again.

export interface Stretches {
  /** The stretch of each place of the network. */
  of: Int32Array;
  /** The same as the network, with a place for each stretch. `waysOf` fills in the times. */
  ways: Ways;
  /** By stretch: how many places are in it, and the time from one of them to the next, all together. */
  tiles: Uint16Array;
  between: Uint16Array;
  /** The part of its time that people take on average who begin or end in it. */
  half: Float32Array;
}

/** Stretches of at most so many minutes, by car or line and on foot. So a stretch by car can have several on foot. */
export function stretchesOf(net: Network, minutes: number, onFoot: number): Stretches {
  const { nodeAt, first, links, ridesTo, line, foot, car, time, room, parking } = net;
  const size = nodeAt.length;
  const of = new Int32Array(size).fill(-1);
  const isFoot = (n: number) => layerOf(nodeAt[n]!) === Layer.Foot;
  /** The places next to this one that the same car or train goes on to. It ends a stretch if people get on or if there are many. */
  const isAlong = (n: number) => {
    let count = 0;
    for (let e = first[n]!; e < first[n + 1]!; e += 2) {
      if (links[e + 1]! >= CAR) continue;
      if (line[links[e]!] !== line[n] || ++count > 2) return false;
    }
    return true;
  };
  const isTaken = new Uint8Array(size);
  /** Goes on from a place as far as the stretch does. */
  const goOn = (from: number) => {
    const found: number[] = [];
    let at = from;
    for (let e = first[at]!; e < first[at + 1]!; e += 2) {
      const to = links[e]!;
      if (links[e + 1]! >= CAR || isTaken[to]) continue;
      if (time[to] !== time[at] || room[to] !== room[at] || !isAlong(to)) continue;
      isTaken[to] = 1;
      found.push(to);
      at = to;
      e = first[at]! - 2;
    }
    return found;
  };
  const timeTo = (a: number, b: number) => {
    for (let e = first[a]!; e < first[a + 1]!; e += 2) if (links[e] === b) return links[e + 1]!;
    return null;
  };

  const all: number[][] = [];
  const add = (places: number[]) => {
    for (const n of places) of[n] = all.length;
    all.push(places);
    if (isFoot(places[0]!)) return;
    const feet = places.flatMap((n) => (foot[n]! >= 0 ? [foot[n]!] : []));
    if (feet.length) cut(feet, onFoot);
  };
  /** Adds places in a row as stretches that are short enough. */
  const cut = (row: number[], most: number) => {
    let [places, takes] = [[row[0]!], time[row[0]!]!];
    for (let k = 1; k < row.length; k++) {
      const between = timeTo(row[k - 1]!, row[k]!) ?? 0;
      if (takes + between + time[row[k]!]! > most * MINUTE) {
        add(places);
        [places, takes] = [[], -between];
      }
      places.push(row[k]!);
      takes += between + time[row[k]!]!;
    }
    add(places);
  };
  for (let n = 0; n < size; n++) {
    if (isTaken[n] || isFoot(n)) continue;
    isTaken[n] = 1;
    cut(isAlong(n) ? [...goOn(n).reverse(), n, ...goOn(n)] : [n], minutes);
  }

  const count = all.length;
  const ints = () => new Int32Array(count).fill(-1);
  const times = () => new Uint16Array(count);
  const ways: Ways = {
    nodeAt: Int32Array.from(all, (places) => nodeAt[places[places.length >> 1]!]!),
    first: new Int32Array(count + 1),
    links: new Int32Array(0),
    ridesTo: new Int32Array(count),
    feet: new Int32Array(0),
    foot: ints(),
    nextFoot: ints(),
    car: ints(),
    parking: times(),
    line: Int32Array.from(all, ([n]) => line[n!]!),
    rides: new Int32Array(0),
    now: times(),
    slack: times(),
    mostSlack: 0,
  };
  const [tiles, between] = [Uint16Array.from(all, ({ length }) => length), times()];
  const half = new Float32Array(count);

  /** The mean time on foot from the places of a stretch to a stop, less what it takes to leave the stretch. */
  const timeToStop = (stretch: number, stop: number) => {
    const places = all[stretch]!;
    const walk = between[stretch]! / Math.max(1, places.length - 1);
    const near = places.flatMap((n, k) => {
      const cost = timeTo(n, all[stop]![0]!);
      return cost === null ? [] : [{ k, cost }];
    });
    const sum = places.reduce(
      (all, _, k) => all + Math.min(...near.map((each) => each.cost + walk * Math.abs(each.k - k))),
      0,
    );
    return Math.max(0, Math.round(sum / places.length - between[stretch]! * half[stretch]!));
  };
  all.forEach((places, a) => {
    let sum = 0;
    places.forEach((n, k) => {
      sum += time[n]!;
      if (k) between[a]! += timeTo(places[k - 1]!, n) ?? 0;
    });
    const whole = sum + between[a]!;
    half[a] = whole ? (whole + sum / places.length) / 2 / whole : 1;
    const by = places.filter((n) => foot[n]! >= 0);
    if (by.length) {
      const feet = [...new Set(by.map((n) => of[foot[n]!]!))];
      ways.foot[a] = feet[0]!;
      feet.forEach((f, k) => (ways.nextFoot[f] = feet[k + 1] ?? -1));
      ways.parking[a] = Math.round(by.reduce((all, n) => all + parking[n]!, 0) / by.length);
    }
    if (car[places[0]!]! >= 0) ways.car[a] = of[car[places[0]!]!]!;
  });

  const pairs: number[] = [];
  all.forEach((places, a) => {
    const known = new Map<number, number>();
    const look = (from: number, to: number) => {
      for (let e = from; e < to; e += 2) {
        const [b, cost] = [of[links[e]!]!, links[e + 1]!];
        if (b === a || cost >= CAR) continue;
        const at = known.get(b);
        if (at !== undefined) {
          pairs[at + 1] = Math.min(pairs[at + 1]!, cost);
          continue;
        }
        known.set(b, pairs.length);
        pairs.push(b, cost);
      }
    };
    for (const n of places) look(first[n]!, ridesTo[n]!);
    ways.ridesTo[a] = pairs.length;
    for (const n of places) look(ridesTo[n]!, first[n + 1]!);
    ways.first[a + 1] = pairs.length;
    for (const [b, at] of known) {
      const [stretch, stop] = isFoot(places[0]!) ? [a, b] : [b, a];
      if (tiles[stretch]! > 1 && isFoot(all[stretch]![0]!) && line[all[stop]![0]!]! >= 0)
        pairs[at + 1] = timeToStop(stretch, stop);
    }
  });
  ways.links = Int32Array.from(pairs);
  const places = Int32Array.from(all.keys());
  ways.feet = places.filter((a) => isFoot(all[a]![0]!));
  ways.rides = places.filter((a) => rideAt(ways.nodeAt[a]!) !== null);
  return { of, ways, tiles, between, half };
}

/** What people stream over, with other times to cross each place if you give them. */
export function waysOf(net: Network, now = net.now): Ways {
  const { stretches } = net;
  if (!stretches) return now === net.now ? net : { ...net, now };
  const { of, ways, between, half } = stretches;
  ways.now.set(between);
  for (let n = 0; n < of.length; n++) ways.now[of[n]!]! += now[n]!;
  ways.mostSlack = 0;
  for (let a = 0; a < half.length; a++) {
    ways.slack[a] = ways.now[a]! - Math.round(ways.now[a]! * half[a]!);
    ways.mostSlack = Math.max(ways.mostSlack, ways.slack[a]!);
  }
  return ways;
}

/** The most of a number in one place of each stretch. */
export function mostBy({ of, tiles }: Stretches, all: Float32Array) {
  const most = new Float32Array(tiles.length);
  for (let n = 0; n < of.length; n++) most[of[n]!] = Math.max(most[of[n]!]!, all[n]!);
  return most;
}

/** Those who look and who are on their way, by stretch, and a function that shares out by place what became of them. */
export function byStretch(net: Network, look: Look, goers: Goers, sign: 1 | -1, isAsking: boolean) {
  const { of, tiles } = net.stretches!;
  const { feet, rides } = net;
  const sum = (all: Float32Array, at?: Int32Array) => {
    const sums = new Float32Array(tiles.length);
    if (at) for (let k = 0; k < at.length; k++) sums[of[at[k]!]!]! += all[at[k]!]!;
    else for (let n = 0; n < of.length; n++) sums[of[n]!]! += all[n]!;
    return sums;
  };
  const sums: Look = {
    ...look,
    onFoot: sum(look.onFoot, feet),
    byCar: sum(look.byCar, feet),
    midway: look.midway && sum(look.midway),
    room: sum(look.room, feet),
    size: sum(look.size, feet),
  };
  const were = { ...sums, onFoot: sums.onFoot.slice(), byCar: sums.byCar.slice() };
  Object.assign(were, { midway: sums.midway?.slice(), room: sums.room.slice() });
  const sent = noGoers(tiles.length);
  // Everybody on a stretch passes all its tiles. Only `load` is about more than trains, buses and ferries.
  const onTheWay = isAsking
    ? []
    : ON_THE_WAY.map((name) => {
        const at = name === "load" ? undefined : rides;
        sent[name] = sum(goers[name], at).map((n, a) => n / tiles[a]!);
        return { name, at, was: sent[name].slice() };
      });

  const share = () => {
    for (const { name, at, was } of onTheWay) {
      const [all, now] = [goers[name], sent[name]];
      const more = now.map((n, a) => n - was[a]!);
      const add = (n: number) => {
        const by = more[of[n]!]!;
        if (by) all[n] = Math.max(0, all[n]! + by);
      };
      if (at) for (let k = 0; k < at.length; k++) add(at[k]!);
      else for (let n = 0; n < of.length; n++) add(n);
    }
    // What is gone from a stretch comes off all its places by the same part. Each of these says how much that is.
    const gone = (was: Float32Array, now: Float32Array) =>
      was.map((n, a) => (n > 0 ? 1 - now[a]! / n : 0));
    if (look.midway) {
      const [all, part] = [look.midway, gone(were.midway!, sums.midway!)];
      for (let n = 0; n < of.length; n++) all[n]! -= all[n]! * part[of[n]!]!;
    }
    const [partOnFoot, partByCar] = [gone(were.onFoot, sums.onFoot), gone(were.byCar, sums.byCar)];
    const partOfRoom = gone(were.room, sums.room);
    const { onFoot, byCar, room } = look;
    for (let k = 0; k < feet.length; k++) {
      const n = feet[k]!;
      const a = of[n]!;
      const taken = room[n]! * partOfRoom[a]!;
      room[n]! -= taken;
      goers.taken[n]! += sign * taken;
      const [walking, driving] = [onFoot[n]! * partOnFoot[a]!, byCar[n]! * partByCar[a]!];
      if (!(walking + driving > 0)) continue;
      onFoot[n]! -= walking;
      byCar[n]! -= driving;
      if (isAsking) continue;
      goers.onFoot[n]! += sign * walking;
      goers.byCar[n]! += sign * driving;
      const [afoot, all] = [sent.onFoot[a]!, sent.onFoot[a]! + sent.byCar[a]!];
      goers.time[n]! += (sent.time[a]! * sign * (walking + driving)) / all;
      if (!(walking > 0)) continue;
      for (const ride of ["metro", "bus", "ferry"] as const)
        goers[ride][n]! += (sent[ride][a]! * sign * walking) / afoot;
    }
  };
  return { look: sums, goers: sent, share };
}
