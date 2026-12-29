// Cities on the player's disk: one folder they picked, one file a city, exactly as `pack` writes it.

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

/** Every version shares this web address's storage, so all names start with this. */
const STORAGE = "city-kings/3";
/** Not the ending of versions 1 and 2, so that no version lists or overwrites another's files. */
export const ENDING = ".city3";
const LONGEST_NAME = 40;

/** Something the player should read as it is. */
export class Refused extends Error {}

// ---- Which folder

export const canPickFolder = () => "showDirectoryPicker" in globalThis;
export const pickFolder = () =>
  showDirectoryPicker({ mode: "readwrite", id: "city-kings-3", startIn: "documents" });

/** Whether the page may read and write the folder. Asking the player only works right after a click. */
export async function mayWrite(folder: Folder, ask: boolean): Promise<boolean> {
  const mode = { mode: "readwrite" } as const;
  if ((await folder.queryPermission(mode)) === "granted") return true;
  return ask && (await folder.requestPermission(mode)) === "granted";
}

/** Remembers the folder for next time. If that fails, the player only has to pick it again. */
export const rememberFolder = (folder: Folder): Promise<unknown> =>
  handles("readwrite", (store) => store.put(folder, "cities")).catch(() => {});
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

/**
 * Where cities are kept in a browser that can't pick a folder: a folder of its own storage, which the player never sees. Null
 * if the browser can't write there either.
 */
export async function browserFolder(): Promise<Folder | null> {
  try {
    if (!("createWritable" in FileSystemFileHandle.prototype)) return null;
    const root = await navigator.storage.getDirectory();
    const ours = await root.getDirectoryHandle("city-kings", { create: true });
    return await ours.getDirectoryHandle("3", { create: true });
  } catch {
    return null;
  }
}

/** Gives the player a city that is kept, as a file. */
export async function downloadFile(folder: Folder, file: string): Promise<void> {
  const content = await (await folder.getFileHandle(file)).getFile();
  download(file.slice(0, -ENDING.length), await content.text());
}

// ---- Cities

export interface Listed {
  file: string;
  /** When it was last written, in milliseconds. */
  saved: number;
  bytes: number;
}

/** The city files in a folder, newest first. A damaged one is listed too: opening it says what is wrong. */
export async function listCities(folder: Folder): Promise<Listed[]> {
  const cities: Listed[] = [];
  for await (const [file, handle] of folder.entries()) {
    if (handle.kind !== "file" || !file.endsWith(ENDING)) continue;
    // It may be gone since the folder was read.
    const now = await (handle as FileSystemFileHandle).getFile().catch(() => null);
    if (now) cities.push({ file, saved: now.lastModified, bytes: now.size });
  }
  return cities.sort((a, b) => b.saved - a.saved);
}

export interface OpenCity {
  file: string;
  /** Never call it again before it is done. */
  save(text: string): Promise<void>;
  /** Lets other tabs open it. */
  close(): Promise<void>;
}

const stampOf = (file: File) => `${file.lastModified} ${file.size}`;

/** Writes a file and tells its new stamp. The browser swaps the new one in on `close`, so the old one stays whole until then. */
async function write(handle: FileSystemFileHandle, text: string): Promise<string> {
  const writer = await handle.createWritable();
  try {
    await writer.write(text);
    await writer.close();
  } catch (error) {
    await writer.abort().catch(() => {});
    throw error;
  }
  return stampOf(await handle.getFile());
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

/** `stamp` is of the file as this page last read or wrote it. If it differs, something else wrote the file. */
const opened = (
  handle: FileSystemFileHandle,
  stamp: string,
  close: OpenCity["close"],
): OpenCity => ({
  file: handle.name,
  save: async (text) => {
    if (stampOf(await handle.getFile()) !== stamp)
      throw new Refused("Something else changed this city's file, so it was left alone.");
    stamp = await write(handle, text);
  },
  close,
});

/** The text isn't checked. If there is no city in it, close it again. */
export async function openCity(
  folder: Folder,
  file: string,
): Promise<{ open: OpenCity; text: string }> {
  const letGo = await hold(folder, file);
  try {
    const handle = await folder.getFileHandle(file);
    const content = await handle.getFile();
    return { open: opened(handle, stampOf(content), letGo), text: await content.text() };
  } catch (error) {
    await letGo();
    throw error;
  }
}

/** Saves a city under the first free name and opens it. Never touches a file that is there already. */
export async function addCity(folder: Folder, name: string, text: string): Promise<OpenCity> {
  const { file, letGo } = await holdFreeName(folder, name);
  try {
    const handle = await folder.getFileHandle(file, { create: true });
    if ((await handle.getFile()).size)
      throw new Refused("Another file just took this name. Try again.");
    try {
      return opened(handle, await write(handle, text), letGo);
    } catch (error) {
      // Only the empty start of this save is taken away.
      if (!(await handle.getFile().catch(() => null))?.size)
        await folder.removeEntry(file).catch(() => {});
      throw error;
    }
  } catch (error) {
    await letGo();
    throw error;
  }
}

/** Gives the player a file to keep. */
export function download(name: string, text: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text]));
  link.download = fileName(name) + ENDING;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

/** Mac and Windows treat "riverton" and "Riverton" as the same file. */
const plain = (name: string) => name.normalize().toLowerCase();

/** A name can be free but still held by a page whose file was deleted. Then the next one is used. */
async function holdFreeName(folder: Folder, name: string) {
  const taken = new Set<string>();
  for await (const each of folder.keys()) taken.add(plain(each));
  const first = fileName(name);
  for (let n = 1; ; n++) {
    const file = `${first}${n > 1 ? ` ${n}` : ""}${ENDING}`;
    if (taken.has(plain(file))) continue;
    try {
      return { file, letGo: await hold(folder, file) };
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
    }
  }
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
export function reason(error: unknown): string | null {
  const { name, message } = error as Error;
  switch (name) {
    case "AbortError":
      return null;
    case "NotAllowedError":
      return "City Kings isn't allowed to use that folder.";
    case "NotFoundError":
      return "That folder, or the city's file in it, was moved or deleted.";
    case "QuotaExceededError":
      return "There's no space left to save in.";
    default:
      return message;
  }
}
