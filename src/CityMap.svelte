<script lang="ts">
  import { areaOf, build, canUndo, NAMES, tally, undo, type Before, type Tool } from "./build";
  import Alerts from "./Alerts.svelte";
  import {
    bigIn,
    isBig,
    isPlant,
    isRoad,
    isStation,
    isZone,
    type Area,
    type Building,
    type Tile,
  } from "./city";
  import { COMMANDS, keyLabel, runKey, tooltip, type Actions } from "./commands";
  import {
    CRIME_GRADES,
    HOLDS,
    LAND_GRADES,
    LAND_VALUE,
    MAIN_ROAD,
    PARK_REACH,
    PARK_UPKEEP,
    PLANTS,
    POLICE_CUT,
    POLLUTION_GRADES,
    POLLUTION_REACH,
    ROAD_CARRIES,
    ROAD_GRADES,
    ROAD_REACH,
    ROAD_UPKEEP,
    STATION_REACH,
    STATION_UPKEEP,
  } from "./balance";
  import { drawMap, LAYER_TINTS, mapColors, MARKS, type Colors, type Layer } from "./draw";
  import type { Game } from "./game.svelte";
  import { gradeOf, landOf } from "./land";
  import { change, dollars, priceOf } from "./money";
  import { roadsNear } from "./power";
  import { outlook } from "./simulate";
  import Tools from "./Tools.svelte";
  import {
    CLOSEST,
    farthest,
    nearestTile,
    openView,
    center,
    reveal,
    settle,
    tileAt,
    zoomAt,
    type Point,
    type Size,
    type View,
  } from "./view";

  let { game }: { game: Game } = $props();
  const city = $derived(game.city);

  /** The canvas in CSS pixels, and in the screen's own. Null until it has been measured. */
  let screen = $state.raw<(Size & { pixels: Size; density: number }) | null>(null);
  let view = $state.raw<View | null>(null);
  let pointer = $state.raw<Point | null>(null);
  let dragging = $state(false);
  let selected = $state.raw<Tile | null>(null);
  const hover = $derived(view && pointer && !dragging ? tileAt(view, pointer, city) : null);

  let tool = $state.raw<Tool | null>(null);
  /** Where a build began, with the mouse or with the keyboard. It isn't built until the player finishes it. */
  let start = $state.raw<(Tile & { by: "mouse" | "keys" }) | null>(null);
  const end = $derived.by(() => {
    if (!start || !view) return null;
    if (start.by === "keys") return selected;
    return pointer && nearestTile(view, pointer, city);
  });
  /** The tiles the tool would change now, or the one under the pointer before a build has begun. */
  const area = $derived.by(() => {
    if (!tool) return null;
    if (start) return end && areaOf(city, tool, start, end);
    return hover && areaOf(city, tool, hover, hover);
  });
  /** What that would do. A big building says so as soon as it follows the pointer. */
  const result = $derived.by(() => {
    void game.edits;
    return tool && area && (start || isBig(tool)) ? tally(city, tool, area) : null;
  });
  /** How many more dollars the player needs for what the tool would build, or 0. */
  const short = $derived(result?.cost ? Math.max(0, result.cost - game.money.funds) : 0);
  const traffic = $derived.by(() => {
    void game.edits;
    return game.traffic;
  });
  /** Says how good a lot's land is. Only made while something shows it. */
  const land = $derived(landOf(city, traffic));
  const LAYERS = {
    value: { name: "Land value", grades: LAND_GRADES, dots: 1 },
    pollution: { name: "Pollution", grades: POLLUTION_GRADES, dots: 0 },
    // In the order of what a lot gets, in power.ts.
    power: {
      name: "Power",
      grades: [{ name: "Not joined" }, { name: "Going without" }, { name: "Powered" }],
      dots: 0,
    },
    crime: { name: "Crime", grades: CRIME_GRADES, dots: 0 },
    fire: { name: "Fire cover", grades: [{ name: "Not covered" }, { name: "Covered" }], dots: 0 },
    traffic: { name: "Traffic", grades: ROAD_GRADES, dots: 0 },
  } as const;
  let shown = $state.raw<Layer["color"] | null>(null);
  const roadGrades = $derived(Array.from(traffic.full, (full) => gradeOf(full, ROAD_GRADES)));
  /** The Homes whose trips go over the selected road. */
  const users = $derived.by(() => {
    if (!selected) return;
    const at = selected.row * city.width + selected.col;
    const { usersOf } = traffic;
    return isRoad(city.tiles[at]!) ? usersOf(at) : undefined;
  });
  const layer = $derived.by((): Layer | null => {
    if (!shown) return null;
    const color = shown;
    if (color === "power")
      return { color, dots: 0, grades: game.power.lots, carries: game.power.carries };
    if (color === "fire")
      return { color, dots: 0, grades: city.tiles.map((_, at) => (land(at).covered ? 1 : 0)) };
    if (color === "traffic") return { color, dots: 0, roads: true, grades: roadGrades, lit: users };
    const { grades, dots } = LAYERS[color];
    return { color, dots, grades: city.tiles.map((_, at) => gradeOf(land(at)[color], grades)) };
  });
  const show = (next: Layer["color"]) => () => (shown = shown === next ? null : next);
  /** Whether a road is near enough to carry the power of a plant here. */
  const joined = (area: Area) => {
    void game.edits;
    return !roadsNear(city, area).next().done;
  };
  /** What each kind of station does for the lots it reaches. */
  const DOES = { police: "Cuts crime", fire: "Covers buildings" };
  /** What is on the selected lot, how good its land is and why, and how it is doing if something can grow there. */
  const lot = $derived.by(() => {
    void game.edits;
    if (!selected) return null;
    const at = selected.row * city.width + selected.col;
    const on = city.tiles[at]!;
    if (isPlant(on)) {
      const { makes, upkeep, pollution } = PLANTS[on];
      const { col, row } = selected;
      const [plant] = bigIn(city, { left: col, top: row, right: col, bottom: row });
      const dirt = pollution ? `Pollutes up to ${POLLUTION_REACH} lots away.` : "Doesn't pollute.";
      return {
        what: NAMES[on],
        worth: `Makes ${makes} power and costs ${dollars(upkeep)} a month.`,
        outlook: joined(plant!) ? dirt : `No road within ${ROAD_REACH} lots to carry its power.`,
      };
    }
    if (isStation(on)) {
      const [station] = bigIn(city, {
        left: selected.col,
        top: selected.row,
        right: selected.col,
        bottom: selected.row,
      });
      return {
        what: NAMES[on],
        worth: `${DOES[on]} up to ${STATION_REACH} lots away. Costs ${dollars(STATION_UPKEEP[on])} a month.`,
        outlook: joined(station!)
          ? on === "police"
            ? `Takes up to ${POLICE_CUT} off what crime costs the land.`
            : "Puts fires out before they spread."
          : `No road within ${ROAD_REACH} lots, so it does nothing.`,
      };
    }
    if (isRoad(on)) {
      const wide = on === "main" ? MAIN_ROAD : 1;
      const most = (ROAD_CARRIES * wide).toLocaleString();
      const [toShops, toWorks] = [
        Math.round(traffic.toShops[at]!),
        Math.round(traffic.toWorks[at]!),
      ];
      const full = traffic.full[at]!;
      const grade = gradeOf(full, ROAD_GRADES);
      const used =
        full < 1 ? `${Math.floor(full * 100)}% of the ${most} it carries` : `it carries ${most}`;
      return {
        what: `${NAMES[on]}: ${count(toShops + toWorks, "trip")} a day`,
        worth: `${ROAD_GRADES[grade]!.name}: ${used}. ${toShops.toLocaleString()} to Shops, ${toWorks.toLocaleString()} to Works.`,
        outlook:
          full >= ROAD_GRADES[2].from
            ? `Add another road${on === "road" ? ", widen this one" : ""} or put jobs nearer to Homes.`
            : `Costs ${dollars(ROAD_UPKEEP * wide)} a month.`,
      };
    }
    const { value, parks, pollution, crime, traffic: late } = land(at);
    const why = [
      `${LAND_VALUE.plain}`,
      ...(parks ? [`parks +${parks}`] : []),
      ...(pollution ? [`pollution −${pollution}`] : []),
      ...(crime ? [`crime −${crime}`] : []),
      ...(late ? [`traffic −${late}`] : []),
    ].join(", ");
    const worth = `Land value ${value}: ${why}.${on === "works" ? " Works don't mind." : ""}`;
    if (!isZone(on)) {
      const upkeep = on === "park" ? `Costs ${dollars(PARK_UPKEEP)} a month.` : "";
      return { what: NAMES[on], worth, outlook: upkeep };
    }
    const holds = HOLDS[on][city.sizes[at]!]!;
    const what = holds ? `${holds} ${on === "homes" ? "people" : "jobs"}` : "empty";
    return {
      what: `${NAMES[on]}: ${what}`,
      worth,
      outlook: outlook(city, at, on, game.demand[on], land(at), game.power),
    };
  });

  function live(canvas: HTMLCanvasElement) {
    // The arrows, WASD and the zoom keys belong to the map, and should work before the first click.
    canvas.focus();
    let colors = $state.raw<Colors>(mapColors(canvas));
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry!.contentRect;
      if (!width || !height) return;
      const device = entry!.devicePixelContentBoxSize[0]!;
      const pixels = { width: device.inlineSize, height: device.blockSize };
      screen = { width, height, pixels, density: pixels.width / width };
      view = view ? settle(view, city, screen) : openView(city, screen);
    });
    // Counted in the screen's own pixels, so moving to a sharper screen is noticed too.
    observer.observe(canvas, { box: "device-pixel-content-box" });
    const theme = matchMedia("(prefers-color-scheme: dark)");
    const recolor = () => (colors = mapColors(canvas));
    theme.addEventListener("change", recolor);
    $effect(() => {
      void game.edits;
      const preview = tool &&
        area && {
          tool,
          area,
          begun: !!start,
          refused: short > 0,
          blocked: !!result?.blocked,
        };
      const under = start || (tool && isBig(tool)) ? null : hover;
      if (screen && view)
        drawMap(canvas, { city, layer, view, ...screen, colors, hover: under, selected, preview });
    });
    return () => {
      observer.disconnect();
      theme.removeEventListener("change", recolor);
      held.clear();
    };
  }

  function pan(x: number, y: number) {
    if (view && screen) view = settle({ ...view, x: view.x + x, y: view.y + y }, city, screen);
  }

  function zoom(by: number, at?: Point) {
    if (!view || !screen) return;
    view = zoomAt(view, by, at ?? { x: screen.width / 2, y: screen.height / 2 }, city, screen);
  }

  const STEP = 1.25;

  // A trackpad pinch arrives as a wheel with Ctrl held.
  function wheel(event: WheelEvent) {
    event.preventDefault();
    if (!event.ctrlKey && !event.metaKey) return pan(-event.deltaX, -event.deltaY);
    // A mouse wheel moves in far bigger jumps than a pinch, so one notch is capped.
    const by = Math.max(-25, Math.min(25, event.deltaY));
    zoom(Math.exp(-by / 100), { x: event.offsetX, y: event.offsetY });
  }

  let map = $state<HTMLCanvasElement>();

  function pick(next: Tool | null) {
    tool = next;
    start = null;
    // Enter, the arrows and WASD belong to the map, and Enter on the rail would put the tool down again.
    if (next) map?.focus();
  }

  /** What was there before each build, latest last. Gone when the city is closed. */
  const history: Before[] = [];

  function finish() {
    const before = tool && area && build(city, tool, area);
    start = null;
    if (!before) return;
    history.push(before);
    game.changed();
  }

  function takeBack() {
    const before = history.at(-1);
    if (!before || !canUndo(city, before)) return;
    history.pop();
    undo(city, before);
    game.changed();
  }

  /** The keyboard's way to drag: once to begin at the selected lot, and again to build. */
  function use() {
    if (!selected) step(0, 0);
    if (start) finish();
    else if (selected) start = { ...selected, by: "keys" };
  }

  function cancel() {
    if (start) start = null;
    else if (tool) tool = null;
    else selected = null;
  }

  /** Where a press began, or where a drag last was. */
  let press: Point | null = null;
  const SLIP = 4;
  /** As `event.buttons` counts them. */
  const [LEFT, MIDDLE] = [1, 4];

  function down(event: PointerEvent & { currentTarget: HTMLCanvasElement }) {
    if (event.button > 1) return;
    pointer = { x: event.offsetX, y: event.offsetY };
    if (tool && event.button === 0) {
      const at = view && tileAt(view, pointer, city);
      start = at && { ...at, by: "mouse" };
      selected = null;
    } else press = pointer;
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event: PointerEvent) {
    const last = pointer;
    pointer = { x: event.offsetX, y: event.offsetY };
    if (start?.by === "mouse") {
      // With two buttons down, letting go of one arrives here instead of as a button coming up.
      if (event.button === 0 && !(event.buttons & LEFT)) finish();
      else if (last && event.buttons & MIDDLE) pan(pointer.x - last.x, pointer.y - last.y);
    }
    // A context menu can swallow the button coming up.
    if (!event.buttons) release();
    if (!press) return;
    const [x, y] = [pointer.x - press.x, pointer.y - press.y];
    if (!dragging && Math.hypot(x, y) <= SLIP) return;
    dragging = true;
    press = pointer;
    pan(x, y);
  }

  function up(event: PointerEvent) {
    if (start?.by === "mouse" && event.button === 0) {
      pointer = { x: event.offsetX, y: event.offsetY };
      return finish();
    }
    if (!press || dragging || event.button !== 0 || !view) return;
    selected = tileAt(view, { x: event.offsetX, y: event.offsetY }, city);
  }

  function release() {
    press = null;
    dragging = false;
    // Already finished if the button came up on its own. Anything else must never build.
    if (start?.by === "mouse") start = null;
  }

  function step(cols: number, rows: number) {
    if (!view || !screen) return;
    selected = selected
      ? {
          col: Math.max(0, Math.min(city.width - 1, selected.col + cols)),
          row: Math.max(0, Math.min(city.height - 1, selected.row + rows)),
        }
      : tileAt(view, { x: screen.width / 2, y: screen.height / 2 }, city);
    if (selected) view = reveal(view, selected, city, screen);
  }

  /** Selects a lot and brings it to the middle of the map. */
  function goTo(at: number) {
    if (!view || !screen) return;
    pick(null);
    selected = { col: at % city.width, row: Math.floor(at / city.width) };
    view = center(view, selected, city, screen);
  }

  /** Which of WASD are down, by where they are on the keyboard. */
  const held = new Set<string>();
  const GLIDE = { KeyA: [1, 0], KeyD: [-1, 0], KeyW: [0, 1], KeyS: [0, -1] } as Record<
    string,
    [number, number]
  >;
  /** In pixels a millisecond. */
  const SPEED = 0.9;

  let gliding = false;

  function glide(last: number) {
    gliding = true;
    requestAnimationFrame((now) => {
      if (!held.size) return (gliding = false);
      // Coming back to a paused tab shouldn't leap.
      const far = Math.min(50, now - last) * SPEED;
      let [x, y] = [0, 0];
      for (const key of held) {
        x += GLIDE[key]![0] * far;
        y += GLIDE[key]![1] * far;
      }
      pan(x, y);
      glide(now);
    });
  }

  const zooms = {
    "zoom-in": () => zoom(STEP),
    "zoom-out": () => zoom(1 / STEP),
    "zoom-whole": () => zoom(0),
  } satisfies Actions;

  const actions: Actions = {
    ...zooms,
    "select-left": () => step(-1, 0),
    "select-right": () => step(1, 0),
    "select-up": () => step(0, -1),
    "select-down": () => step(0, 1),
  };

  const everywhere: Actions = {
    "tool-road": () => pick("road"),
    "tool-main": () => pick("main"),
    "tool-homes": () => pick("homes"),
    "tool-shops": () => pick("shops"),
    "tool-works": () => pick("works"),
    "tool-park": () => pick("park"),
    "tool-coal": () => pick("coal"),
    "tool-solar": () => pick("solar"),
    "tool-police": () => pick("police"),
    "tool-fire": () => pick("fire"),
    "tool-bulldoze": () => pick("bulldoze"),
    "layer-value": show("value"),
    "layer-pollution": show("pollution"),
    "layer-power": show("power"),
    "layer-crime": show("crime"),
    "layer-fire": show("fire"),
    "layer-traffic": show("traffic"),
    undo: takeBack,
  };

  function keydown(event: KeyboardEvent) {
    // A Mac never says a key came up while Cmd is down.
    if (event.metaKey || event.ctrlKey || event.altKey) held.clear();
    else if (GLIDE[event.code]) {
      held.add(event.code);
      if (!gliding) glide(performance.now());
      event.preventDefault();
    }
    // The mouse builds when its button comes up, so Enter has nothing to do during its drag.
    runKey(event, tool && start?.by !== "mouse" ? { ...actions, build: use } : actions);
  }

  /**
   * Gives the keys back to the map after a mouse click, or Space would press that button instead of pausing. Runs before
   * the button's own click, because a dialog that it opens gives the focus back to whatever had it.
   */
  function clicked(event: MouseEvent) {
    // A button pressed with the keyboard also clicks, but counts no clicks, and it keeps its focus.
    if (event.detail && (event.target as Element).closest("button")) map?.focus();
  }

  const key = (id: "build" | "cancel" | "undo") => keyLabel(COMMANDS[id].keys[0]);
  const count = (many: number, thing: string) =>
    `${many.toLocaleString()} ${thing}${many === 1 ? "" : "s"}`;
  /** "1 coal plant, 2 solar farms", one part for each kind. */
  const named = (big: Building[]) =>
    [...new Set(big.map(({ kind }) => kind))].map((kind) =>
      count(big.filter((each) => each.kind === kind).length, NAMES[kind].toLowerCase()),
    );
  /** What stops a big building from being built here. */
  const inTheWay = $derived.by(() => {
    if (!result?.blocked) return "";
    const what = result.roads ? "road" : result.big[0] && NAMES[result.big[0].kind].toLowerCase();
    return what ? `A ${what} is in the way.` : "This map is too small for it.";
  });
  const headline = $derived.by(() => {
    if (!tool || !result) return tool && NAMES[tool];
    if (isBig(tool)) {
      const price = priceOf(game.money, tool);
      return `${NAMES[tool]}, ${price ? dollars(price) : "first one free"}`;
    }
    if (tool === "bulldoze")
      return result.changed ? `Clear ${count(result.changed, "lot")}, free` : "Nothing to clear";
    if (!result.changed) return "Nothing to build";
    return `${NAMES[tool]}: ${count(result.changed, "lot")}, ${dollars(result.cost)}`;
  });

  const lotName = ({ col, row }: Tile) => `Lot ${col + 1} · ${row + 1}`;
  /** Beside the headline, whichever matters most now. */
  const aside = $derived.by(() => {
    void game.edits;
    void game.day;
    if (result) {
      const { cleared, clearedParks, roads, parks, buildings, big, blocked } = result;
      if (blocked) return "";
      const going = [
        ...(tool === "bulldoze" ? named(big) : []),
        ...(cleared ? [count(cleared, "building")] : []),
        ...(clearedParks ? [count(clearedParks, "park")] : []),
      ];
      if (going.length) return `Clears ${going.join(", ")}`;
      const staying = [
        ...(roads ? [count(roads, "road")] : []),
        ...(parks ? [count(parks, "park")] : []),
        ...(buildings ? [count(buildings, "building")] : []),
        ...named(big),
      ];
      if (!staying.length) return "";
      const all = roads + parks + buildings + big.length;
      return `${staying.join(", ")} ${all === 1 ? "stays" : "stay"}`;
    }
    if (selected) return `${lot!.what}, ${lotName(selected).toLowerCase()}`;
    const last = history.at(-1);
    if (!last || !canUndo(city, last)) return "";
    return `${key("undo")} undoes${last.cost ? `, ${change(last.cost)}` : ""}`;
  });
</script>

<svelte:window
  onclickcapture={clicked}
  onkeydown={(event) => runKey(event, tool || selected ? { ...everywhere, cancel } : everywhere)}
/>

{#snippet howToPlace()}
  <span>
    {#if start}
      {start.by === "mouse" ? "Let go" : `Press ${key("build")}`} to build.
      {key("cancel")}
      cancels.
    {:else}
      {tool && isBig(tool) ? "Click" : "Drag"} on the map or press {key("build")}.
      {key("cancel")} puts it down.
    {/if}
  </span>
{/snippet}

<div class="play">
  <Tools {game} {tool} onpick={pick} />
  <main class="panel">
    <!-- Without this role a screen reader keeps the arrow keys for itself. -->
    <!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role -->
    <canvas
      class={{ dragging, building: tool }}
      tabindex="0"
      role="application"
      aria-label="City map. Arrow keys select a lot. With a tool, {key(
        'build',
      )} starts and finishes a build."
      bind:this={map}
      {@attach live}
      onwheel={wheel}
      onpointerdown={down}
      onpointermove={move}
      onpointerup={up}
      onlostpointercapture={release}
      onpointerleave={() => (pointer = null)}
      onkeydown={keydown}
      onkeyup={(event) => held.delete(event.code)}
      onblur={() => held.clear()}
    ></canvas>

    <!-- At the limit these are aria-disabled, because a disabled button loses focus and its keys with it. -->
    <div class="zoom">
      <button
        type="button"
        aria-label={COMMANDS["layer-value"].label}
        title={tooltip("layer-value")}
        aria-pressed={shown === "value"}
        onclick={show("value")}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20v-6M12 20V9M19 20V4" /></svg>
      </button>
      <button
        type="button"
        aria-label={COMMANDS["layer-pollution"].label}
        title={tooltip("layer-pollution")}
        aria-pressed={shown === "pollution"}
        onclick={show("pollution")}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 20v-9l6 4v-4l6 4V5h4v15z" />
        </svg>
      </button>
      <button
        type="button"
        aria-label={COMMANDS["layer-power"].label}
        title={tooltip("layer-power")}
        aria-pressed={shown === "power"}
        onclick={show("power")}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 3 6 13h5l-1 8 8-11h-6z" /></svg>
      </button>
      <button
        type="button"
        aria-label={COMMANDS["layer-crime"].label}
        title={tooltip("layer-crime")}
        aria-pressed={shown === "crime"}
        onclick={show("crime")}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={MARKS.police} /></svg>
      </button>
      <button
        type="button"
        aria-label={COMMANDS["layer-fire"].label}
        title={tooltip("layer-fire")}
        aria-pressed={shown === "fire"}
        onclick={show("fire")}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={MARKS.fire} /></svg>
      </button>
      <button
        type="button"
        aria-label={COMMANDS["layer-traffic"].label}
        title={tooltip("layer-traffic")}
        aria-pressed={shown === "traffic"}
        onclick={show("traffic")}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 16v-4l2-5h12l2 5v4zM4 12h16M7 16v3M17 16v3" />
        </svg>
      </button>
      <button
        type="button"
        aria-label={COMMANDS["zoom-in"].label}
        title={tooltip("zoom-in")}
        aria-disabled={!!view && view.scale >= CLOSEST}
        onclick={zooms["zoom-in"]}
        onkeydown={(event) => runKey(event, zooms)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
      </button>
      <button
        type="button"
        aria-label={COMMANDS["zoom-out"].label}
        title={tooltip("zoom-out")}
        aria-disabled={!!view && !!screen && view.scale <= farthest(city, screen)}
        onclick={zooms["zoom-out"]}
        onkeydown={(event) => runKey(event, zooms)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg>
      </button>
    </div>

    <div class="top">
      {#if shown}
        <div class="legend panel">
          <strong>{LAYERS[shown].name}</strong>
          {#each LAYERS[shown].grades as grade, at (grade.name)}
            <span>
              <i style:--shade="var(--color-map-{shown})" style:--tint="{LAYER_TINTS[at]! * 100}%">
                {#each { length: at + LAYERS[shown].dots }}<b></b>{/each}
              </i>
              {grade.name}
            </span>
          {/each}
        </div>
      {/if}
      <Alerts {game} onlayer={(color) => (shown = color)} onlot={goTo} />
    </div>

    <div class="lot" role="status">
      {#if tool}
        <div class="panel">
          <div class="row">
            <strong>{headline}</strong>
            <span>{aside}</span>
          </div>
          {#if inTheWay}
            <span class="short">{inTheWay}</span>
          {:else if short}
            <span class="short">You need {dollars(short)} more, so nothing will be built.</span>
          {:else if isPlant(tool)}
            <span>
              Makes {PLANTS[tool].makes} power for {dollars(PLANTS[tool].upkeep)} a month.
              {#if area && !joined(area)}No road is near enough yet.{/if}
            </span>
            {@render howToPlace()}
          {:else if isStation(tool)}
            <span>
              {DOES[tool]} up to {STATION_REACH} lots away for {dollars(STATION_UPKEEP[tool])} a
              month.
              {#if area && !joined(area)}No road is near enough yet.{/if}
            </span>
            {@render howToPlace()}
          {:else if start && tool === "park"}
            <span>
              Then {dollars((result?.changed ?? 0) * PARK_UPKEEP)} a month.
              {start.by === "mouse" ? "Let go" : `Press ${key("build")}`} to build.
            </span>
          {:else if tool === "main"}
            <span>
              Carries {(ROAD_CARRIES * MAIN_ROAD).toLocaleString()} trips a day.
              {#if start}
                Then {dollars((result?.changed ?? 0) * MAIN_ROAD * ROAD_UPKEEP)} a month.
              {:else}
                A road carries {ROAD_CARRIES.toLocaleString()}.
              {/if}
            </span>
            {@render howToPlace()}
          {:else if start}
            <span>
              {start.by === "mouse" ? "Let go" : `Press ${key("build")}`} to
              {tool === "bulldoze" ? "clear" : "build"}. {key("cancel")} cancels.
            </span>
          {:else if tool === "park"}
            <span>Lifts the land up to {PARK_REACH} lots away. {key("cancel")} puts it down.</span>
          {:else}
            <span>Drag on the map or press {key("build")}. {key("cancel")} puts it down.</span>
          {/if}
        </div>
      {:else if selected && lot}
        <div class="panel">
          <div class="row">
            <strong>{lot.what}</strong>
            <span>{lotName(selected)}</span>
          </div>
          <span>{lot.worth}</span>
          <span>{lot.outlook}</span>
        </div>
      {/if}
    </div>
  </main>
</div>

<style>
  .play {
    display: flex;
    flex: 1;
    gap: var(--space-3);
    min-height: 0;
  }

  main {
    position: relative;
    flex: 1;
    min-width: 0;
    overflow: hidden;
  }

  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    border-radius: calc(var(--radius-lg) - var(--border-width));
  }

  canvas.building {
    cursor: crosshair;
  }

  canvas.dragging {
    cursor: grabbing;
  }

  canvas:focus-visible {
    outline: 3px solid var(--color-accent);
    outline-offset: -3px;
  }

  .zoom,
  .lot,
  .top {
    position: absolute;
    bottom: var(--space-3);
  }

  /* In a narrow window the message goes under the legend, and both still fit in the map's margin. */
  .top {
    inset: var(--space-3) var(--space-3) auto;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-3);
    pointer-events: none;
  }

  .legend {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-2) var(--space-4);
    font-size: var(--text-sm);
  }

  .legend span {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  .legend i {
    display: flex;
    align-items: end;
    justify-content: center;
    gap: 0.125rem;
    box-sizing: border-box;
    width: 1.5rem;
    height: 1.5rem;
    padding-bottom: 0.1875rem;
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--shade) var(--tint), var(--color-map-land));
  }

  .legend b {
    width: 0.1875rem;
    height: 0.1875rem;
    background: var(--color-text);
  }

  .zoom {
    left: var(--space-3);
    display: grid;
    gap: var(--space-2);
  }

  button {
    display: grid;
    place-items: center;
    width: 2.75rem;
    height: 2.75rem;
    padding: 0;
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-text);
    cursor: pointer;
  }

  button:hover {
    filter: brightness(1.15);
  }

  button:focus-visible {
    outline: 3px solid var(--color-accent);
    outline-offset: 2px;
  }

  button[aria-pressed="true"] {
    border-color: var(--color-accent);
    background: var(--color-accent);
    color: var(--color-on-accent);
  }

  button[aria-disabled="true"] {
    opacity: 0.45;
    filter: none;
    cursor: default;
  }

  svg {
    width: 1.25rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
  }

  .lot {
    /* Beside the zoom buttons, however narrow the window is. */
    left: calc(2.75rem + 2 * var(--space-3));
    right: var(--space-3);
    /* Nothing here can be clicked, so a drag goes on under it. */
    pointer-events: none;
  }

  .lot .panel {
    box-sizing: border-box;
    max-width: 100%;
    width: 30rem;
    margin-left: auto;
    /* Three lines have to fit in the map's margin, or they would hide its corner. */
    padding: var(--space-2) var(--space-4);
  }

  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .lot strong,
  .lot span {
    font-variant-numeric: tabular-nums;
  }

  .lot span {
    color: var(--color-text-muted);
    font-size: var(--text-sm);
  }

  .lot .panel > span {
    display: block;
  }

  .lot .short {
    color: var(--color-danger);
  }
</style>
