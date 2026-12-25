// The player's cities folder: every read and write of it is here.

import type { City } from "./city";
import { fromFiles, fromSave, isKings, Refused, SAVE, toFiles, toSave, type Files } from "./kings";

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

/** Every page on this web address shares browser storage, and so does every major version. */
const STORAGE = "city-kings/1";

// ---- Reading and writing one city's folder

async function readFiles(dir: Folder): Promise<{ files: Files; saved: number }> {
  const files: Files = {};
  let saved = 0;
  for await (const [name, handle] of dir.entries()) {
    if (handle.kind !== "file" || !isKings(name)) continue;
    const file = await (handle as FileSystemFileHandle).getFile();
    files[name] = await file.text();
    saved = Math.max(saved, file.lastModified);
  }
  return { files, saved };
}

async function put(dir: Folder, name: string, text: string) {
  const file = await dir.getFileHandle(name, { create: true });
  // The browser writes to a second file and swaps it in on close, so the old one stays whole until then.
  const writer = await file.createWritable();
  try {
    await writer.write(text);
    await writer.close();
  } catch (error) {
    await writer.abort().catch(() => {});
    throw error;
  }
}

/**
 * Writes files so that all of them change or none do, even if the page dies part way. They go into one file
 * first. Cut short, that file is ignored and the old ones are untouched. Complete, `openCity` finishes the job.
 */
async function writeFiles(dir: Folder, files: Files) {
  await put(dir, SAVE, toSave(files));
  await finishSave(dir, files);
}

async function finishSave(dir: Folder, files: Files) {
  for (const [name, text] of Object.entries(files)) await put(dir, name, text);
  await dir.removeEntry(SAVE);
}

/** A city's files as they are once any interrupted save is finished. Writes nothing. */
function settled({ [SAVE]: save, ...files }: Files): { files: Files; unfinished: Files | null } {
  const unfinished = save === undefined ? null : fromSave(save);
  return { files: { ...files, ...unfinished }, unfinished };
}

// ---- Cities

export type Listed = {
  folder: string;
  name: string;
  /** When it was last saved, in milliseconds. */
  saved: number;
  /** Why it can't be opened, if it can't. */
  refused: Refused | null;
};

/** The cities in a folder, most recently saved first. */
export async function listCities(root: Folder): Promise<Listed[]> {
  const found: Promise<Listed | null>[] = [];
  for await (const [folder, handle] of root.entries())
    if (handle.kind === "directory") found.push(look(folder, handle as Folder));
  const cities = (await Promise.all(found)).filter((city) => city !== null);
  return cities.sort((a, b) => b.saved - a.saved || a.name.localeCompare(b.name));
}

async function look(folder: string, dir: Folder): Promise<Listed | null> {
  let saved = 0;
  try {
    const found = await readFiles(dir);
    saved = found.saved;
    const { files } = settled(found.files);
    // Not a city, or one whose very first save was cut off.
    if (!Object.keys(files).length) return null;
    return { folder, name: fromFiles(files, folder).name, saved, refused: null };
  } catch (error) {
    const refused = error instanceof Refused ? error : new Refused("This city can't be read.");
    return { folder, name: folder, saved, refused };
  }
}

export type OpenCity = {
  city: City;
  folder: string;
  /** Writes what changed since the last save. Never call it again before it is done. */
  save(): Promise<void>;
  /** Lets other tabs open it. */
  close(): Promise<void>;
};

/** The name is in use, so nothing was created. */
export class Taken extends Refused {}

/** Two tabs saving one city would overwrite each other. The browser lets go if a tab crashes. */
// ponytail: known by name only, so two cities folders both called "My cities" can block each other's Riverton.
function hold(root: Folder, folder: string): Promise<() => Promise<void>> {
  return new Promise((resolve, reject) => {
    const name = `${STORAGE}/${plain(root.name)}/${plain(folder)}`;
    const held = navigator.locks.request(name, { ifAvailable: true }, (lock) => {
      if (!lock) throw new Taken(`${folder} is open in another tab. Close it there first.`);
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

function opened(
  dir: Folder,
  city: City,
  folder: string,
  onDisk: Files,
  close: () => Promise<void>,
): OpenCity {
  let written = onDisk;
  const save = async () => {
    const files = toFiles(city);
    const changed = Object.entries(files).filter(([name, text]) => written[name] !== text);
    if (!changed.length) return;
    // If this fails some files may be new and some old, so the next save has to write them all.
    written = {};
    await writeFiles(dir, Object.fromEntries(changed));
    written = files;
  };
  return { city, folder, save, close };
}

export async function openCity(root: Folder, folder: string): Promise<OpenCity> {
  const letGo = await hold(root, folder);
  try {
    const dir = await root.getDirectoryHandle(folder);
    const { files, unfinished } = settled((await readFiles(dir)).files);
    const city = fromFiles(files, folder);
    if (unfinished) await finishSave(dir, unfinished);
    return opened(dir, city, folder, files, letGo);
  } catch (error) {
    await letGo();
    throw error;
  }
}

/** Makes a new folder for a city and opens it. Never touches a folder that has anything in it. */
export async function createCity(
  root: Folder,
  city: City,
  folder = folderName(city.name),
): Promise<OpenCity> {
  const letGo = await hold(root, folder);
  try {
    if (await isTaken(root, folder))
      throw new Taken(`There's already a folder called ${folder} in ${root.name}.`);
    const dir = await root.getDirectoryHandle(folder, { create: true }).catch((error) => {
      // The browser's own rules for names are longer than ours.
      if (error instanceof TypeError)
        throw new Refused("A folder can't have that name. Try another.");
      throw error;
    });
    const open = opened(dir, city, folder, {}, letGo);
    await open.save();
    return open;
  } catch (error) {
    await letGo();
    throw error;
  }
}

/** Saves a city that can't be saved where it is into another folder, under the first free name. */
export async function copyCity(root: Folder, city: City): Promise<OpenCity> {
  const folder = folderName(city.name);
  for (let n = 1; ; n++) {
    try {
      return await createCity(root, city, n === 1 ? folder : `${folder} ${n}`);
    } catch (error) {
      if (!(error instanceof Taken)) throw error;
    }
  }
}

/** Mac and Windows treat "riverton" and "Riverton" as the same folder. */
const plain = (name: string) => name.normalize().toLowerCase();

async function isTaken(root: Folder, folder: string): Promise<boolean> {
  for await (const [name, handle] of root.entries()) {
    if (plain(name) !== plain(folder)) continue;
    if (handle.kind === "file") return true;
    // A start that was cut off leaves nothing but the beginning of its first save, and Chrome's own copy of it.
    for await (const inside of (handle as Folder).keys())
      if (inside !== SAVE && !(inside.startsWith(SAVE) && inside.endsWith(".crswap"))) return true;
    const { files } = settled((await readFiles(handle as Folder)).files);
    if (Object.keys(files).length) return true;
  }
  return false;
}

/** The city's name with anything a folder can't have replaced. */
export function folderName(name: string): string {
  const safe = name
    .normalize()
    .replace(/["*/:<>?\\|~\p{C}]/gu, "-")
    .replace(/^[\s.]+|[\s.]+$/g, "");
  return safe || "City";
}

// ---- Which folder

export const canPickFolder = () => "showDirectoryPicker" in globalThis;

/** Lets the player choose the cities folder. Call `rememberFolder` once it has proved usable. */
export async function pickFolder(): Promise<Folder> {
  const root = await showDirectoryPicker({
    mode: "readwrite",
    id: "city-kings-1",
    startIn: "documents",
  });
  for await (const [name, handle] of root.entries())
    if (handle.kind === "file" && isKings(name))
      throw new Refused("That's a city's own folder. Choose the folder that holds it.");
  return root;
}

/** If storage is blocked, the player only has to choose again next time. */
export const rememberFolder = (root: Folder): Promise<unknown> =>
  storage("readwrite", (store) => store.put(root, "cities")).catch(() => {});

export const rememberedFolder = (): Promise<Folder | null> =>
  storage<Folder | undefined>("readonly", (store) => store.get("cities")).then(
    (root) => root ?? null,
    () => null,
  );

/** Whether the game may write to the folder. Asking the player only works right after a click. */
export async function mayWrite(root: Folder, ask: boolean): Promise<boolean> {
  const mode = { mode: "readwrite" } as const;
  if ((await root.queryPermission(mode)) === "granted") return true;
  return ask && (await root.requestPermission(mode)) === "granted";
}

function storage<T>(
  mode: IDBTransactionMode,
  use: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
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

/** What went wrong, for the player, or null if they only closed the browser's own dialog. */
export function explain(error: unknown, root: string): string | null {
  if (error instanceof Refused) return error.message;
  switch ((error as Error).name) {
    case "AbortError":
      return null;
    case "NotAllowedError":
      return `City Kings isn't allowed to write to ${root}.`;
    case "NotFoundError":
      return `${root}, or the city's folder in it, was moved or deleted.`;
    case "QuotaExceededError":
      return "Your disk is full.";
    default:
      return `City Kings can't use ${root}. The browser says: ${(error as Error).message}`;
  }
}
