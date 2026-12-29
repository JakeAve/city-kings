import type { Rules } from "../balance";
import { type Area, each } from "./fields";

/** Crime comes from crowds and from people without a job. Police take some of it away. */
export function crimeOf(
  rules: Rules,
  crowd: Float32Array,
  jobless: Float32Array,
  trouble: Float32Array,
  police: Float32Array,
  areas: readonly Area[],
  /** Land outside of these areas has the crime of an empty place, or 0 if nobody asks. */
  isAll: boolean,
): Float32Array {
  const { base, crowd: full, jobless: idle, most, police: help, ...bad } = rules.crime;
  return each(
    areas,
    (i) => {
      const rough =
        base +
        crowd[i]! * full +
        jobless[i]! * idle +
        Math.min(1, trouble[i]! / bad.troubleFull) * bad.trouble;
      return Math.min(most, rough * (1 - help * police[i]!));
    },
    isAll ? Math.min(most, base) : 0,
  );
}

/** What crime does to land value: a safe place is worth more. */
export function safetyPoints(rules: Rules, crime: number): number {
  const { even, safe, unsafe } = rules.crime;
  return (even - crime) * (crime < even ? safe : unsafe);
}
