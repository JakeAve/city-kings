import { expect, test } from "vite-plus/test";
import { newCity } from "../sim/city";
import { addCity, deleteCity, fileName, listCities, openCity, type Folder } from "./store";

/** A folder in memory, with the parts of a real one that saving uses. */
function folder() {
  const files = new Map<string, Blob>();
  const state = { full: false };
  const handle = (name: string) => ({
    kind: "file",
    getFile: async () => files.get(name)!,
    createWritable: async () => {
      let next = new Blob([]);
      return {
        write: async (content: Blob) => {
          if (state.full) throw new DOMException("Full", "QuotaExceededError");
          next = content;
        },
        close: async () => void files.set(name, next),
        abort: async () => {},
      };
    },
  });
  const dir = {
    name: "2",
    keys: async function* () {
      yield* files.keys();
    },
    entries: async function* () {
      for (const name of files.keys()) yield [name, handle(name)];
    },
    getFileHandle: async (name: string) => {
      if (!files.has(name)) files.set(name, new Blob([]));
      return handle(name);
    },
    removeEntry: async (name: string) => void files.delete(name),
  };
  return { files, state, dir: dir as unknown as Folder };
}

test("cities with the same name are kept side by side, and each opens as it was", async () => {
  const { files, dir } = folder();
  const first = await addCity(dir, newCity("Riverton", 1));
  await (await addCity(dir, newCity("riverton", 2))).close();
  expect([...files.keys()]).toEqual(["Riverton.city", "riverton 2.city"]);
  await expect(openCity(dir, "Riverton.city")).rejects.toThrow("open in another tab");
  first.city.funds = 5;
  await first.save();
  await first.close();
  const again = await openCity(dir, "Riverton.city");
  expect(again.city.funds).toBe(5);
  await again.close();
  await deleteCity(dir, "riverton 2.city");
  expect((await listCities(dir)).map((city) => city.head?.funds)).toEqual([5]);
});

test("a save that fails keeps the last good one, and a first one leaves nothing", async () => {
  const { files, state, dir } = folder();
  const open = await addCity(dir, newCity("Riverton", 1));
  const good = files.get("Riverton.city");
  state.full = true;
  await expect(open.save()).rejects.toThrow("Full");
  await expect(addCity(dir, newCity("Eastwick", 1))).rejects.toThrow("Full");
  expect([...files]).toEqual([["Riverton.city", good]]);
});

test("any city name makes a file name that every computer takes", () => {
  expect(fileName(' .a/b:c*"d". ')).toBe("a-b-c--d-");
  expect(fileName("...")).toBe("City");
  expect(fileName("CON")).toBe("CON city");
});
