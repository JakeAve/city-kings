import { expect, test, vi } from "vite-plus/test";
import { at, Ground, newCity, place, put, Tile } from "../sim/city";
import { createBeds } from "./beds";
import { createSound } from "./index";
import { createDesk } from "./desk";
import { bar, PHRASE } from "./music";
import { sceneAt } from "./scene";

vi.mock("./beds", { spy: true });
vi.mock("./desk", { spy: true });

test("the scene is what stands near the middle of the view", () => {
  const city = newCity("Test", 1);
  const quiet = { city: 0, traffic: 0, works: 0, water: 0, disaster: 0, train: 0, seaport: 0 };
  expect(sceneAt(city, { x: 60, y: 50 }, "day")).toEqual({ ...quiet, time: "day" });

  for (let y = 0; y < 40; y++)
    for (let x = 0; x < 40; x++) {
      put(city, at(x, y), y % 4 ? Tile.Homes : Tile.Road);
      city.level[at(x, y)] = 4;
    }
  city.fields.traffic.data.fill(200);
  for (let y = 60; y < 100; y++) for (let x = 0; x < 40; x++) city.ground[at(x, y)] = Ground.Water;
  place(city, at(100, 80), Tile.Seaport, 4);

  const town = sceneAt(city, { x: 20, y: 20 }, "night");
  expect(town).toMatchObject({ city: 1, traffic: 1, works: 0, water: 0, time: "night" });
  expect(sceneAt(city, { x: 20, y: 80 }, "day")).toMatchObject({ city: 0, traffic: 0, water: 1 });
  expect(sceneAt(city, { x: 102, y: 82 }, "day").seaport).toBeGreaterThan(0.9);
  expect(town.seaport).toBe(0);
});

test("a fire or a monster nearby is heard, and a far one isn't", () => {
  const city = newCity("Test", 1);
  put(city, at(60, 50), Tile.Fire);
  const fire = sceneAt(city, { x: 60, y: 50 }, "day").disaster;
  expect(fire).toBeGreaterThan(0);
  const beast = { id: 1, kind: "monster", z: 0, fromX: 0, fromY: 0, heading: 0, age: 0 } as const;
  city.actors.push({ ...beast, x: 62, y: 50, memo: [] });
  expect(sceneAt(city, { x: 60, y: 50 }, "day").disaster).toBeGreaterThan(fire);
  expect(sceneAt(city, { x: 10, y: 10 }, "day").disaster).toBe(0);
});

test("a view off the map is silent, not broken", () => {
  const scene = sceneAt(newCity("Test", 1), { x: -500, y: 900 }, "day");
  expect(Object.values(scene).filter((v) => v !== "day")).toEqual([0, 0, 0, 0, 0, 0, 0]);
});

test("the music keeps to its bars and the piano's middle, is never empty, and repeats only for the same seed", () => {
  const phrases = new Set<string>();
  for (let n = 0; n < 60 * PHRASE; n++) {
    const notes = bar(n, 5);
    expect(notes).toEqual(bar(n, 5));
    expect(notes.length).toBeGreaterThan(3);
    for (const { part, at, midi, length, force } of notes) {
      expect(at >= 0 && at < 4 && length > 0 && force > 0 && force <= 1).toBe(true);
      const [low, high] = part === "bass" ? [30, 64] : [45, 88];
      if (part !== "brush") expect(midi >= low! && midi <= high!).toBe(true);
    }
    const chord = notes.filter((note) => note.part === "chords");
    for (const { midi } of notes.filter((note) => note.part === "tune"))
      expect(chord.every((note) => (midi - note.midi) % 12 !== 1)).toBe(true);
    if (n % PHRASE === 0) phrases.add(JSON.stringify(notes));
  }
  expect(phrases.size).toBe(60);
  expect(bar(9, 5)).not.toEqual(bar(9, 6));
});

test("settings are remembered, and nonsense in storage is not used", () => {
  const stored = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  });
  const usual = createSound().settings;
  expect(usual).toMatchObject({ musicOn: true, muted: false });
  createSound().set({ effects: 7, muted: true });
  expect(createSound().settings).toEqual({ ...usual, effects: 1, muted: true });
  stored.set([...stored.keys()][0]!, '{"effects":"loud","music":null}');
  expect(createSound().settings).toEqual(usual);
  stored.set([...stored.keys()][0]!, "{");
  expect(createSound().settings).toEqual(usual);
  vi.unstubAllGlobals();
});

test("leaving a city while muted quiets it, so that it isn't heard after", () => {
  const beds = vi.fn();
  vi.mocked(createBeds).mockReturnValueOnce(beds);
  const knob = () => ({ gain: { value: 0, setTargetAtTime() {} } });
  vi.mocked(createDesk).mockReturnValueOnce({
    master: knob(),
    effects: knob(),
    music: knob(),
  } as never);
  vi.stubGlobal(
    "AudioContext",
    class {
      currentTime = 0;
      resume = async () => {};
      suspend = async () => {};
      close = async () => {};
    },
  );
  const sound = createSound();
  sound.music(false);
  sound.unlock();
  const scene = sceneAt(newCity("Test", 1), { x: 60, y: 50 }, "day");
  sound.ambience(scene);
  sound.set({ muted: true });
  sound.ambience(scene);
  expect(beds).toHaveBeenCalledOnce();
  sound.ambience(null);
  expect(beds).toHaveBeenLastCalledWith(null);
  sound.close();
  vi.unstubAllGlobals();
});

test("nothing breaks before a gesture, or where there is no sound at all", () => {
  const sound = createSound();
  sound.effect("build");
  sound.ambience(null);
  sound.music(true);
  sound.hidden(true);
  sound.unlock();
  sound.effect("click");
  sound.close();
});
