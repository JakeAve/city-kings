// Every icon is lines on a 24 by 24 square. Tools have the name of their tool.

import type { Tool } from "../sim/build";

export const ICONS = {
  bulldoze: "M3 17h11V9H8L6 13H3zM14 12h4l3 7M5 20h9",
  road: "M8 3 5 21M16 3l3 18M12 5v2M12 11v2M12 17v2",
  rail: "M8 3v18M16 3v18M5 6h14M5 12h14M5 18h14",
  wire: "M12 3v18M6 7h12M8 21l4-8 4 8M6 7v3M18 7v3",
  homes: "M4 11 12 4l8 7M6 10v10h12V10M10 20v-5h4v5",
  shops: "M4 9h16l-2-5H6zM5 9v11h14V9M9 20v-6h6v6",
  works: "M3 20V10l6 4v-4l6 4V4h5v16zM8 17h2M14 17h2",
  park: "M12 3 5 16h14zM12 16v5",
  police: "M12 3l8 3v6c0 4.500-3.300 7.600-8 9-4.700-1.400-8-4.500-8-9V6zM9 12l2 2 4-4",
  fire: "M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2 1-3.500 2-4.500 0 2 1 3 2 3 0-3 0-6 2-9.500z",
  coal: "M3 21V11h9v10zM12 21v-6h9v6zM6 11V3h3v8M15 6h.01M18 4h.01",
  nuclear: "M5 21c3-6 3-9 1-14h8c-2 5-2 8 1 14zM15 21v-6a3 3 0 0 1 6 0v6zM8 3h4",
  stadium: "M3 9c0-5 18-5 18 0v6c0 5-18 5-18 0zM3 9c0 5 18 5 18 0M9 12.500V18M15 12.500V18",
  seaport: "M12 7v14M12 3a2 2 0 1 1 0 4 2 2 0 0 1 0-4M8 10h8M4 13c0 5 4 8 8 8s8-3 8-8",
  airport:
    "M12 3c1.200 0 1.500 2 1.500 5l7 5v2l-7-2-.5 5 2.500 2H8.500L11 18l-.5-5-7 2v-2l7-5c0-3 .3-5 1.500-5z",
  pause: "M8 5v14M16 5v14",
  close: "M6 6l12 12M18 6 6 18",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  left: "M4 5v5h5M4.500 10A8 8 0 1 1 4 14",
  right: "M20 5v5h-5M19.500 10A8 8 0 1 0 20 14",
  whole: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  layers: "M12 4 3 9l9 5 9-5zM3 14l9 5 9-5",
  day: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500 19 19M19 5l-1.500 1.500M6.500 17.500 5 19",
  dusk: "M3 18h18M7 18a5 5 0 0 1 10 0M12 5v4M4.500 10.500 6 12M19.500 10.500 18 12M8 21h8",
  night: "M20 14A8.500 8.500 0 1 1 10 4a7 7 0 0 0 10 10z",
  menu: "M4 6h16M4 12h16M4 18h16",
  download: "M12 4v11M7 11l5 5 5-5M5 20h14",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5",
  sound: "M4 9v6h4l5 4V5L8 9zM16.500 9a4 4 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11",
  muted: "M4 9v6h4l5 4V5L8 9zM17 9.500l5 5M22 9.500l-5 5",
  storm: "M4 5h16M6 9h12M9 13h8M10 17h5M12 21h2",
} as const satisfies Record<Tool, string> & Record<string, string>;
export type IconName = keyof typeof ICONS;
