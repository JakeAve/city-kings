import { expect, test } from "vite-plus/test";
import {
  CRIME_FREE,
  CRIME_REACH,
  CRIME_STEP,
  DAYS_IN_YEAR,
  MOST_OWED,
  PARK_STEP,
  POLICE_CUT,
  PRICES,
  STATION_REACH,
  STATION_UPKEEP,
} from "./balance";
import { undo } from "./build";
import { bigBuildings, isZone, type City } from "./city";
import { fromFiles, toFiles } from "./kings";
import { landOf } from "./land";
import { expected, total } from "./money";
import { powerOf } from "./power";
import { crimeIn, demand, outlook, tick } from "./simulate";
import { coverOf } from "./stations";
import { cityOf, fireproof, guarded, powered, streets } from "./test-city";
import { careful, drag, months, people } from "./test-player";

const years = (city: City, count: number) => {
  for (let day = 0; day < count * DAYS_IN_YEAR; day++) tick(city);
};
const land = (width: number, height: number) =>
  cityOf(...Array<string>(height).fill(".".repeat(width)));

test("a station covers a whole square around it, up to the map's edge, once a road is near enough", () => {
  const city = land(30, 26);
  drag(city, "police", [12, 3, 13, 4]);
  const covered = () => coverOf(city).police.reduce((sum, each) => sum + each, 0);
  expect(covered()).toBe(0);
  drag(city, "road", [16, 4, 16, 4]);
  const { police } = coverOf(city);
  police.forEach((each, at) => {
    const [col, row] = [at % 30, Math.floor(at / 30)];
    const inside =
      col >= 12 - STATION_REACH && col <= 13 + STATION_REACH && row <= 4 + STATION_REACH;
    expect(each).toBe(inside ? 1 : 0);
  });
  expect(covered()).toBe(22 * 15);
  drag(city, "bulldoze", [13, 4, 13, 4]);
  expect(covered()).toBe(0);
});

test("a station is priced, kept up, cleared and undone like a plant", () => {
  const city = land(8, 8);
  const funds = city.money.funds;
  const built = drag(city, "police", [2, 2, 3, 3])!;
  expect(city.money.funds).toBe(funds - PRICES.police);
  expect(expected(city, demand(city)).stations).toBe(-STATION_UPKEEP.police);
  // It makes no power and does no harm to the land.
  drag(city, "road", [0, 5, 7, 5]);
  expect(powerOf(city)).toMatchObject({ makes: 0, needs: 0 });
  expect(landOf(city)(1 * 8 + 2)).toMatchObject({ pollution: 0, value: 50 });
  const again = fromFiles(toFiles(city), "Test");
  expect(bigBuildings(again)).toEqual([{ kind: "police", left: 2, top: 2, right: 3, bottom: 3 }]);

  const cleared = drag(city, "bulldoze", [3, 3, 3, 3])!;
  expect(expected(city, demand(city)).stations).toBe(0);
  undo(city, cleared);
  undo(city, built);
  expect(bigBuildings(city)).toEqual([]);
});

test("crime is what Homes and Shops nearby add up to, less what police do, for every lot", () => {
  const city = streets(40, "HSWH");
  city.sizes = city.tiles.map((on, at) => (isZone(on) ? (on === "works" ? 3 : 2 + (at % 3)) : 0));
  city.money.funds = 1e9;
  drag(city, "bulldoze", [1, 1, 2, 2]);
  drag(city, "police", [1, 1, 2, 2]);
  const { tiles, sizes, width } = city;
  const landAt = landOf(city);
  const seen = new Set<number>();
  tiles.forEach((_, at) => {
    const [col, row] = [at % width, Math.floor(at / width)];
    let crowd = 0;
    tiles.forEach((on, from) => {
      if (on !== "homes" && on !== "shops") return;
      const far = Math.max(
        Math.abs((from % width) - col),
        Math.abs(Math.floor(from / width) - row),
      );
      crowd += sizes[from]! * Math.max(0, CRIME_REACH + 1 - far);
    });
    const policed = col <= 2 + STATION_REACH && row <= 2 + STATION_REACH;
    const cut = CRIME_FREE + (policed ? POLICE_CUT : 0);
    const { crime, value, calm, ...rest } = landAt(at);
    expect(rest.policed).toBe(policed);
    expect(crime).toBe(Math.max(0, Math.round(crowd * CRIME_STEP) - cut));
    expect(value).toBe(Math.max(0, calm - crime));
    if (!policed) seen.add(crime);
  });
  expect(seen.size).toBeGreaterThan(8);
});

test("a small town has no crime, and a big crowded one is held back by it until police come", () => {
  const small = powered(streets(18, "HHSW", true));
  years(small, 6);
  expect(people(small)).toBeGreaterThan(3000);
  expect(crimeIn(small, landOf(small))).toEqual({ some: 0, held: 0 });

  const plain = powered(streets(64, "HHSW", true));
  const safe = powered(guarded(streets(64, "HHSW", true)));
  for (const city of [plain, safe]) years(city, 7);
  expect(crimeIn(plain, landOf(plain)).held).toBeGreaterThan(300);
  // Stations take up land too, and still leave room for more people.
  expect(people(safe)).toBeGreaterThan(1.1 * people(plain));

  // Too late isn't lost: the same stations help the city that waited.
  const late = { ...guarded(plain), seed: plain.seed };
  years(late, 3);
  expect(people(late)).toBeGreaterThan(1.05 * people(plain));
});

/** A full city, far too crowded for its land once there is crime. */
function crowded(): City {
  const city = fireproof(powered(streets(43, "HHSWHW", true)));
  city.sizes = city.tiles.map((on) => (isZone(on) ? 3 : 0));
  city.money.funds = 1e9;
  return city;
}

test("crime empties nothing quickly, and settles", () => {
  const city = crowded();
  const had = people(city);
  months(city, 1);
  expect(people(city)).toBeGreaterThan(0.93 * had);
  years(city, 12);
  expect(people(city)).toBeGreaterThan(0.6 * had);
  let busy = 0;
  for (let day = 0; day < 3 * DAYS_IN_YEAR; day++) if (tick(city)) busy++;
  expect(busy).toBeLessThan(10);
});

test("a lot does what it says about crime, and says what would help", () => {
  const city = crowded();
  const said = new Set<string>();
  const watch = (days: number) => {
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
      for (const each of says) said.add(each);
    }
  };
  watch(150);
  expect(said).toContain("Shrinking: too much crime. Build a police station nearby.");
  expect(said).toContain("Held back by crime. Build a police station nearby.");
  // A park lifts the land as much as that much crime lowers it.
  const landAt = landOf(city);
  const at = city.tiles.findIndex((on, lot) => on === "homes" && landAt(lot).crime > 0);
  const next = structuredClone(city);
  next.tiles[at + 1] = "park";
  next.sizes[at + 1] = 0;
  expect(landOf(next)(at).value).toBeGreaterThan(landAt(at).value + 2 * PARK_STEP);
});

test("Works don't mind crime", () => {
  // Works all in among the Homes and Shops.
  const city = powered(streets(43, "HHSW"));
  city.sizes = city.tiles.map((on) => (isZone(on) ? 3 : 0));
  const [today, landAt, power] = [demand(city), landOf(city), powerOf(city)];
  const works = city.tiles.flatMap((on, at) =>
    on === "works" && landAt(at).crime ? [outlook(city, at, on, today[on], landAt(at), power)] : [],
  );
  expect(works.length).toBeGreaterThan(10);
  for (const says of works) expect(says).not.toMatch(/crime|police|land/);
});

test("a careful city does best with stations where they help, and they cost a good part of its taxes", () => {
  const [helped, never] = [careful(12), careful(12, { stations: "never" })];
  const { city, first, lowest } = helped;
  expect(lowest).toBeGreaterThan(500);
  // Early years don't need any.
  expect(first.police!.people).toBeGreaterThan(5000);
  expect(first.fire!.month).toBeGreaterThan(5 * 12);
  expect(people(city)).toBeGreaterThan(1.15 * people(never.city));
  const { homes, shops, works, stations } = city.money.last!;
  const share = -stations / (homes + shops + works);
  expect(share).toBeGreaterThan(0.08);
  expect(share).toBeLessThan(0.25);
  // Not a free gain: whoever builds none has more money, and fewer people.
  expect(city.money.funds).toBeLessThan(never.city.money.funds);
  expect(never.city.money.funds).toBeGreaterThan(0);
});

test("a town that built too many stations gets out of debt within months by clearing them", () => {
  const city = powered(streets(22, "HHSW", true));
  years(city, 4);
  city.money.funds = 1e6;
  // One plant is enough for it.
  drag(city, "bulldoze", [0, 22, 21, city.height - 1]);
  drag(city, "coal", [1, 22, 3, 24]);
  for (let col = 4; col < 20; col += 2) drag(city, "police", [col, 22, col + 1, 23]);
  expect(total(expected(city, demand(city)))).toBeLessThan(-500);
  city.money.funds = 0;
  months(city, 12);
  expect(city.money.funds).toBe(-MOST_OWED);
  drag(city, "bulldoze", [4, 22, 19, 22]);
  expect(bigBuildings(city)!.map(({ kind }) => kind)).toEqual(["coal"]);
  let waited = 0;
  while (city.money.funds < 0 && waited++ < 60) months(city, 1);
  expect(waited).toBeLessThan(12);
});
