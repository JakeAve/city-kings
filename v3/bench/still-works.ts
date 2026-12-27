import { expect, test } from "vite-plus/test";
import { grow } from "./grow";

/** Each city has at least this many people: about half of those of December 2026. Only a real break gets under it, not tuning. The big cities take too long here. */
export function stillWorks(cities: [id: string, least: number][]) {
  test.each(cities)("%s still works", (id, least) => {
    const { numbers } = grow({ id, seed: 1, tries: {}, blocks: 5 });
    const people = numbers.people!;
    expect(people).toBeGreaterThan(least);
    expect(numbers.jobless).toBeLessThan(0.25);
    // A small loss can be tuning. The cities that should fail lose ten times as much.
    expect(numbers["budget.net"]).toBeGreaterThan(-people / 200);
  });
}
