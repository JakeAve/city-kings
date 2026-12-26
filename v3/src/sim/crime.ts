import type { Rules } from "../balance";

/** Crime comes from crowds and from people without a job. Police take some of it away. */
export const crimeOf = (
  rules: Rules,
  crowd: Float32Array,
  jobless: Float32Array,
  police: Float32Array,
): Float32Array =>
  crowd.map((levels, i) => {
    const { base, crowd: each, jobless: idle, most, police: help } = rules.crime;
    const rough = base + levels * each + jobless[i]! * idle;
    return Math.min(most, rough * (1 - help * police[i]!));
  });

/** What crime does to land value: a safe place is worth more. */
export function safetyPoints(rules: Rules, crime: number): number {
  const { even, safe, unsafe } = rules.crime;
  return (even - crime) * (crime < even ? safe : unsafe);
}
