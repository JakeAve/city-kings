import { GRADES, GROWTH_STILL, PEOPLE_IN_UNIT, JOB_WEIGHT, SCORE_SURE } from "../balance";
import { unitsAt, zoneOf } from "./census";
import type { City, FieldName, Zone } from "./city";
import { hasRoad, isBuilding, isZone, readField, Tile, xOf, yOf } from "./city";
import { CAP_LIFTS, taxEffect, wanted } from "./demand";
import { nearestRoad } from "./traffic";
import { heldBackBy, type Limit, placeScore, scoreOf } from "./zones";

export type Grade = "none" | "low" | "medium" | "high" | "very high";
export type Reason = { text: string; good: boolean };
export type Why = {
  /** The most important first. Empty for things with nothing to say. */
  reasons: Reason[];
  facts: {
    value: Grade;
    crime: Grade;
    pollution: Grade;
    traffic: Grade;
    growth: "growing" | "steady" | "shrinking";
    /** Null if it doesn't use power. */
    power: boolean | null;
    /** People who live or work in the building. */
    people: number;
  };
};

const NAMES: Record<Zone, string> = { homes: "Homes", shops: "Shops", works: "Works" };
const LIMITS: Record<Limit, string> = {
  road: "No road or rail within 3 tiles.",
  trips: "Trips from here don't get anywhere. It needs the other zones closer by road.",
  pollution: "Too much pollution for more homes.",
  crime: "Too much crime to grow. A police station nearby would help.",
  density: "Too few neighbors for apartments. Fill in the area around it.",
  value: "The land isn't worth enough for bigger shops.",
};
const CAP_WORDS = { stadium: "a stadium", airport: "an airport", seaport: "a seaport" } as const;

/** Why a tile is doing well or badly, in plain words, and the facts about it. */
export function why(city: City, i: number): Why {
  const [first, x, y] = [city.plot[i]!, xOf(i), yOf(i)];
  const tile = city.tiles[i]!;
  const grade = (field: FieldName): Grade => {
    const value = readField(city.fields[field], x, y);
    return (["none", "low", "medium", "high", "very high"] as const)[
      GRADES.filter((from) => value >= from).length
    ]!;
  };
  const growth = readField(city.fields.growth, x, y);
  const units = isZone(tile) ? unitsAt(city, first) : 0;
  return {
    reasons: isZone(tile)
      ? zoneReasons(city, first)
      : isBuilding(tile)
        ? civicReasons(city, first)
        : roadReasons(city, i),
    facts: {
      value: grade("landValue"),
      crime: grade("crime"),
      pollution: grade("pollution"),
      traffic: grade("traffic"),
      growth: growth > GROWTH_STILL ? "growing" : growth < GROWTH_STILL ? "shrinking" : "steady",
      power: isBuilding(tile) ? city.powered[i] === 1 : null,
      people: Math.round(units * PEOPLE_IN_UNIT * (tile === Tile.Homes ? 1 : JOB_WEIGHT)),
    },
  };
}

const bad = (text: string): Reason => ({ text, good: false });
const good = (text: string): Reason => ({ text, good: true });
const noPower = (city: City) =>
  bad(
    city.power.made && city.power.used >= city.power.made
      ? "No power. The plants can't make enough."
      : "No power. Connect it to a power plant.",
  );

function zoneReasons(city: City, i: number): Reason[] {
  const zone = zoneOf(city.tiles[i]!);
  const reasons: Reason[] = [];
  const limit = heldBackBy(city, i);
  if (!city.powered[i]) reasons.push(noPower(city));
  if (limit) reasons.push(bad(LIMITS[limit]));
  const need = CAP_LIFTS[zone];
  const demand = wanted(city, zone);
  if (city.needs[need])
    reasons.push(bad(`The city needs ${CAP_WORDS[need]} before more ${NAMES[zone]} come.`));
  else if (demand > SCORE_SURE) reasons.push(good(`The city wants more ${NAMES[zone]}.`));
  else if (demand < -SCORE_SURE)
    reasons.push(bad(`The city has more ${NAMES[zone]} than it needs.`));
  if (taxEffect(city) < 0 && demand < 0) reasons.push(bad("High taxes keep people away."));
  const spot = placeScore(city, i);
  if (zone === "homes" && spot > SCORE_SURE) reasons.push(good("A nice place to live."));
  if (zone === "homes" && spot < -SCORE_SURE)
    reasons.push(
      bad("Not a nice place to live. Less pollution, less crime or a park nearby would help."),
    );
  if (reasons.every((r) => r.good) && scoreOf(city, i) < SCORE_SURE)
    reasons.push(good("Steady. It may grow or shrink a little."));
  return reasons;
}

function civicReasons(city: City, i: number): Reason[] {
  const tile = city.tiles[i];
  const reasons: Reason[] = [];
  if (tile === Tile.Park) return reasons;
  if (!city.powered[i]) reasons.push(noPower(city));
  if (tile === Tile.Police || tile === Tile.FireStation) {
    if (nearestRoad(city, i) === -1)
      reasons.push(bad("No road or rail within 3 tiles, so it works at half strength."));
    if (city.effect[tile === Tile.Police ? "police" : "fire"] < 1)
      reasons.push(bad("It doesn't get all the money it needs."));
    if (!reasons.length) reasons.push(good("Working at full strength."));
  }
  const { made, used, unpowered } = city.power;
  if ((tile === Tile.Coal || tile === Tile.Nuclear) && used >= made && unpowered)
    reasons.push(bad("The power plants can't make enough for the whole city."));
  return reasons;
}

function roadReasons(city: City, i: number): Reason[] {
  return hasRoad(city.tiles[i]!) && city.effect.roads < 1
    ? [bad("Roads don't get all the money they need, so they may fall apart.")]
    : [];
}
