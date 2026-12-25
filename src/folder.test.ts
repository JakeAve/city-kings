import { expect, test, vi } from "vite-plus/test";
import { newCity } from "./city";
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

/** A second file, as later releases will have. This release only checks that it is one of ours. */
const later = (n: number) => kings({ n });

test("a city opens as it was left", async () => {
  const { root, fake } = folderWith();
  const made = await createCity(root, newCity("Riverton"));
  made.city.width = 90;
  await made.save();
  await made.close();
  const open = await openCity(root, "Riverton");
  expect(open.city).toEqual(made.city);
  expect(Object.keys(contents(fake, "Riverton"))).toEqual(["city.kings"]);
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
    Object.assign(open.city, { seed: 2, width: 90 });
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
    expect([city.seed, city.width]).toEqual(city.seed === 1 ? [1, 64] : [2, 90]);
    seen.add(died ? `died, ${city.seed}` : `saved, ${city.seed}`);
    await reopened.close();
    if (!died) break;
  }
  expect(step).toBeGreaterThan(4);
  expect([...seen].sort()).toEqual(["died, 1", "died, 2", "saved, 2"]);
});

test("a save cut off between two files is finished when the city opens", async () => {
  const [before, after] = [kings({ name: "Riverton", seed: 1 }), kings({ name: "New", seed: 2 })];
  const files = { "city.kings": after, "map.kings": later(2) };
  const { root, fake, disk } = folderWith({
    Riverton: { "city.kings": before, "map.kings": later(2), [SAVE]: toSave(files) },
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
  expect(contents(fake, "Riverton")).toEqual(files);
  await open.close();
});

test("a save that failed part way is written whole by the next one", async () => {
  for (let step = 1; step <= 4; step++) {
    const { root, fake, disk } = folderWith();
    const open = await createCity(root, { ...newCity("Riverton"), seed: 1 });
    const first = contents(fake, "Riverton");
    open.city.seed = 2;
    disk.failAt = disk.steps + step;
    await expect(open.save()).rejects.toThrow();
    // Back to what was last saved, though the disk may already hold the newer one.
    open.city.seed = 1;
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
      { "city.kings": good, "map.kings": kings({ format: 2 }) },
      "Made with a newer release. Reload the page to update.",
    ],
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

// Saved by the first release that could save. Never change these files: add a folder for each new format.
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
  expect(open.city).toEqual({ name: "Riverton", seed: 526829584, width: 64, height: 64 });
  await open.close();
});

test("missing files and fields get defaults, and other files are left alone", async () => {
  const { root, fake } = folderWith({
    Old: { "city.kings": kings({}), "notes.txt": "mine", "._city.kings": "\0" },
    NoCityFile: { "map.kings": later(1) },
    Holiday: { "photo.jpg": "" },
  });
  expect((await listCities(root)).map((city) => city.folder).sort()).toEqual(["NoCityFile", "Old"]);
  const open = await openCity(root, "Old");
  expect(open.city).toEqual({ name: "Old", seed: 0, width: 64, height: 64 });
  open.city.width = 65;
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
