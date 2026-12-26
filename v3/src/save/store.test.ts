import { expect, test } from "vite-plus/test";
import { newCity } from "../sim";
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
const city = (name: string) => newCity({ name, seed: 1, map: "empty" });

test("cities with the same name are kept side by side, and each opens as it was", async () => {
  const { files, dir, put } = folder();
  put("Riverton.city", "a city of version 2");
  const first = await addCity(dir, city("Riverton"));
  await (await addCity(dir, city("riverton"))).close();
  expect([...files.keys()]).toEqual(["Riverton.city", "Riverton.city3", "riverton 2.city3"]);
  await expect(openCity(dir, "Riverton.city3")).rejects.toThrow("open in another tab");
  first.city.funds = 5;
  await first.save();
  await first.save();
  await first.close();
  const again = await openCity(dir, "Riverton.city3");
  expect(again.city.funds).toBe(5);
  await again.close();
  expect((await listCities(dir)).map((each) => each.file)).toEqual([
    "Riverton.city3",
    "riverton 2.city3",
  ]);
  expect(await files.get("Riverton.city")!.text()).toBe("a city of version 2");
});

test("a save that fails keeps the last good file, and a first one leaves nothing", async () => {
  const { files, state, dir } = folder();
  const open = await addCity(dir, city("Fullton"));
  const good = files.get("Fullton.city3");
  state.full = true;
  await expect(open.save()).rejects.toThrow("Full");
  await expect(addCity(dir, city("Eastwick"))).rejects.toThrow("Full");
  expect([...files]).toEqual([["Fullton.city3", good]]);
  state.full = false;
  await open.save();
});

test("a city with a broken number never overwrites a good file", async () => {
  const { files, dir } = folder();
  const open = await addCity(dir, city("Nanton"));
  const good = files.get("Nanton.city3");
  open.city.funds = NaN;
  await expect(open.save()).rejects.toThrow("broken (funds)");
  await expect(addCity(dir, open.city)).rejects.toThrow("broken (funds)");
  expect([...files]).toEqual([["Nanton.city3", good]]);
});

test("a file that is damaged, or that something else changed or deleted, is left alone", async () => {
  const { files, dir, put } = folder();
  put("Broken.city3", "{");
  await expect(openCity(dir, "Broken.city3")).rejects.toThrow("damaged");
  // A failed opening lets go of the file.
  await expect(openCity(dir, "Broken.city3")).rejects.toThrow("damaged");
  expect(await files.get("Broken.city3")!.text()).toBe("{");

  const open = await addCity(dir, city("Mine"));
  put("Mine.city3", "not mine");
  await expect(open.save()).rejects.toThrow("Something else changed");
  expect(await files.get("Mine.city3")!.text()).toBe("not mine");
  files.delete("Mine.city3");
  await expect(open.save()).rejects.toThrow("Gone");
  expect(files.has("Mine.city3")).toBe(false);
  // It can still go on in a new file, though this page holds the old name.
  expect((await addCity(dir, open.city)).file).toBe("Mine 2.city3");
});

test("any city name makes a file name that every computer takes", () => {
  expect(fileName(' .a/b:c*"d". ')).toBe("a-b-c--d-");
  expect(fileName("...")).toBe("City");
  expect(fileName("CON")).toBe("CON city");
});
