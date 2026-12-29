// Lines on a 24 square.
export const PATHS = {
  menu: "M4 7h16M4 12h16M4 17h16",
  close: "M6 6l12 12M18 6 6 18",
  folder: "M3 6h6l2 2h10v11H3z",
  file: "M14 3H6v18h12V7zM14 3v4h4",
  plus: "M12 5v14M5 12h14",
  download: "M12 4v11M7 10l5 5 5-5M5 20h14",
  another: "M21 12a9 9 0 1 1-3-6.7M21 4v5h-5",
  undo: "M9 7 4 12l5 5M4 12h10a6 6 0 0 1 0 12",
  layers: "m12 3 9 5-9 5-9-5zM3 13l9 5 9-5",
  pause: "M8 5v14M16 5v14",
  look: "M5 3l6 17 2-7 7-2z",
  roads: "M8 3 5 21M16 3l3 18M12 5v2M12 11v2M12 17v2",
  zones: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  transit: "M7 3h10v13H7zM7 10h10M9 21l2-5M15 21l-2-5",
  utilities: "M13 2 4 14h7l-1 8 9-12h-7z",
  civic: "M3 10 12 4l9 6M5 10v9M10 10v9M14 10v9M19 10v9M3 21h18",
  land: "M3 18c3-3 6 3 9 0s6 3 9 0M7 13l5-9 5 9z",
};
export type IconName = keyof typeof PATHS;
