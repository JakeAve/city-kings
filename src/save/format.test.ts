import { expect, test } from "vite-plus/test";
import { DISASTER_PEOPLE } from "../balance";
import { at, Ground, newCity, place, put, roll, tell, Tile, type City } from "../sim/city";
import { build, planBuild, type Tool } from "../sim/build";
import { DISASTERS, strike } from "../sim/disasters";
import { makeLand } from "../sim/terrain";
import { robot } from "../sim/robot";
import { SCENARIOS, startScenario } from "../sim/scenarios";
import { tick, wake } from "../sim/tick";
import { pack, readHead, Refused, unpack } from "./format";

/** A bit of everything, with no two values alike where that can be helped. */
function messy(): City {
  const city = newCity("Ríverton / 2 🏙", 4_000_000_000, 2);
  for (let i = 0; i < 3000; i++) {
    const where = Math.floor(roll(city) * city.tiles.length);
    if (roll(city) < 0.3) city.ground[where] = Ground.Water;
    put(city, where, [Tile.Trees, Tile.Road, Tile.Fire, Tile.RailWire][i % 4]!);
    city.since[where] = i % 256;
    city.powered[where] = 1;
  }
  place(city, at(114, 94), Tile.Airport, 6, 3);
  place(city, at(10, 10), Tile.Homes, 3, 200, 4);
  place(city, at(0, 99), Tile.Works, 1, 255, 1);
  for (const field of Object.values(city.fields))
    field.data.forEach((_, i) => (field.data[i] = roll(city) * 256));
  Object.assign(city, { tick: 12_345, funds: -7.5, taxRate: 20, disasters: false, people: 9 });
  city.demand.shops = -0.123;
  city.lastBudget = { tax: 1, roads: 2, police: 3, fire: 4 };
  const month = { step: 1, homes: 2, shops: 3, works: 4, people: 5, funds: 6 };
  city.months = [{ ...month, crime: 7, pollution: 8, landValue: 9, traffic: 10 }];
  city.report = {
    score: 512,
    scoreChange: -3,
    approval: 61,
    problems: [{ problem: "taxes", share: 40 }],
    assessed: 99,
  };
  const place_ = { x: 1.5, y: 2, z: 0, fromX: 1, fromY: 2 };
  city.actors = [{ id: 1, kind: "monster", ...place_, heading: 1, age: 3, memo: [1, 2, 3, 4, 0] }];
  city.outcome = "won";
  city.scenario = "floods";
  city.taxSum = 21;
  city.advised = { roads: 7 };
  tell(city, "A fire!", "danger", at(3, 3));
  tell(city, "Nothing.");
  return city;
}

test("a messy city comes back just as it was", async () => {
  const city = messy();
  const file = await pack(city);
  expect(file.size).toBeLessThan(120_000);
  expect((await readHead(file)).name).toBe(city.name);
  const back = await unpack(file);
  for (const key of Object.keys(newCity("", 0)) as (keyof City)[])
    expect(back[key], key).toEqual(city[key]);
  expect(roll(back)).toBe(roll(city));
});

test("a save is of one moment, even if time passes before it is written", async () => {
  const city = messy();
  const writing = pack(city);
  city.tiles.fill(Tile.Rubble);
  expect((await unpack(await writing)).tiles[at(114, 94)]).toBe(Tile.Airport);
});

test("damaged and foreign files are refused in words", async () => {
  const file = await pack(messy());
  const bytes = new Uint8Array(await file.arrayBuffer());
  const changed = bytes.slice();
  changed[changed.length - 500]! ^= 8;
  const files = [
    new Blob([]),
    new Blob(["hello"]),
    new Blob(['{"game":"Chess"}\nabc']),
    new Blob(['{"game":"City Kings","version":99}\n']),
    file.slice(0, file.size - 100),
    new Blob([changed]),
  ];
  for (const each of files) await expect(unpack(each)).rejects.toBeInstanceOf(Refused);
});

test("a city that would break the game is refused", async () => {
  const breaks: ((city: City) => void)[] = [
    (city) => (city.plot[at(50, 50)] = at(114, 94)),
    (city) => (city.side[at(119, 50)] = 2),
    (city) => (city.tiles[5] = 99),
    (city) => (city.ground[5] = 7),
    (city) => (city.taxRate = 1000),
    (city) => (city.name = " "),
    (city) => (city.actors[0]!.kind = "dragon" as never),
    (city) => (city.months = [{} as never]),
    (city) => (city.funding.police = "all" as never),
    (city) => (city.fields.crime.w = 3),
    // These open, then freeze the game or stop every later save.
    (city) => (city.actors = Array.from({ length: 100_000 }, () => city.actors[0]!)),
    (city) => (city.actors[0]!.x = 1e300),
    (city) => (city.actors[0]!.fromY = 1e6),
    (city) => Object.assign(city.actors[0]!, { kind: "train", memo: [5, 9, 9, 0] }),
    (city) => Object.assign(city.actors[0]!, { kind: "ship", memo: [5, 0, 0, 0] }),
    (city) => (city.level[at(0, 99)] = 255),
    (city) => place(city, at(5, 5), Tile.Homes, 90),
    (city) => place(city, at(5, 5), Tile.Police, 2),
    (city) => (city.tick = Number.MAX_SAFE_INTEGER),
    (city) => (city.nextActor = Number.MAX_SAFE_INTEGER),
    (city) => (city.funds = 1e300),
    (city) => (city.months = Array.from({ length: 1e5 }, () => city.months[0]!)),
    (city) => (city.years = Array.from({ length: 1e5 }, () => city.months[0]!)),
  ];
  for (const change of breaks) {
    const city = messy();
    change(city);
    await expect(pack(city).then(unpack), String(change)).rejects.toBeInstanceOf(Refused);
  }
  const city = messy();
  city.funds = Number.NaN;
  await expect(pack(city)).rejects.toBeInstanceOf(Refused);
});

test("a sound file with a wrong value in it is refused", async () => {
  const file = new Uint8Array(await (await pack(messy())).arrayBuffer());
  const start = file.indexOf(10) + 1;
  const through = async (part: Uint8Array<ArrayBuffer>, change: GenericTransformStream) =>
    new Uint8Array(await new Response(new Blob([part]).stream().pipeThrough(change)).arrayBuffer());
  const body = await through(file.slice(start), new DecompressionStream("deflate"));
  const where = new TextDecoder("latin1").decode(body).indexOf('"difficulty":2');
  expect(where).toBeGreaterThan(0);
  body[where + 13] = "7".charCodeAt(0);
  const again = await through(body, new CompressionStream("deflate"));
  await expect(unpack(new Blob([file.slice(0, start), again]))).rejects.toBeInstanceOf(Refused);
});

test("a file from before a field was added gets that field's first value", async () => {
  const { needs: _, since: __, ...old } = messy();
  const city = await unpack(await pack(old as City));
  expect(city.needs).toEqual(newCity("", 0).needs);
  expect(city.since).toEqual(newCity("", 0).since);
});

test("a real city can always be saved, whatever disasters leave of it", async () => {
  const city = newCity("Test", 3);
  makeLand(city);
  city.funds = 1e6;
  const tools: Tool[] = ["coal", "homes", "police", "road", "works", "airport", "nuclear", "shops"];
  let built = 0;
  for (let y = 4; y < 92; y += 9)
    for (let x = 4; x < 112; x += 9) {
      const tool = tools[built % tools.length]!;
      if (build(city, planBuild(city, tool, at(x, y), at(x + 4, y + 4)))) built++;
    }
  expect(built).toBeGreaterThan(40);
  wake(city);
  for (const disaster of DISASTERS) {
    strike(city, disaster);
    for (let i = 0; i < 240; i++) {
      tick(city);
      if (i % 80 === 0) expect((await unpack(await pack(city))).tiles).toEqual(city.tiles);
    }
  }
});

test("an opened city goes on exactly as if it had never been closed", async () => {
  const city = newCity("Test", 4);
  makeLand(city);
  city.funds = 100_000;
  wake(city);
  const play = robot(city);
  play(5 * 12);
  city.people = DISASTER_PEOPLE;
  strike(city, "monster");
  // From many days of the month, and through a few of its ends.
  for (let n = 0; n < 24; n++) {
    const opened = await unpack(await pack(city));
    for (let i = 0; i < 71; i++) {
      tick(city);
      tick(opened);
    }
    expect(opened.dice).toBe(city.dice);
    expect(opened).toEqual(city);
  }
});

test("every scenario can be saved, from its first day and through its troubles", async () => {
  for (const { id } of SCENARIOS) {
    const city = startScenario(id);
    await pack(city);
    for (const disaster of DISASTERS) {
      strike(city, disaster);
      for (let i = 0; i < 97; i++) tick(city);
      await pack(city);
    }
  }
});
