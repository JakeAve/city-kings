// Where cities are kept: a folder of the browser's own, or one the player picked. Both are a directory handle, one file a city.

import type { City } from "../sim/city";
import { ENDING, LONGEST_NAME, pack, readHead, Refused, unpack, type Head } from "./format";

declare global {
  interface FileSystemHandle {
    queryPermission(options: { mode: "readwrite" }): Promise<PermissionState>;
    requestPermission(options: { mode: "readwrite" }): Promise<PermissionState>;
  }
  function showDirectoryPicker(options: {
    mode: "readwrite";
    id: string;
    startIn: "documents";
  }): Promise<FileSystemDirectoryHandle>;
}

export type Folder = FileSystemDirectoryHandle;

/** Every page on this web address shares its storage, and so do the other versions. */
export const STORAGE = "city-kings/2";

// ---- Which folder

/** The browser's own storage. Its folder has no name to show. */
export async function browserFolder(): Promise<Folder> {
  let folder: Folder;
  try {
    folder = await navigator.storage.getDirectory();
  } catch {
    throw new Refused("This browser won't let City Kings save here. Private windows often can't.");
  }
  if (!("createWritable" in FileSystemFileHandle.prototype))
    throw new Refused("This browser is too old to save cities. Update it, then come back.");
  for (const name of STORAGE.split("/"))
    folder = await folder.getDirectoryHandle(name, { create: true });
  return folder;
}
/** Whether the browser has promised not to clear its storage by itself. */
export const isKept = async (): Promise<boolean> =>
  (await navigator.storage.persisted?.().catch(() => false)) ?? false;
/** Asks it to promise. Some browsers ask the player, so only call it when they start or open something. */
export const keepStorage = async (): Promise<boolean> =>
  (await navigator.storage.persist?.().catch(() => false)) ?? false;

export const canPickFolder = () => "showDirectoryPicker" in globalThis;
export const pickFolder = () =>
  showDirectoryPicker({ mode: "readwrite", id: "city-kings-2", startIn: "documents" });

/** Whether the game may write to a picked folder. Asking the player only works right after a click. */
export async function mayWrite(folder: Folder, ask: boolean): Promise<boolean> {
  const mode = { mode: "readwrite" } as const;
  if ((await folder.queryPermission(mode)) === "granted") return true;
  return ask && (await folder.requestPermission(mode)) === "granted";
}

/** Remembers the picked folder for next time, or forgets it. If that fails the player only has to pick it again. */
export const rememberFolder = (folder: Folder | null): Promise<unknown> =>
  handles("readwrite", (store) =>
    folder ? store.put(folder, "cities") : store.delete("cities"),
  ).catch(() => {});
export const rememberedFolder = (): Promise<Folder | null> =>
  handles("readonly", (store) => store.get("cities")).then(
    (folder) => (folder as Folder | undefined) ?? null,
    () => null,
  );

function handles(
  mode: IDBTransactionMode,
  use: (store: IDBObjectStore) => IDBRequest,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(STORAGE, 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore("folders");
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const work = opening.result.transaction("folders", mode);
      const request = use(work.objectStore("folders"));
      work.oncomplete = () => {
        opening.result.close();
        resolve(request.result);
      };
      work.onerror = work.onabort = () => reject(work.error);
    };
  });
}

// ---- Cities

export type Listed = {
  file: string;
  /** When it was last saved, in milliseconds. */
  saved: number;
  /** Null if it can't be read. */
  head: Head | null;
  problem: string | null;
};

/** The cities in a folder, most recently saved first. */
export async function listCities(folder: Folder): Promise<Listed[]> {
  const found: Promise<Listed | null>[] = [];
  for await (const [file, handle] of folder.entries())
    if (handle.kind === "file" && file.endsWith(ENDING))
      found.push(look(file, handle as FileSystemFileHandle));
  const cities = (await Promise.all(found)).filter((city) => city !== null);
  return cities.sort((a, b) => b.saved - a.saved);
}

async function look(name: string, handle: FileSystemFileHandle): Promise<Listed | null> {
  let saved = 0;
  try {
    const file = await handle.getFile();
    // A first save that was cut off leaves an empty file.
    if (!file.size) return null;
    saved = file.lastModified;
    return { file: name, saved, head: await readHead(file), problem: null };
  } catch (error) {
    return { file: name, saved, head: null, problem: explain(error) };
  }
}

export type OpenCity = {
  city: City;
  file: string;
  /** Never call it again before it is done. */
  save(): Promise<void>;
  /** Lets other tabs open it. */
  close(): Promise<void>;
};

/** The browser writes to a second file and swaps it in on `close`, so the old one stays whole until then. */
async function write(folder: Folder, name: string, content: Blob) {
  const file = await folder.getFileHandle(name, { create: true });
  const writer = await file.createWritable();
  try {
    await writer.write(content);
    await writer.close();
  } catch (error) {
    await writer.abort().catch(() => {});
    throw error;
  }
}

/** Two tabs saving one city would overwrite each other. The browser lets go if a tab crashes. */
// ponytail: known by name only, so two picked folders with the same name can block each other's Riverton.
function hold(folder: Folder, file: string): Promise<() => Promise<void>> {
  return new Promise((resolve, reject) => {
    const name = `${STORAGE}/${plain(folder.name)}/${plain(file)}`;
    const held = navigator.locks.request(name, { ifAvailable: true }, (lock) => {
      if (!lock) throw new Refused("This city is open in another tab. Close it there first.");
      return new Promise<void>((letGo) =>
        resolve(() => {
          letGo();
          return held;
        }),
      );
    });
    held.catch(reject);
  });
}

const opened = (folder: Folder, file: string, city: City, close: OpenCity["close"]): OpenCity => ({
  city,
  file,
  save: async () => write(folder, file, await pack(city)),
  close,
});

export async function openCity(folder: Folder, file: string): Promise<OpenCity> {
  const letGo = await hold(folder, file);
  try {
    return opened(folder, file, await unpack(await readCity(folder, file)), letGo);
  } catch (error) {
    await letGo();
    throw error;
  }
}

/** Saves a city under the first free name and opens it. Never touches a city that is there already. */
export async function addCity(folder: Folder, city: City): Promise<OpenCity> {
  const file = await freeName(folder, city.name);
  const letGo = await hold(folder, file);
  try {
    const open = opened(folder, file, city, letGo);
    await open.save();
    return open;
  } catch (error) {
    // The name was free, so all there can be is the empty start of this save.
    await folder.removeEntry(file).catch(() => {});
    await letGo();
    throw error;
  }
}

export async function deleteCity(folder: Folder, file: string): Promise<void> {
  const letGo = await hold(folder, file);
  try {
    await folder.removeEntry(file);
  } finally {
    await letGo();
  }
}

/** Adds a city from a file to the folder, beside any with the same name. */
export async function importCity(folder: Folder, file: Blob): Promise<void> {
  await (await addCity(folder, await unpack(file))).close();
}

export const readCity = async (folder: Folder, file: string): Promise<Blob> =>
  (await folder.getFileHandle(file)).getFile();

/** Gives the player a file to keep. */
export function download(name: string, content: Blob) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(content);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

/** Mac and Windows treat "riverton" and "Riverton" as the same file. */
const plain = (name: string) => name.normalize().toLowerCase();

async function freeName(folder: Folder, name: string): Promise<string> {
  const taken = new Set<string>();
  for await (const each of folder.keys()) taken.add(plain(each));
  const first = fileName(name);
  let free = first + ENDING;
  for (let n = 2; taken.has(plain(free)); n++) free = `${first} ${n}${ENDING}`;
  return free;
}

/** The city's name with anything a file name can't have replaced. */
export function fileName(name: string): string {
  const safe = name
    .normalize()
    .replace(/["*/:<>?\\|~%\p{C}]/gu, "-")
    .slice(0, LONGEST_NAME)
    .replace(/^[\s.]+|[\s.]+$/g, "");
  // Windows keeps these names for itself, with any ending.
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(safe) ? `${safe} city` : safe || "City";
}

/** What went wrong, for the player, or null if they only closed the browser's own dialog. */
export function explain(error: unknown): string | null {
  if (error instanceof Refused) return error.message;
  switch ((error as Error | null)?.name) {
    case "AbortError":
      return null;
    case "NotAllowedError":
      return "City Kings isn't allowed to write to that folder.";
    case "NotFoundError":
      return "That folder, or the city's file in it, was moved or deleted.";
    case "QuotaExceededError":
      return "There's no space left to save in.";
    default:
      return `That didn't work. The browser says: ${(error as Error | null)?.message}`;
  }
}
