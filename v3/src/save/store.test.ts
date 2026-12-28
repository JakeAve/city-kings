import { expect, test } from "vite-plus/test";
import { newCity, pack, unpack } from "../sim";
import { addCity, fileName, type Folder, listCities, openCity } from "./store";

/** A folder in memory, with the parts of a real one that saving uses. */
function folder() {
  const files = new Map<string, File>();
  const state = { full: false, clock: 1 };
  const put = (name: string, content: string) =>
    void files.set(name, new File([content], name, { lastModified: state.clock++ }));
  const handle = (name: string) => ({
    kind: "file",
    name,
    getFile: async () => {
      const file = files.get(name);
      if (!file) throw new DOMException("Gone", "NotFoundError");
      return file;
    },
    createWritable: async () => {
      let next = "";
      return {
        write: async (content: string) => {
          if (state.full) throw new DOMException("Full", "QuotaExceededError");
          next = content;
        },
        close: async () => put(name, next),
        abort: async () => {},
      };
    },
  });
  const dir = {
    name: "cities",
    keys: async function* () {
      yield* files.keys();
    },
    entries: async function* () {
      for (const name of files.keys()) yield [name, handle(name)];
    },
    getFileHandle: async (name: string, options?: { create: boolean }) => {
      if (!files.has(name)) {
        if (!options?.create) throw new DOMException("Gone", "NotFoundError");
        put(name, "");
      }
      return handle(name);
    },
    removeEntry: async (name: string) => void files.delete(name),
  };
  return { files, state, put, dir: dir as unknown as Folder };
}
const text = (name: string, funds = 100) =>
  pack({ ...newCity({ name, seed: 1, map: "empty" }), funds });
const add = (dir: Folder, name: string) => addCity(dir, name, text(name));

test("cities with the same name are kept side by side, and each opens as it was", async () => {
  const { files, dir, put } = folder();
  put("Riverton.city", "a city of version 2");
  const first = await add(dir, "Riverton");
  await (await add(dir, "riverton")).close();
  expect([...files.keys()]).toEqual(["Riverton.city", "Riverton.city3", "riverton 2.city3"]);
  await expect(openCity(dir, "Riverton.city3")).rejects.toThrow("open in another tab");
  await first.save(text("Riverton", 6));
  await first.save(text("Riverton", 5));
  await first.close();
  const again = await openCity(dir, "Riverton.city3");
  expect(unpack(again.text).funds).toBe(5);
  await again.open.close();
  expect((await listCities(dir)).map((each) => each.file)).toEqual([
    "Riverton.city3",
    "riverton 2.city3",
  ]);
  expect(await files.get("Riverton.city")!.text()).toBe("a city of version 2");
});

test("a save that fails keeps the last good file, and a first one leaves nothing", async () => {
  const { files, state, dir } = folder();
  const open = await add(dir, "Fullton");
  const good = files.get("Fullton.city3");
  state.full = true;
  await expect(open.save(text("Fullton"))).rejects.toThrow("Full");
  await expect(add(dir, "Eastwick")).rejects.toThrow("Full");
  expect([...files]).toEqual([["Fullton.city3", good]]);
  state.full = false;
  await open.save(text("Fullton"));
});

test("a file that something else changed or deleted is left alone", async () => {
  const { files, dir, put } = folder();
  const open = await add(dir, "Mine");
  put("Mine.city3", "not mine");
  await expect(open.save(text("Mine"))).rejects.toThrow("Something else changed");
  expect(await files.get("Mine.city3")!.text()).toBe("not mine");
  files.delete("Mine.city3");
  await expect(open.save(text("Mine"))).rejects.toThrow("Gone");
  expect(files.has("Mine.city3")).toBe(false);
  // It can still go on in a new file, though this page holds the old name.
  expect((await add(dir, "Mine")).file).toBe("Mine 2.city3");
});

test("any city name makes a file name that every computer takes", () => {
  expect(fileName(' .a/b:c*"d". ')).toBe("a-b-c--d-");
  expect(fileName("...")).toBe("City");
  expect(fileName("CON")).toBe("CON city");
});
