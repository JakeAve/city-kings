import type { RuleChanges } from "../src/sim/index";

/**
 * Cities that grow three times as fast as in a game. It saves two thirds of the time, and changes nothing about where a
 * city settles: 8 cities with 3 seeds came out the same. For tests and the bench, where growing itself isn't the question.
 */
export const QUICK = { growth: { grow: 0.3, shrink: 0.12 } } satisfies RuleChanges;

/** A plain road at a minute a tile. For tests whose distances or balance were made for it, until the new scale of the game is agreed. */
export const SLOW = { trips: { slower: 2 } } satisfies RuleChanges;
