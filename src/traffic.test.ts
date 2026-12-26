import { expect, test } from "vite-plus/test";
import {
  CUT_OFF_SIZE,
  DAYS_IN_YEAR,
  HOLDS,
  MAIN_ROAD,
  ROAD_CARRIES,
  TRAFFIC_MOST,
  TRAFFIC_NOTICE,
  TRIP_FREE,
} from "./balance";
import { isZone, type City } from "./city";
import { fromFiles, toFiles } from "./kings";
import { landOf } from "./land";
import { powerOf } from "./power";
import { crimeIn, demand, jamsIn, outlook, tick } from "./simulate";
import { cityOf, fireproof, powered, streets } from "./test-city";
import { careful, drag, months, people } from "./test-player";
import { JOINED, NO_ROAD, NO_WAY, trafficOf } from "./traffic";

const years = (city: City, count: number) => {
  for (let day = 0; day < count * DAYS_IN_YEAR; day++) tick(city);
};
const sum = (list: Iterable<number>) => [...list].reduce((all, each) => all + each, 0);
/** The same city with every building as big as this. */
const built = (city: City, size: number): City => ({
  ...city,
  sizes: city.tiles.map((land) => (isZone(land) ? size : 0)),
});
const jams = (city: City) => {
  const traffic = trafficOf(city);
  return jamsIn(city, landOf(city, traffic), traffic);
};

test("half of the people go to Shops and half to Works, and everyone gets there", () => {
  const city = built(cityOf("H....", "#####", "...SW"), 3);
  const { toShops, toWorks, minutes, empty } = trafficOf(city);
  const half = HOLDS.homes[3] / 2;
  // Each lot uses the nearest road, so trips to Works go one lot farther.
  expect(Array.from(toShops.slice(5, 10))).toEqual([half, half, half, half, 0]);
  expect(Array.from(toWorks.slice(5, 10))).toEqual([half, half, half, half, half]);
  expect(empty[0]).toBe(4.5);
  expect([empty[13], empty[14]]).toEqual([4, 5]);
  expect(minutes[0]).toBeCloseTo(4.5, 1);
  // However full it is, no trip is lost: every one arrives at a road by Shops or Works.
  const full = built(streets(40, "HHSW"), 4);
  full.sizes = full.sizes.map((size, at) =>
    full.tiles[at] === "works" ? Math.min(3, size) : size,
  );
  const all = trafficOf(full);
  const lived = sum(
    full.tiles.map((land, at) => (land === "homes" ? HOLDS.homes[full.sizes[at]!]! : 0)),
  );
  const least = sum(all.toShops) + sum(all.toWorks);
  expect(least).toBeGreaterThan(lived);
});

test("trips go to the nearest place with room, and share roads that are about as quick", () => {
  // Shops at both ends of a road, much closer on the left.
  const row = (left: number) =>
    `${"S".repeat(left)}${".".repeat(6 - left)}HHH${".".repeat(20)}SSSSSS`;
  const right = (left: number) => {
    const city = built(cityOf(row(left), "#".repeat(35)), 3);
    city.sizes = city.sizes.map((size, at) => (city.tiles[at] === "shops" ? 1 : size));
    return trafficOf(city).toShops[35 + 25]!;
  };
  expect(right(6)).toBeLessThan(right(1));
  expect(right(1)).toBeGreaterThan(0);

  // Two streets from the same Homes to the same Shops, as long as each other. One can't carry all of it.
  const crowd = "H".repeat(30);
  const ring = [
    ...Array<string>(3).fill(crowd + ".".repeat(13) + "S".repeat(17)),
    "#".repeat(60),
    `${".".repeat(29)}#${".".repeat(13)}#${".".repeat(16)}`,
    `${".".repeat(29)}${"#".repeat(15)}${".".repeat(16)}`,
  ];
  const { toShops } = trafficOf(built(cityOf(...ring), 4));
  const [over, under] = [toShops[3 * 60 + 36]!, toShops[5 * 60 + 36]!];
  expect(over).toBeGreaterThan(0);
  expect(under).toBeGreaterThan(0.2 * over);
});

/** Homes at one end of a long road and jobs at the other. */
const ends = (road: string, length = 40) => {
  const block = (left: string, right: string) =>
    left.repeat(12) + ".".repeat(length) + right.repeat(12);
  return cityOf(
    ...Array<string>(3).fill(block("H", "S")),
    road.repeat(24 + length),
    ...Array<string>(3).fill(block("H", "W")),
  );
};

test("long trips and full roads take points off Homes and Shops, up to a limit, and Works don't mind", () => {
  const near = landOf(built(ends("#", 2), 2));
  expect(near(0).traffic).toBe(0);
  const far = landOf(built(ends("#", 40), 1));
  const { minutes, traffic, calm, value, jammed } = far(0);
  expect(minutes).toBeGreaterThan(TRIP_FREE);
  expect(traffic).toBe(minutes - TRIP_FREE);
  expect(value).toBe(calm - traffic);
  expect(jammed).toBe(false);

  const packed = landOf(built(ends("#", 40), 3));
  expect(packed(0)).toMatchObject({ traffic: TRAFFIC_MOST, jammed: true });
  // The first Shops and Works that everyone gets to.
  const first = 12 + 40;
  expect(packed(first).traffic).toBeGreaterThan(0);
  const works = 4 * 64 + first;
  expect(packed(works).minutes).toBeGreaterThan(TRIP_FREE);
  expect(packed(works).traffic).toBe(0);
});

test("everyone travels in every town, however full it is and whatever room another has", () => {
  // Nothing joins the two. The left one has far too few jobs, and the right one far too many.
  const left = "HHHHHHHHHSW";
  const city = built(cityOf(`${left}....HSSSSSWWWWW`, `${"#".repeat(11)}....${"#".repeat(11)}`), 3);
  const { toShops, toWorks, minutes } = trafficOf(city);
  // The last lot of road before the Shops, and the one before the Works, carry all of the trips there.
  const half = (9 * HOLDS.homes[3]) / 2;
  expect(toShops[26 + 8]).toBeCloseTo(half);
  expect(toWorks[26 + 9]).toBeCloseTo(half);
  expect(minutes[0]).toBeGreaterThan(0);
});

test("Shops count the trips of their own visitors, not of people on their way to Works next door", () => {
  // One Homes lives by the Shops. Everyone else comes a long way, to Works, with Shops of their own on the way.
  const rows = (last: string) => [
    `HHHHHHSSSSSS${".".repeat(40)}HS`,
    "#".repeat(54),
    `${".".repeat(53)}${last}`,
  ];
  const minutes = (last: string) => {
    const city = built(cityOf(...rows(last)), 3);
    return trafficOf(city).minutes;
  };
  expect(minutes("W")[2 * 54 + 53]).toBeGreaterThan(TRIP_FREE);
  expect(minutes("W")[53]).toBeLessThan(5);
});

test("jobs within reach of two streets that don't join serve the Homes on both", () => {
  // Neither Homes is near enough to the other street to use it.
  const city = built(cityOf("H......", "#####..", ".....S.", ".....W.", "#####..", "H......"), 3);
  const { toShops, toWorks, reach } = trafficOf(city);
  const half = HOLDS.homes[3] / 2;
  expect([reach[0], reach[35]]).toEqual([JOINED, JOINED]);
  for (const row of [1, 4]) {
    expect(toShops[row * 7 + 1]).toBeCloseTo(half);
    expect(toWorks[row * 7 + 1]).toBeCloseTo(half);
  }
});

test("Homes between a road to Shops and another to Works use both", () => {
  const city = built(cityOf("S.....", "######", "HHHHHH", "HHHHHH", "######", "W....."), 3);
  const { toShops, toWorks, minutes, usersOf } = trafficOf(city);
  const half = (12 * HOLDS.homes[3]) / 2;
  // Everyone goes past the first two lots of the road their trip is on, or ends there.
  expect(toShops[6]).toBeCloseTo(half);
  expect(toWorks[24]).toBeCloseTo(half);
  for (const road of [6, 24]) expect(usersOf(road).reduce((sum, one) => sum + one)).toBe(12);
  expect(minutes[17]).toBeGreaterThan(minutes[12]!);
});

test("a building with no way to jobs isn't held back by crime as well", () => {
  // A crowded town of Homes, and Shops on a road of their own.
  const city = streets(36, "H");
  city.tiles = city.tiles.map((land, at) => {
    const [col, row] = [at % 36, Math.floor(at / 36)];
    return col < 29 ? land : col < 33 || row > 1 ? "empty" : row ? "road" : "shops";
  });
  city.sizes = built(city, 2).sizes;
  const [landAt, traffic] = [landOf(city), trafficOf(city)];
  expect(Math.max(...city.tiles.map((_, at) => landAt(at).crime))).toBeGreaterThan(0);
  expect(jamsIn(city, landAt, traffic).cutOff.length).toBeGreaterThan(100);
  expect(crimeIn(city, landAt).held).toBe(0);
});

test("a main road carries more, so the same trips are quicker", () => {
  const [road, main] = [built(ends("#"), 3), built(ends("M"), 3)];
  const [slow, quick] = [trafficOf(road), trafficOf(main)];
  const at = 3 * 64 + 30;
  expect(slow.toShops[at]! + slow.toWorks[at]!).toBe(quick.toShops[at]! + quick.toWorks[at]!);
  expect(slow.full[at]! / quick.full[at]!).toBeCloseTo(MAIN_ROAD);
  expect(slow.full[at]).toBe((slow.toShops[at]! + slow.toWorks[at]!) / ROAD_CARRIES);
  expect(quick.minutes[0]).toBeLessThan(0.7 * slow.minutes[0]!);
});

test("a road says which Homes use it", () => {
  const city = built(cityOf("H.S.H", "#####", "..W.."), 1);
  const { usersOf } = trafficOf(city);
  expect([...usersOf(5)].slice(0, 5)).toEqual([1, 0, 0, 0, 0]);
  expect([...usersOf(7)].slice(0, 5)).toEqual([1, 0, 0, 0, 1]);
  expect([...usersOf(9)].slice(0, 5)).toEqual([0, 0, 0, 0, 1]);
});

test("a lot knows whether its roads lead anywhere, by the best road near it", () => {
  // Homes on a road of their own, Homes in reach of both, and jobs on the other road.
  const city = built(
    cityOf("H.....H..S", "##.....###", "..........", "..........", "..........", "H........."),
    1,
  );
  city.sizes[50] = 0;
  const { reach } = trafficOf(city);
  expect([reach[0], reach[6], reach[9], reach[50]]).toEqual([NO_WAY, JOINED, JOINED, NO_ROAD]);
  // With no jobs anywhere, it isn't the road that is missing.
  city.sizes[9] = 0;
  expect(trafficOf(city).reach[0]).toBe(JOINED);
});

test("Homes with no way to jobs stay small, shrink slowly, and grow again once joined", () => {
  // Two towns, each with power of its own, and nothing between them.
  const city = fireproof(
    cityOf(
      ...Array<string>(3).fill("HHHHHHHHHHHH...HHHSSSWWWHHHSSSWWW"),
      "############...##################",
      ...Array<string>(4).fill("LLLLLLLLLLLL...LLLLLLLL.........."),
    ),
  );
  city.money.funds = 1e6;
  const lots = city.tiles.flatMap((land, at) => (at % 33 < 12 && land === "homes" ? [at] : []));
  for (const at of lots) city.sizes[at] = 3;
  for (const [at, land] of city.tiles.entries())
    if (at % 33 > 12 && isZone(land)) city.sizes[at] = 1;
  const cut = () => jams(city).cutOff.length;
  const total = () => sum(lots.map((at) => city.sizes[at]!));
  expect(cut()).toBe(lots.length);
  months(city, 1);
  expect(total()).toBeGreaterThan(2.5 * lots.length);
  years(city, 10);
  expect(Math.max(...lots.map((at) => city.sizes[at]!))).toBe(CUT_OFF_SIZE);
  expect(total()).toBeGreaterThan(0.8 * lots.length);
  drag(city, "road", [11, 3, 15, 3]);
  expect(cut()).toBe(0);
  years(city, 6);
  expect(total()).toBeGreaterThan(1.4 * lots.length);
});

test("a lot does what it says about traffic, and says what would help", () => {
  const said = new Set<string>();
  const watch = (city: City, days: number) => {
    for (let day = 0; day < days; day++) {
      const [today, landAt, power] = [demand(city), landOf(city), powerOf(city)];
      const before = [...city.sizes];
      const says = city.tiles.map((on, at) =>
        isZone(on) ? outlook(city, at, on, today[on], landAt(at), power) : "",
      );
      tick(city);
      city.sizes.forEach((size, at) => {
        if (size > before[at]!) expect(says[at]).toMatch(/^Wanted/);
        if (size < before[at]!) expect(says[at]).toMatch(/^(Shrinking|On fire)/);
      });
      for (const each of says) said.add(each.replace(/\d+/, "N"));
    }
  };
  watch(built(fireproof(powered(ends("#"))), 3), 150);
  watch(built(fireproof(powered(ends("#", 50))), 1), 60);
  expect(said).toContain("Shrinking: full roads make its trips take N minutes.");
  expect(said).toContain("Held back by full roads: its trips take N minutes.");

  const parted = built(cityOf("H.........S", "##.......##"), 1);
  watch(parted, 5);
  parted.sizes[0] = 3;
  watch(parted, 5);
  expect(said).toContain("Not growing: no way by road to jobs.");
  expect(said).toContain("Not growing: no way by road to Homes.");
  expect(said).toContain("Shrinking: no way by road to jobs.");
});

test("traffic hardly holds back a small town", () => {
  const { city } = careful(3);
  expect(people(city)).toBeGreaterThan(5000);
  expect(jams(city)).toMatchObject({ cutOff: [] });
  expect(jams(city).held).toBeLessThan(TRAFFIC_NOTICE / 2);
});

test("one link between two halves stalls a city, and main roads get the most out of joined streets", () => {
  const [link, joined, wide] = [
    careful(12, { streets: "one link" }),
    careful(12),
    careful(12, { widen: true }),
  ];
  expect(people(link.city)).toBeLessThan(0.3 * people(joined.city));
  expect(people(wide.city)).toBeGreaterThan(1.02 * people(joined.city));
  // They aren't free.
  expect(wide.city.money.last!.roads).toBeLessThan(joined.city.money.last!.roads);
  // Nobody goes broke over it.
  for (const { lowest } of [link, joined, wide]) expect(lowest).toBeGreaterThan(500);
});

test("a jammed city settles, and its trips don't jump about", () => {
  const { city } = careful(12);
  years(city, 2);
  let [was, moved, count] = [trafficOf(city).minutes, 0, 0];
  for (let day = 0; day < DAYS_IN_YEAR; day++) {
    tick(city);
    const { minutes } = trafficOf(city);
    minutes.forEach((each, at) => {
      if (!each || !was[at]) return;
      count++;
      if (Math.abs(each - was[at]!) > 5) moved++;
    });
    was = minutes;
  }
  expect(moved / count).toBeLessThan(0.001);
});

test("a jammed city goes on the same after it is saved and opened", () => {
  const { city } = careful(8, { streets: "one link", widen: true });
  expect(city.tiles).toContain("main");
  const again = fromFiles(toFiles(city), "Test");
  for (const each of [city, again]) years(each, 1);
  expect(toFiles(again)).toEqual(toFiles(city));
});
