import type { Rules } from "../balance";
import { CAR, FAR, MINUTE, type Network, type Ride, rideAt, tileOf, type Ways } from "./network";
import { mostBy, waysOf } from "./stretches";

// People stream over the network toward places with room, all of them at once. One search from all places together gives
// each place its time to the nearest and the ways that lead closer. People divide over those, and take room as they pass it.
// So the cost follows the number of roads, never of people. Nobody is one person here: all numbers are parts of people.

/** Who has a place, and how they go there. For each place of the network, never for each person. */
export interface Goers {
  /** People with a place, by the street where they live, and the time they take together. */
  onFoot: Float32Array;
  byCar: Float32Array;
  time: Float32Array;
  /** The places they take, by the street of the job or Shop. */
  taken: Float32Array;
  /** People on their way at each place, both on foot and not. */
  load: Float32Array;
  /** On trains, buses and ferries: people who get on and pay, who come from another kind of ride or line, and who get off. */
  boards: Float32Array;
  shifts: Float32Array;
  changes: Float32Array;
  leaves: Float32Array;
  /** People of each street without a car who use these on the way. Someone who changes counts for each. */
  metro: Float32Array;
  bus: Float32Array;
  ferry: Float32Array;
}
/** By street, and by any place on the way. */
export const AT_STREETS = ["onFoot", "byCar", "time", "taken", "metro", "bus", "ferry"] as const;
export const ON_THE_WAY = ["load", "boards", "shifts", "changes", "leaves"] as const;
export const GOERS = [...AT_STREETS, ...ON_THE_WAY];
/** What belongs to the people who live at a street. */
export const OF_HOMES = ["onFoot", "byCar", "time", "metro", "bus", "ferry"] as const;
export const noGoers = (size: number): Goers =>
  Object.fromEntries(GOERS.map((name) => [name, new Float32Array(size)])) as unknown as Goers;

/** People who look for places, by the place where they are. All change: who finds something looks no more, and takes room. */
export interface Look {
  onFoot: Float32Array;
  byCar: Float32Array;
  /** People who are on their way already, anywhere on the network. */
  midway?: Float32Array;
  room: Float32Array;
  /** How many each place is for in all. One that is nearly full attracts fewer. */
  size: Float32Array;
  limit: number;
  /** People pass by a place with less than this part of its room left. */
  full: number;
}

// Kept between searches. By place: the time to the nearest place with room as people feel it, and in truth.
let best: Uint16Array = new Uint16Array(0);
let real: Uint16Array = new Uint16Array(0);
/** By place: how much room its ways lead to, the part of people who find some, their time, and the people here. */
let worth: Float32Array = new Float32Array(0);
let finds: Float32Array = new Float32Array(0);
let takes: Float32Array = new Float32Array(0);
let here: Float32Array = new Float32Array(0);
/** The part of those who pass a place who would stay, and who do. */
let stops: Float32Array = new Float32Array(0);
let stay: Float32Array = new Float32Array(0);
/** The part of the drivers of a street who drive, below 0 where nothing is in reach. */
let drives: Float32Array = new Float32Array(0);
/** The places in reach, nearest first: those on foot and by train, bus or ferry, and then those by car. */
let order: Int32Array = new Int32Array(0);
/** The ways on from the place at `order[n]` are at `ways[n]` up to `ways[n + 1]`: where to, for which part, and its time. */
let ways: Int32Array = new Int32Array(0);
let wayTo: Int32Array = new Int32Array(0);
let part: Float32Array = new Float32Array(0);
let took: Uint16Array = new Uint16Array(0);
// Places to visit, as one chain for each time.
let queued: Int32Array = new Int32Array(0);
let following: Int32Array = new Int32Array(0);
let head: Int32Array = new Int32Array(0);
let felt: Float32Array = new Float32Array(0);
/** The part of the people at each place who use each kind of ride, one after another. */
let uses: Float32Array = new Float32Array(0);
const RIDES = ["metro", "bus", "ferry"] as const satisfies Ride[];
/** Streets where anybody looks. */
let homes: Int32Array = new Int32Array(0);
/** People who begin their way at each place. */
let begins: Float32Array = new Float32Array(0);
/** People at each place who have paid a fare on this way. */
let paid: Float32Array = new Float32Array(0);

function begin({ nodeAt, links }: Ways) {
  const size = nodeAt.length;
  if (best.length < size) {
    const floats = () => new Float32Array(size);
    [best, real] = [new Uint16Array(size), new Uint16Array(size)];
    [worth, finds, takes, here, stops] = [floats(), floats(), floats(), floats(), floats()];
    [stay, drives, felt, paid] = [floats(), floats(), floats(), floats()];
    uses = new Float32Array(RIDES.length * size);
    begins = floats();
    [order, ways] = [new Int32Array(size), new Int32Array(size + 1)];
    homes = new Int32Array(size);
  }
  const most = links.length + 2 * size;
  if (queued.length < most) {
    [queued, following, wayTo] = [new Int32Array(most), new Int32Array(most), new Int32Array(most)];
    [part, took] = [new Float32Array(most), new Uint16Array(most)];
  }
}

/** How likely people take a way that is so much longer than the best: it falls to a third with each `sharp`th of a minute. */
let odds: Float32Array = new Float32Array(0);
let oddsOf = [0, 0];
function sharpen({ sharp, nobody }: Rules["trips"]) {
  if (oddsOf[0] === sharp && oddsOf[1] === nobody) return;
  oddsOf = [sharp, nobody];
  // Either can be 0.
  const longest = Math.min(FAR, Math.ceil((-Math.log(nobody) / sharp) * MINUTE));
  odds = Float32Array.from({ length: longest }, (_, time) => Math.exp((-time * sharp) / MINUTE));
}

/**
 * Looks from all places with at least so much room, outward and backward, nearest first. With `isByCar` it goes on from
 * where the last search on foot ended. It fills `order` from `from` and gives its new length, and with `room` the ways too.
 */
function search(
  net: Ways,
  open: Float32Array,
  least: number,
  limit: number,
  isByCar: boolean,
  from: number,
  /** Longer than the longest time anybody feels. */
  farthest: number,
  isSplit: boolean,
): number {
  const { first, links, ridesTo, feet, foot, nextFoot, parking, now, slack } = net;
  if (head.length <= farthest) head = new Int32Array(farthest + 1);
  head.fill(-1, 0, farthest + 1);
  let [size, count] = [0, from];
  let way = ways[from]!;
  let last = 0;
  if (isByCar) {
    for (let k = 0; k < feet.length; k++) {
      const f = feet[k]!;
      const c = net.car[f]!;
      if (c < 0) continue;
      let time = FAR;
      let truly = 0;
      if (open[f]! >= least) time = Math.round(felt[f]!);
      for (let e = first[f]!, end = ridesTo[f]!; e < end; e += 2) {
        const ride = links[e]!;
        const on = best[ride]! + links[e + 1]!;
        if (best[ride] === FAR || on >= time) continue;
        time = on;
        truly = real[ride]! + links[e + 1]!;
      }
      const leaves = parking[c]! + now[c]! - slack[c]!;
      if (time === FAR || truly + leaves > limit) continue;
      time += leaves;
      if (time >= best[c]!) continue;
      best[c] = time;
      real[c] = truly + leaves;
      queued[size] = c;
      following[size] = head[time]!;
      head[time] = size++;
      if (time > last) last = time;
    }
  } else {
    way = 0;
    best.fill(FAR, 0, net.nodeAt.length);
    for (let k = 0; k < feet.length; k++) {
      const f = feet[k]!;
      if (open[f]! < least) continue;
      const leaves = now[f]! - slack[f]!;
      const time = Math.round(felt[f]!) + leaves;
      best[f] = time;
      real[f] = leaves;
      queued[size] = f;
      following[size] = head[time]!;
      head[time] = size++;
      if (time > last) last = time;
    }
  }
  const { length } = odds;
  for (let time = 0; time <= last; time++)
    while (head[time] !== -1) {
      const entry = head[time]!;
      head[time] = following[entry]!;
      const at = queued[entry]!;
      if (best[at] !== time) continue;
      const begins = way;
      let onward = 0;
      if (isSplit) {
        ways[count] = way;
        const leaves = now[at]! - slack[at]! + (isByCar ? parking[at]! : 0);
        stops[at] = 0;
        worth[at] = 0;
        let feetHere = 0;
        for (let f = isByCar ? foot[at]! : at; f >= 0; f = isByCar ? nextFoot[f]! : -1) {
          feetHere++;
          if (open[f]! < least) continue;
          const longer = Math.max(0, Math.round(felt[f]!) + leaves - time);
          if (longer >= length) continue;
          stops[at] = Math.max(stops[at]!, longer ? Math.sqrt(odds[longer]!) : 1);
          worth[at]! += open[f]! * odds[longer]!;
        }
        for (let f = isByCar ? foot[at]! : -1; f >= 0; f = nextFoot[f]!)
          for (let e = first[f]!, end = ridesTo[f]!; e < end; e += 2) {
            const ride = links[e]!;
            if (best[ride] === FAR) continue;
            const takes = links[e + 1]! + leaves;
            const longer = best[ride]! + takes - time;
            if (longer < 0 || longer >= length) continue;
            const much = (odds[longer]! * worth[ride]!) / feetHere;
            if (!(much > 0)) continue;
            wayTo[way] = ride;
            part[way] = much;
            took[way++] = takes;
            onward += much;
          }
      }
      order[count++] = at;
      const truly = real[at]!;
      const crossing = now[at]!;
      for (let e = first[at]!, end = first[at + 1]!; e < end; e += 2) {
        const cost = links[e + 1]!;
        if (cost >= CAR) continue;
        const other = links[e]!;
        if (best[other]! < time) {
          if (!isSplit) continue;
          const longer = best[other]! + cost + crossing - time;
          if (longer < 0 || longer >= length) continue;
          const much = odds[longer]! * worth[other]!;
          if (!(much > 0)) continue;
          wayTo[way] = other;
          part[way] = much;
          took[way++] = cost + crossing;
          onward += much;
          continue;
        }
        const takes = cost + now[other]!;
        const arrives = time + takes;
        if (arrives >= best[other]! || truly + takes - slack[other]! > limit) continue;
        best[other] = arrives;
        real[other] = truly + takes;
        queued[size] = other;
        following[size] = head[arrives]!;
        head[arrives] = size++;
        if (arrives > last) last = arrives;
      }
      if (isSplit) {
        for (let w = begins; w < way; w++) part[w]! /= onward;
        worth[at]! += onward;
      }
    }
  ways[count] = way;
  return count;
}

/**
 * The time from each place to the nearest with so much room, or FAR. `now` can be other times to cross each place. The
 * array is new.
 */
export function timesTo(
  net: Network,
  open: Float32Array,
  least: number,
  limit: number,
  hasCar: boolean,
  now = net.now,
): Uint16Array {
  const seen = waysOf(net, now);
  const { feet, car, parking, slack } = seen;
  const farthest = limit + seen.mostSlack;
  begin(seen);
  felt.fill(0);
  ways[0] = 0;
  const target = net.stretches ? mostBy(net.stretches, open) : open;
  search(seen, target, least, limit, false, 0, farthest, false);
  if (hasCar) search(seen, target, least, limit, true, 0, farthest, false);
  for (const f of feet) {
    if (best[f]! < FAR) best[f]! -= slack[f]!;
    const c = car[f]!;
    if (!hasCar || c < 0 || best[c] === FAR) continue;
    const byCar = best[c]! - slack[c]! + parking[c]!;
    if (byCar <= limit) best[f] = Math.min(best[f]!, byCar);
  }
  if (!net.stretches) return best.slice(0, net.nodeAt.length);
  const { of } = net.stretches;
  const times = new Uint16Array(of.length);
  for (let n = 0; n < of.length; n++) times[n] = best[of[n]!]!;
  return times;
}

/**
 * One round: everybody who looks streams toward room, those on foot first. Each place takes whom it has room for, and the
 * others go on looking in the next round. It gives how many people found one. With `sign` -1 people give places up instead, and are taken off their way.
 * With `isAsking` nobody goes: it only says who would find a place, and which are `taken`.
 */
export function stream(
  net: Ways,
  rules: Rules,
  look: Look,
  goers: Goers,
  sign: 1 | -1 = 1,
  isAsking = false,
): number {
  let placed = 0;
  const { room, size, onFoot, byCar, midway, limit, full } = look;
  const { detour } = rules.trips;
  const { feet, foot, nextFoot, car, parking, line, nodeAt, now, slack } = net;
  begin(net);
  sharpen(rules.trips);
  const most = Math.round(detour * MINUTE);
  let many = 0;
  for (let k = 0; k < feet.length; k++) {
    const f = feet[k]!;
    if (onFoot[f]! > 0 || byCar[f]! > 0) homes[many++] = f;
    if (!(room[f]! > 0)) continue;
    // A nearly full place feels farther away, or everybody would go there and be turned away.
    felt[f] = most * Math.max(0, 1 - room[f]! / (full * size[f]!));
  }
  const { load, boards, shifts, changes, leaves } = goers;

  /** People go on from the farthest place first, and each place takes some. */
  const down = (count: number, afoot: number) => {
    for (let n = count - 1; n >= 0; n--) {
      const at = order[n]!;
      const people = here[at]!;
      stay[at] = 0;
      if (!(people > 0)) continue;
      const isAfoot = n < afoot;
      let left = people;
      let open = 0;
      if (stops[at]! > 0)
        for (let f = isAfoot ? at : foot[at]!; f >= 0; f = isAfoot ? -1 : nextFoot[f]!)
          open += room[f]!;
      if (open > 0) {
        // Those who come to an end here take all there is.
        const some = ways[n] === ways[n + 1] ? people : people * stops[at]!;
        for (let f = isAfoot ? at : foot[at]!; f >= 0; f = isAfoot ? -1 : nextFoot[f]!) {
          const taken = Math.min(some * (room[f]! / open), room[f]!);
          room[f]! -= taken;
          placed += taken;
          goers.taken[f]! += sign * taken;
          left -= taken;
        }
        stay[at] = (people - left) / people;
      }
      if (left > 0)
        for (let w = ways[n]!, end = ways[n + 1]!; w < end; w++)
          here[wayTo[w]!]! += left * part[w]!;
    }
  };
  /** From the nearest place on: which part of the people finds something, and how long they take. */
  const up = (count: number, afoot: number) => {
    for (let n = 0; n < count; n++) {
      const at = order[n]!;
      let found = stay[at]!;
      let time = found * (now[at]! - slack[at]! + (n < afoot ? 0 : parking[at]!));
      const on = 1 - found;
      if (on > 0)
        for (let w = ways[n]!, end = ways[n + 1]!; w < end; w++) {
          const to = wayTo[w]!;
          const much = on * part[w]! * finds[to]!;
          found += much;
          time += much * (took[w]! + takes[to]!);
        }
      finds[at] = found;
      takes[at] = found > 0 ? time / found : 0;
    }
  };
  /** From the nearest place on: which part of the people uses each kind of ride, also later on the way. */
  const use = (count: number) => {
    for (let n = 0; n < count; n++) {
      const at = order[n]!;
      let [metro, bus, ferry] = [0, 0, 0];
      const on = 1 - stay[at]!;
      for (let w = ways[n]!, end = ways[n + 1]!; w < end; w++) {
        const [much, to] = [part[w]!, 3 * wayTo[w]!];
        metro += much * uses[to]!;
        bus += much * uses[to + 1]!;
        ferry += much * uses[to + 2]!;
      }
      uses[3 * at] = on * metro;
      uses[3 * at + 1] = on * bus;
      uses[3 * at + 2] = on * ferry;
      if (line[at]! >= 0) uses[3 * at + RIDES.indexOf(rideAt(nodeAt[at]!)!)] = finds[at]!;
    }
  };
  /** Only those who find something are on the way. */
  const go = (count: number) => {
    paid.fill(0, 0, nodeAt.length);
    begins.set(here.subarray(0, nodeAt.length));
    for (let n = count - 1; n >= 0; n--) {
      const at = order[n]!;
      const people = here[at]!;
      if (!(people > 0)) continue;
      // Who begins or ends on a stretch passes only a part of it.
      const some = slack[at]
        ? (slack[at]! / now[at]!) * (begins[at]! + (stay[at]! * people) / finds[at]!)
        : 0;
      load[at] = Math.max(0, load[at]! + sign * (people - some));
      const on = ((1 - stay[at]!) * people) / finds[at]!;
      const mine = line[at]!;
      const hasPaid = Math.min(1, paid[at]! / people);
      for (let w = ways[n]!, end = ways[n + 1]!; w < end; w++) {
        const to = wayTo[w]!;
        const going = on * part[w]! * finds[to]!;
        if (!(going > 0)) continue;
        here[to]! += going;
        const other = line[to]!;
        paid[to]! += going * (other >= 0 ? 1 : hasPaid);
        if (mine === other) continue;
        const [a, b] = [rideAt(nodeAt[at]!), rideAt(nodeAt[to]!)];
        if (other >= 0) {
          const again = a === b ? changes : shifts;
          const pays = mine < 0 ? going * (1 - hasPaid) : 0;
          boards[to] = Math.max(0, boards[to]! + sign * pays);
          again[to] = Math.max(0, again[to]! + sign * (going - pays));
        }
        // Changing between two lines at one station is one use of it.
        if (mine >= 0 && (a !== b || tileOf(nodeAt[at]!) !== tileOf(nodeAt[to]!)))
          leaves[at] = Math.max(0, leaves[at]! + sign * going);
      }
    }
  };
  const clear = () => here.fill(0, 0, nodeAt.length);

  const farthest = limit + most + net.mostSlack;
  ways[0] = 0;
  let afoot = search(net, room, Number.MIN_VALUE, limit, false, 0, farthest, true);
  clear();
  let isAnyone = false;
  for (let k = 0; k < many; k++) {
    const f = homes[k]!;
    if (!(onFoot[f]! > 0) || best[f] === FAR) continue;
    here[f] = onFoot[f]!;
    isAnyone = true;
  }
  if (isAnyone) {
    down(afoot, afoot);
    up(afoot, afoot);
    if (net.rides.length && !isAsking) {
      use(afoot);
      const { metro, bus, ferry } = goers;
      for (let k = 0; k < many; k++) {
        const f = homes[k]!;
        if (!(onFoot[f]! > 0) || best[f] === FAR) continue;
        const people = sign * onFoot[f]!;
        metro[f]! += people * uses[3 * f]!;
        bus[f]! += people * uses[3 * f + 1]!;
        ferry[f]! += people * uses[3 * f + 2]!;
      }
    }
    clear();
    for (let k = 0; k < many; k++) {
      const f = homes[k]!;
      if (!(onFoot[f]! > 0) || best[f] === FAR) continue;
      const found = onFoot[f]! * Math.min(1, finds[f]!);
      onFoot[f]! -= found;
      goers.onFoot[f]! += sign * found;
      goers.time[f]! += sign * found * (takes[f]! - slack[f]!);
      here[f] = found;
    }
    if (!isAsking) go(afoot);
  }

  const all = search(net, room, Number.MIN_VALUE, limit, true, afoot, farthest, true);
  clear();
  if (midway) for (let n = 0; n < nodeAt.length; n++) if (best[n]! < FAR) here[n] = midway[n]!;
  for (let k = 0; k < many; k++) {
    const f = homes[k]!;
    if (!(byCar[f]! > 0)) continue;
    const c = car[f]!;
    const canDrive = c >= 0 && best[c]! < FAR && real[c]! - slack[c]! + parking[c]! <= limit;
    const canWalk = best[f]! < FAR;
    if (!canDrive && !canWalk) {
      drives[f] = -1;
      continue;
    }
    let driving = canDrive ? 1 : 0;
    if (canDrive && canWalk) {
      const longer = best[f]! - slack[f]! - (best[c]! - slack[c]!) - parking[c]!;
      const other = odds[Math.abs(longer)] ?? 0;
      driving = longer >= 0 ? 1 / (1 + other) : other / (1 + other);
    }
    drives[f] = driving;
    if (driving > 0) here[c]! += byCar[f]! * driving;
    if (driving < 1) here[f]! += byCar[f]! * (1 - driving);
  }
  down(all, afoot);
  up(all, afoot);
  clear();
  if (midway)
    for (let n = 0; n < nodeAt.length; n++) {
      if (!midway[n] || best[n] === FAR) continue;
      here[n] = midway[n]! * Math.min(1, finds[n]!);
      midway[n]! -= here[n]!;
    }
  for (let k = 0; k < many; k++) {
    const f = homes[k]!;
    if (!(byCar[f]! > 0) || drives[f]! < 0) continue;
    const c = car[f]!;
    const driving = drives[f]! > 0 ? byCar[f]! * drives[f]! * Math.min(1, finds[c]!) : 0;
    const walking = drives[f]! < 1 ? byCar[f]! * (1 - drives[f]!) * Math.min(1, finds[f]!) : 0;
    if (driving > 0) {
      here[c]! += driving;
      goers.time[f]! += sign * driving * (takes[c]! - slack[c]! + parking[c]!);
    }
    if (walking > 0) {
      here[f]! += walking;
      goers.time[f]! += sign * walking * (takes[f]! - slack[f]!);
    }
    byCar[f]! -= driving + walking;
    goers.byCar[f]! += sign * (driving + walking);
  }
  if (!isAsking) go(all);
  return placed;
}
