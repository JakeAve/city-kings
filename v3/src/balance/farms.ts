/** What a farm harvests, in percent of its best. A sum: 100, less what is around it, as the mean of its fields. */
export const farms = {
  /** For each point of land value that pollution takes there. */
  pollution: 8,
  /** For each 1,000 cars a day on the busiest road within `reach` tiles. */
  traffic: { reach: 3, each: 8 },
  /** For each point of land value above `cheap`. */
  dear: { cheap: 85, each: 2 },
  /** Land is worked from this harvest on, and given up below the other. */
  starts: 40,
  stops: 25,
};
