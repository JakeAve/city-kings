import { expect, test } from "vite-plus/test";
import { lookAround } from "./areas";
import { timesTo } from "./flow";
import { act, type Action, newCity, tileAt } from "./index";
import { FAR, footOf, MINUTE } from "./network";
import { layoutOf, rulesOf } from "./world";

test("growth sees an avenue between side streets as fast as trips do", () => {
  const city = newCity({ name: "Test", seed: 1, map: "empty", funds: 1e6 });
  const roads: Action[] = [
    { do: "road", kind: "avenue", from: [5, 40], to: [104, 40] },
    ...Array.from({ length: 25 }, (_, n): Action => {
      const x = 6 + 4 * n;
      return { do: "road", kind: "road", from: [x, 34], to: [x, 46] };
    }),
  ];
  for (const road of roads) expect(act(city, road)).toMatchObject({ ok: true });
  const [rules, { net, areas }] = [rulesOf(city), layoutOf(city)];
  const from = footOf(net, tileAt(5, 40));
  const open = new Float32Array(net.nodeAt.length);
  open[from] = 1;
  const times = timesTo(net, open, 1, rules.trips.workMinutes * MINUTE, true);
  const found = new Map<number, number>();
  lookAround(net, areas, rules)(areas.of[from]!, rules.trips.workMinutes, (area, time) =>
    found.set(area, time),
  );
  for (let x = 20; x <= 104; x += 4) {
    const at = footOf(net, tileAt(x, 40));
    expect(times[at]!).toBeLessThan(FAR);
    expect(Math.abs(found.get(areas.of[at]!)! - times[at]!) / MINUTE).toBeLessThan(1);
  }
});

test("homes on a side street see the train at the avenue of their block", () => {
  const city = newCity({ name: "Test", seed: 1, map: "empty", funds: 1e6 });
  const all: Action[] = [
    { do: "fare", dollars: 0 },
    { do: "road", kind: "avenue", from: [40, 40], to: [47, 40] },
    { do: "road", kind: "road", from: [47, 41], to: [47, 47] },
    { do: "road", kind: "road", from: [90, 38], to: [90, 42] },
    { do: "track", kind: "subway", from: [40, 42], to: [92, 42] },
    { do: "station", at: [40, 42] },
    { do: "station", at: [92, 42] },
  ];
  for (const action of all) expect(act(city, action)).toMatchObject({ ok: true });
  const [rules, { net, areas }] = [rulesOf(city), layoutOf(city)];
  const [home, far] = [areas.of[footOf(net, tileAt(47, 47))]!, footOf(net, tileAt(90, 40))];
  expect(home).not.toBe(areas.of[footOf(net, tileAt(40, 40))]);
  const found = new Set<number>();
  lookAround(net, areas, rules)(home, rules.trips.workMinutes, (area) => found.add(area));
  expect(found).toContain(areas.of[far]!);
});
