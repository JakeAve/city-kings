import { expect, test, vi } from "vite-plus/test";
import { bigBuildings, emptyLand, newCity, newMoney, noBuildings, type Land } from "./city";
import {
  copyCity,
  createCity,
  folderName,
  listCities,
  openCity,
  pickFolder,
  type Folder,
} from "./folder";
import { SAVE, toSave } from "./kings";

const error = (name: string) => new DOMException(name, name);

/** Counts every change to the disk, and can fail one of them or every one from there on. */
class Disk {
  steps = 0;
  failAt = Infinity;
  dead = false;
  step() {
    this.steps++;
    if (this.steps === this.failAt || (this.dead && this.steps > this.failAt))
      throw error("NotAllowedError");
  }
}

/** Does what Chrome was seen to do: a new file is there but empty until its writer closes. */
class FakeFolder {
  kind = "directory" as const;
  inside = new Map<string, FakeFolder | FakeFile>();
  name: string;
  disk: Disk;
  gone = false;
  constructor(name: string, disk = new Disk()) {
    this.name = name;
    this.disk = disk;
  }
  async *entries() {
    if (this.gone) throw error("NotFoundError");
    yield* this.inside;
  }
  async *keys() {
    yield* this.inside.keys();
  }
  async getDirectoryHandle(name: string, options?: { create: boolean }) {
    return this.#get(name, "directory", options?.create, () => new FakeFolder(name, this.disk));
  }
  async getFileHandle(name: string, options?: { create: boolean }) {
    return this.#get(name, "file", options?.create, () => new FakeFile(this.disk));
  }
  async removeEntry(name: string) {
    this.disk.step();
    if (!this.inside.delete(name)) throw error("NotFoundError");
  }
  #get(name: string, kind: string, create = false, make: () => FakeFolder | FakeFile) {
    if (this.gone) throw error("NotFoundError");
    const found = this.inside.get(name);
    if (found && found.kind !== kind) throw error("TypeMismatchError");
    if (found) return found;
    if (!create) throw error("NotFoundError");
    this.disk.step();
    const made = make();
    this.inside.set(name, made);
    return made;
  }
}

class FakeFile {
  kind = "file" as const;
  text = "";
  lastModified = 0;
  disk: Disk;
  constructor(disk: Disk) {
    this.disk = disk;
  }
  async getFile() {
    return { text: async () => this.text, lastModified: this.lastModified };
  }
  async createWritable() {
    let next = "";
    return {
      write: async (text: string) => void (next += text),
      close: async () => {
        this.disk.step();
        this.text = next;
      },
      abort: async () => {},
    };
  }
}

type Contents = Record<string, string>;
let roots = 0;

/** A cities folder of its own for each test, because locks go by its name. */
function folderWith(cities: Record<string, Contents> = {}) {
  const root = new FakeFolder(`My cities ${roots++}`);
  for (const [name, files] of Object.entries(cities)) {
    const dir = new FakeFolder(name, root.disk);
    for (const [file, text] of Object.entries(files)) {
      const made = new FakeFile(root.disk);
      made.text = text;
      dir.inside.set(file, made);
    }
    root.inside.set(name, dir);
  }
  return { fake: root, disk: root.disk, root: root as unknown as Folder };
}

const contents = (root: FakeFolder, city: string): Contents =>
  Object.fromEntries(
    [...(root.inside.get(city) as FakeFolder).inside].map(([n, f]) => [n, (f as FakeFile).text]),
  );

const kings = (fields: object) =>
  JSON.stringify({ game: "city-kings", version: 1, format: 1, ...fields });

/** A whole map with one letter on every tile. */
const mapOf = (letter: string, width = 64, height = 64) =>
  kings({ format: 2, tiles: Array<string>(height).fill(letter.repeat(width)) });
const sizesOf = (digit: string, width = 64, height = 64) =>
  kings({ format: 3, sizes: Array<string>(height).fill(digit.repeat(width)) });

test("a city opens as it was left", async () => {
  const { root, fake } = folderWith();
  const made = await createCity(root, newCity("Riverton"));
  made.city.tiles.splice(0, 6, "road", "homes", "empty", "shops", "works", "road");
  made.city.sizes.splice(0, 6, 0, 3, 0, 1, 2, 0);
  made.city.day = 400;
  made.city.money.funds = -250;
  made.city.money.tax = 13;
  made.city.money.month.building = 90;
  await made.save();
  await made.close();
  const open = await openCity(root, "Riverton");
  expect(open.city).toEqual(made.city);
  expect(Object.keys(contents(fake, "Riverton"))).toEqual([
    "city.kings",
    "map.kings",
    "buildings.kings",
    "money.kings",
  ]);
  await open.close();
});

test("saving a city that hasn't changed writes nothing", async () => {
  const { root, disk } = folderWith();
  const open = await createCity(root, newCity("Riverton"));
  const before = disk.steps;
  await open.save();
  expect(disk.steps).toBe(before);
  await open.close();
});

test("a page that dies at any step of a save leaves the old city or the new one", async () => {
  const seen = new Set<string>();
  let step = 1;
  for (; ; step++) {
    const { root, disk } = folderWith();
    const open = await createCity(root, { ...newCity("Riverton"), seed: 1 });
    open.city.seed = 2;
    open.city.tiles[4095] = "road";
    disk.failAt = disk.steps + step;
    disk.dead = true;
    const died = await open.save().then(
      () => false,
      () => true,
    );
    disk.failAt = Infinity;
    await open.close();

    const [listed] = await listCities(root);
    const reopened = await openCity(root, "Riverton");
    const { city } = reopened;
    expect(listed).toMatchObject({ name: "Riverton", refused: null });
    expect(city.tiles[4095]).toBe(city.seed === 1 ? "empty" : "road");
    seen.add(died ? `died, ${city.seed}` : `saved, ${city.seed}`);
    await reopened.close();
    if (!died) break;
  }
  expect(step).toBeGreaterThan(4);
  expect([...seen].sort()).toEqual(["died, 1", "died, 2", "saved, 2"]);
});

test("a save cut off between two files is finished when the city opens", async () => {
  const [before, after] = [kings({ name: "Riverton", seed: 1 }), kings({ name: "New", seed: 2 })];
  const files = { "city.kings": after, "map.kings": mapOf("H") };
  const { root, fake, disk } = folderWith({
    Riverton: { "city.kings": before, "map.kings": mapOf("."), [SAVE]: toSave(files) },
  });
  // Looking at the list must not write anything.
  expect((await listCities(root))[0]).toMatchObject({ name: "New" });
  expect(disk.steps).toBe(0);
  // Dying again while finishing changes nothing either.
  for (let step = 1; step <= 3; step++) {
    disk.failAt = disk.steps + step;
    disk.dead = true;
    await expect(openCity(root, "Riverton")).rejects.toThrow();
    disk.failAt = Infinity;
  }
  const open = await openCity(root, "Riverton");
  expect(open.city).toMatchObject({ name: "New", seed: 2 });
  expect(new Set(open.city.tiles)).toEqual(new Set(["homes"]));
  expect(contents(fake, "Riverton")).toEqual(files);
  await open.close();
});

test("a save that failed part way is written whole by the next one", async () => {
  for (let step = 1; step <= 5; step++) {
    const { root, fake, disk } = folderWith();
    const open = await createCity(root, { ...newCity("Riverton"), seed: 1 });
    const first = contents(fake, "Riverton");
    open.city.seed = 2;
    open.city.tiles[0] = "road";
    disk.failAt = disk.steps + step;
    await expect(open.save()).rejects.toThrow();
    // Back to what was last saved, though the disk may already hold the newer one.
    open.city.seed = 1;
    open.city.tiles[0] = "empty";
    await open.save();
    expect(contents(fake, "Riverton")).toEqual(first);
    await open.close();
  }
});

test("a start that was cut off isn't listed, and its name can be used again", async () => {
  for (let step = 1; ; step++) {
    const { root, disk } = folderWith();
    disk.failAt = step;
    disk.dead = true;
    const made = await createCity(root, newCity("Riverton")).catch(() => null);
    disk.failAt = Infinity;
    if (made) {
      await made.close();
      expect(step).toBeGreaterThan(4);
      break;
    }
    const listed = await listCities(root);
    if (listed.length) expect(listed[0]!.refused).toBe(null);
    const open = listed.length
      ? await openCity(root, "Riverton")
      : await createCity(root, newCity("Riverton"));
    expect(open.city.name).toBe("Riverton");
    await open.close();
  }
});

test("a city with a file it can't use is listed with the reason and never written to", async () => {
  const good = kings({ name: "Riverton", seed: 1 });
  const bad: [Contents, string][] = [
    [{ "city.kings": "{ oops" }, "city.kings can't be read."],
    [{ "city.kings": "" }, "city.kings can't be read."],
    [{ "city.kings": "[]" }, "city.kings can't be read."],
    [{ "city.kings": '{"game":"chess","version":1,"format":1}' }, "city.kings can't be read."],
    [{ "city.kings": kings({ width: "wide" }) }, "city.kings can't be read."],
    [{ "city.kings": kings({ width: 0 }) }, "city.kings can't be read."],
    [{ "city.kings": kings({ format: null }) }, "city.kings can't be read."],
    [{ "city.kings": good, "map.kings": "\0\0" }, "map.kings can't be read."],
    [
      { "city.kings": good, "map.kings": kings({ format: 9 }) },
      "Made with a newer release. Reload the page to update.",
    ],
    [{ "city.kings": kings({ format: 2 }) }, "map.kings is missing."],
    ...[
      kings({ format: 2 }),
      kings({ format: 2, tiles: "." }),
      kings({ format: 2, tiles: [] }),
      kings({ format: 2, tiles: Array(64).fill(null) }),
      mapOf(".", 64, 63),
      mapOf(".", 63, 64),
      mapOf(".", 65, 65),
      mapOf("h"),
      mapOf("?"),
      // Part of a coal plant at the edge, because 64 lots don't split into threes.
      mapOf("C"),
    ].map((map): [Contents, string] => [
      { "city.kings": good, "map.kings": map },
      "map.kings can't be read.",
    ]),
    [
      { "city.kings": kings({ format: 3 }), "map.kings": mapOf("H") },
      "buildings.kings is missing.",
    ],
    [
      { "city.kings": kings({ format: 3 }), "buildings.kings": sizesOf("0") },
      "map.kings is missing.",
    ],
    ...[
      kings({ format: 3 }),
      sizesOf("0", 64, 63),
      sizesOf("0", 63, 64),
      sizesOf("5"),
      sizesOf(" "),
    ].map((buildings): [Contents, string] => [
      { "city.kings": good, "map.kings": mapOf("H"), "buildings.kings": buildings },
      "buildings.kings can't be read.",
    ]),
    // Works never get that big.
    [
      { "city.kings": good, "map.kings": mapOf("W"), "buildings.kings": sizesOf("4") },
      "buildings.kings can't be read.",
    ],
    // A building on a road.
    [
      { "city.kings": good, "map.kings": mapOf("#"), "buildings.kings": sizesOf("1") },
      "buildings.kings can't be read.",
    ],
    [
      {
        "city.kings": kings({ format: 4 }),
        "map.kings": mapOf("H"),
        "buildings.kings": sizesOf("0"),
      },
      "money.kings is missing.",
    ],
    ...[
      {},
      { funds: 1.5 },
      { funds: "10" },
      { funds: null },
      { tax: -1 },
      { tax: 21 },
      { month: null },
      { month: { homes: 0 } },
      { last: {} },
      { last: undefined },
    ].map((wrong, at): [Contents, string] => [
      {
        "city.kings": good,
        "map.kings": mapOf("H"),
        "buildings.kings": sizesOf("0"),
        "money.kings": kings({ format: 4, ...(at ? { ...newMoney(), ...wrong } : {}) }),
      },
      "money.kings can't be read.",
    ]),
    // Parks have been in there since format 5, so a file without them has lost something.
    [
      {
        "city.kings": good,
        "map.kings": mapOf("H"),
        "buildings.kings": sizesOf("0"),
        "money.kings": kings({
          format: 5,
          ...newMoney(),
          month: { homes: 0, shops: 0, works: 0, roads: 0, building: 0 },
        }),
      },
      "money.kings can't be read.",
    ],
    // The same for power since format 6.
    [
      {
        "city.kings": good,
        "map.kings": mapOf("H"),
        "buildings.kings": sizesOf("0"),
        "money.kings": kings({
          format: 6,
          ...newMoney(),
          month: { homes: 0, shops: 0, works: 0, roads: 0, parks: 0, building: 0 },
        }),
      },
      "money.kings can't be read.",
    ],
    // And for stations since format 7.
    [
      {
        "city.kings": good,
        "map.kings": mapOf("H"),
        "buildings.kings": sizesOf("0"),
        "money.kings": kings({
          format: 7,
          ...newMoney(),
          month: { homes: 0, shops: 0, works: 0, roads: 0, parks: 0, power: 0, building: 0 },
        }),
      },
      "money.kings can't be read.",
    ],
    ...[-1, 1.5, "1"].map((day): [Contents, string] => [
      { "city.kings": kings({ day }) },
      "city.kings can't be read.",
    ]),
    [{ "city.kings": kings({ version: 2 }) }, "Made with City Kings 2."],
    [{ "city.kings": good, [SAVE]: kings({ version: 2 }) }, "Made with City Kings 2."],
    [{ "city.kings": good, [SAVE]: kings({ files: { "../x.kings": "" } }) }, `${SAVE} can't`],
    [{ "city.kings": good, [SAVE]: toSave({ "map.kings": "oops" }) }, "map.kings can't be read."],
  ];
  for (const [files, reason] of bad) {
    const { root, fake, disk } = folderWith({ Riverton: files });
    const [listed] = await listCities(root);
    expect(listed!.refused!.message).toContain(reason);
    await expect(openCity(root, "Riverton")).rejects.toThrow(reason);
    await expect(createCity(root, newCity("riverton"))).rejects.toThrow();
    expect(contents(fake, "Riverton")).toEqual(files);
    expect(disk.steps).toBe(0);
  }
});

test("a file the browser can't read is not taken for a missing one", async () => {
  const { root, fake, disk } = folderWith({ Riverton: { "city.kings": kings({}) } });
  const file = (fake.inside.get("Riverton") as FakeFolder).inside.get("city.kings") as FakeFile;
  file.getFile = async () => {
    throw error("NotReadableError");
  };
  expect((await listCities(root))[0]!.refused!.message).toBe("This city can't be read.");
  await expect(openCity(root, "Riverton")).rejects.toThrow("NotReadableError");
  expect(disk.steps).toBe(0);
});

// Each saved by the release that brought in that format. Never change these files: add a folder for each new format.
const samples = import.meta.glob<string>("./samples/*/*.kings", {
  query: "?raw",
  import: "default",
  eager: true,
});

test("a city from the first release still opens", async () => {
  const { root } = folderWith({
    Riverton: { "city.kings": samples["./samples/format-1/city.kings"]! },
  });
  const open = await openCity(root, "Riverton");
  expect(open.city).toEqual({
    name: "Riverton",
    seed: 526829584,
    width: 64,
    height: 64,
    tiles: emptyLand(64, 64),
    sizes: noBuildings(64, 64),
    day: 0,
    money: newMoney(),
    fire: null,
  });
  await open.close();
});

test("a city from the first release with a map opens exactly as it was saved", async () => {
  const files = {
    "city.kings": samples["./samples/format-2/city.kings"]!,
    "map.kings": samples["./samples/format-2/map.kings"]!,
  };
  const { root } = folderWith({ Riverton: files });
  const open = await openCity(root, "Riverton");
  const { city } = open;
  const count = (land: Land) => city.tiles.filter((tile) => tile === land).length;
  expect(city).toMatchObject({ name: "Riverton", seed: 526829584, width: 64, height: 64, day: 0 });
  expect(city.sizes).toEqual(noBuildings(64, 64));
  expect([count("road"), count("homes"), count("shops"), count("works")]).toEqual([39, 37, 6, 6]);
  // Which way round it is: this road runs across, near the middle.
  expect(city.tiles.slice(30 * 64 + 24, 30 * 64 + 39)).toEqual(Array(15).fill("road"));
  await open.close();
});

test("a city from the first release where time passes opens with its date and buildings", async () => {
  const files = Object.fromEntries(
    ["city.kings", "map.kings", "buildings.kings"].map((name) => [
      name,
      samples[`./samples/format-3/${name}`]!,
    ]),
  );
  const { root } = folderWith({ Riverton: files });
  const open = await openCity(root, "Riverton");
  const { sizes, ...city } = open.city;
  expect(city).toMatchObject({ name: "Riverton", seed: 526829584, day: 181 });
  const count = (size: number) => sizes.filter((each) => each === size).length;
  expect([count(0), count(1), count(2), count(3)]).toEqual([4061, 18, 14, 3]);
  await open.close();
});

test("a city from the first release with money opens with it, partway through a month", async () => {
  const names = ["city.kings", "map.kings", "buildings.kings", "money.kings"];
  const files = Object.fromEntries(
    names.map((name) => [name, samples[`./samples/format-4/${name}`]!]),
  );
  const { root } = folderWith({ "Harbor Point": files });
  const open = await openCity(root, "Harbor Point");
  expect(open.city).toMatchObject({ name: "Harbor Point", seed: 3985445510, day: 279 });
  expect(open.city.money).toEqual({
    // What it was saved with. The one coal plant that its buildings need now is free.
    funds: 7960,
    tax: 12,
    freePlant: true,
    month: {
      homes: 130680,
      shops: 29340,
      works: 28080,
      roads: 189,
      parks: 0,
      power: 0,
      stations: 0,
      building: 0,
    },
    last: {
      homes: 143,
      shops: 32,
      works: 30,
      grant: 100,
      roads: -42,
      parks: 0,
      power: 0,
      stations: 0,
      building: 0,
      letOff: 0,
    },
  });
  await open.close();
});

test("a city from the first release with parks opens as it was saved", async () => {
  const names = ["city.kings", "map.kings", "buildings.kings", "money.kings"];
  const files = Object.fromEntries(
    names.map((name) => [name, samples[`./samples/format-5/${name}`]!]),
  );
  const { root } = folderWith({ "Maple Bay": files });
  const open = await openCity(root, "Maple Bay");
  const { city } = open;
  expect(city).toMatchObject({ name: "Maple Bay", seed: 2087527945, day: 577 });
  expect(city.tiles.indexOf("park")).toBe(30 * 64 + 25);
  const count = (size: number) => city.sizes.filter((each) => each === size).length;
  expect([count(1), count(2), count(3), count(4)]).toEqual([23, 25, 27, 1]);
  expect(city.money).toEqual({
    // What it was saved with. The one coal plant that its buildings need now is free.
    funds: 9122,
    tax: 10,
    freePlant: true,
    month: {
      homes: 102200,
      shops: 14350,
      works: 29050,
      roads: 217,
      parks: 7,
      power: 0,
      stations: 0,
      building: 0,
    },
    last: {
      homes: 145,
      shops: 21,
      works: 41,
      grant: 100,
      roads: -62,
      parks: -40,
      power: 0,
      stations: 0,
      building: 0,
      letOff: 0,
    },
  });
  await open.close();
});

test("a city from the first release with power opens exactly as it was saved", async () => {
  const names = ["city.kings", "map.kings", "buildings.kings", "money.kings"];
  const files = Object.fromEntries(
    names.map((name) => [name, samples[`./samples/format-6/${name}`]!]),
  );
  const { root } = folderWith({ "Cedar Point": files });
  const open = await openCity(root, "Cedar Point");
  const { city } = open;
  expect(city).toMatchObject({ name: "Cedar Point", seed: 2993763036, day: 525 });
  expect(bigBuildings(city)).toEqual([{ kind: "coal", left: 40, top: 29, right: 42, bottom: 31 }]);
  const count = (size: number) => city.sizes.filter((each) => each === size).length;
  expect([count(1), count(2), count(3), count(4)]).toEqual([13, 29, 53, 1]);
  expect(city.money).toMatchObject({
    funds: 4417,
    tax: 10,
    freePlant: false,
    month: { homes: 334200, parks: 15, power: 1500 },
    last: { homes: 219, parks: -40, power: -100 },
  });
  await open.close();
});

test("a city from the first release with stations and fires opens in the middle of its fire", async () => {
  const names = ["city.kings", "map.kings", "buildings.kings", "money.kings"];
  const files = Object.fromEntries(
    names.map((name) => [name, samples[`./samples/format-7/${name}`]!]),
  );
  const { root } = folderWith({ "Elm Hill": files });
  const open = await openCity(root, "Elm Hill");
  const { city } = open;
  expect(city).toMatchObject({ name: "Elm Hill", seed: 7, day: 1848 });
  expect(bigBuildings(city)!.filter(({ kind }) => kind !== "solar")).toEqual([
    { kind: "police", left: 9, top: 10, right: 10, bottom: 11 },
    { kind: "fire", left: 18, top: 10, right: 19, bottom: 11 },
  ]);
  expect(city.fire).toEqual({ left: 45, lots: [769, 768, 726, 725] });
  expect(city.money).toMatchObject({
    funds: 48438,
    month: { power: 27000, stations: 6300 },
    last: { power: -1500, stations: -338 },
  });
  await open.close();
});

test("a city from the first release with main roads opens as it was saved", async () => {
  const names = ["city.kings", "map.kings", "buildings.kings", "money.kings"];
  const files = Object.fromEntries(
    names.map((name) => [name, samples[`./samples/format-8/${name}`]!]),
  );
  const { root } = folderWith({ "Cedar Falls": files });
  const open = await openCity(root, "Cedar Falls");
  const { city } = open;
  expect(city).toMatchObject({ name: "Cedar Falls", seed: 139438470, day: 379 });
  const count = (land: Land) => city.tiles.filter((tile) => tile === land).length;
  expect([count("road"), count("main")]).toEqual([12, 13]);
  expect(city.tiles.indexOf("main")).toBe(30 * 64 + 26);
  // Its main roads cost three times as much as roads to keep.
  expect(city.money).toMatchObject({
    funds: 4333,
    month: { roads: 969 },
    last: { roads: -102, power: -100 },
  });
  await open.close();
});

test("missing files and fields get defaults, and other files are left alone", async () => {
  const { root, fake } = folderWith({
    Old: { "city.kings": kings({}), "notes.txt": "mine", "._city.kings": "\0" },
    NoCityFile: { "map.kings": mapOf("#") },
    Holiday: { "photo.jpg": "" },
  });
  expect((await listCities(root)).map((city) => city.folder).sort()).toEqual(["NoCityFile", "Old"]);
  const open = await openCity(root, "Old");
  expect(open.city).toEqual({ ...newCity("Old"), seed: 0 });
  open.city.tiles[0] = "road";
  await open.save();
  expect(contents(fake, "Old")).toMatchObject({ "notes.txt": "mine", "._city.kings": "\0" });
  await open.close();
});

test("the list is newest first, and keeps the folder's name for copies", async () => {
  const { root, fake } = folderWith({
    Riverton: { "city.kings": kings({ name: "Riverton" }) },
    "Riverton copy": { "city.kings": kings({ name: "Riverton" }) },
  });
  const copy = fake.inside.get("Riverton copy") as FakeFolder;
  (copy.inside.get("city.kings") as FakeFile).lastModified = 5;
  expect(await listCities(root)).toEqual([
    { folder: "Riverton copy", name: "Riverton", saved: 5, refused: null },
    { folder: "Riverton", name: "Riverton", saved: 0, refused: null },
  ]);
});

test("a name that is already a folder is refused, and a copy takes the next free one", async () => {
  const { root, fake } = folderWith({
    riverton: { "mine.txt": "" },
    "Riverton 2": { a: "" },
    Leftover: { [SAVE]: "", [`${SAVE}.1.crswap`]: "{" },
  });
  await (await createCity(root, newCity("Leftover"))).close();
  await expect(createCity(root, newCity("Riverton"))).rejects.toThrow(
    "There's already a folder called Riverton",
  );
  expect(contents(fake, "riverton")).toEqual({ "mine.txt": "" });
  const city = newCity("Riverton");
  const copy = await copyCity(root, city);
  expect(copy.folder).toBe("Riverton 3");
  expect(copy.city).toBe(city);
  await copy.close();
});

test("a city can only be open once, until it is closed", async () => {
  const { root } = folderWith();
  const open = await createCity(root, newCity("Riverton"));
  await expect(openCity(root, "Riverton")).rejects.toThrow("open in another tab");
  await open.close();
  await (await openCity(root, "Riverton")).close();
});

test("a city's folder that was deleted is not brought back", async () => {
  const { root, fake } = folderWith();
  const open = await createCity(root, newCity("Riverton"));
  (fake.inside.get("Riverton") as FakeFolder).gone = true;
  fake.inside.delete("Riverton");
  open.city.seed = 2;
  await expect(open.save()).rejects.toThrow("NotFoundError");
  expect([...fake.inside.keys()]).toEqual([]);
  await open.close();
});

test("any name makes a folder name that is safe", () => {
  expect(folderName("St. Louis")).toBe("St. Louis");
  expect(folderName("São Paulo 東京")).toBe("São Paulo 東京");
  expect(folderName("A/B: \\ C?")).toBe("A-B- - C-");
  expect(folderName(" ../.. ")).toBe("-");
  expect(folderName("...")).toBe("City");
  expect(folderName("Tab\there")).toBe("Tab-here");
});

test("a city's own folder can't be the cities folder, but a city may be named like a file", async () => {
  const { root } = folderWith({ "Foo.kings": { "city.kings": kings({}) } });
  vi.stubGlobal("showDirectoryPicker", async () => root);
  expect(await pickFolder()).toBe(root);
  vi.stubGlobal("showDirectoryPicker", () => root.getDirectoryHandle("Foo.kings"));
  await expect(pickFolder()).rejects.toThrow("That's a city's own folder.");
  vi.unstubAllGlobals();
});
