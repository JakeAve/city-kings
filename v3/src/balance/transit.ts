/** Times are in thirds of a minute. Prices are for a tile, a station, a stop or a dock. Upkeep is dollars a year. */
export const transit = {
  rail: { price: 20, upkeep: 1.4, overWater: 5, station: 150, stationUpkeep: 30 },
  subway: { price: 80, upkeep: 2.8, overWater: 2, station: 300, stationUpkeep: 50 },
  bus: { upkeep: 0.6, stop: 25, stopUpkeep: 4, every: 4, slower: 1, room: 4_000 },
  ferry: { dock: 100, dockUpkeep: 12, upkeep: 0.5, time: 2, wait: 2, room: 3_000 },
  /** A ferry's `wait` is half of the time people wait, once at each dock. */
  trainTime: 1,
  stopTime: 1,
  changeTime: 4,
  /** Getting on or off, and each tile between the stop and the street. */
  boardTime: 4,
  walkToStop: 6,
  /** People walk farther to a station than to a bus stop, and faster than along a street. `walk` is for a tile. */
  station: { reach: 5, walk: 4 },
  /** Stops and docks are reached from streets this near. */
  reach: 3,
  /** Dollars of fare, a year for 1,000 riders a day, that feel like one minute more. */
  fareMinute: 25,
  /** To say what another fare would do, this many homes are asked at most. */
  asked: 300,
};
