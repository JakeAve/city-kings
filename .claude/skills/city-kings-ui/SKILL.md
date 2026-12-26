---
name: city-kings-ui
description: Use when building or changing anything the player sees in City Kings - a screen, dialog, control, toast, map tile, icon or the logo - so it matches the agreed UI kit.
---

# City Kings UI

Sleek and modern, like a sports app. Not medieval, not cartoon. Dark is the main design; light must work too.

**Reference:** the [UI kit](https://claude.ai/artifact/YRy3xtbvtzTaYYFB3vMyW3#page-kit) canvas, page "UI kit"
(game screen, dialogs, controls, each dark and light). It is private to the owner: open it with the artifact
tools, and if you can't, follow this file. Other pages on the canvas are rejected explorations.

## Rules

- Every value comes from `src/styles/tokens.css`. Add a token there before using a new color or size.
- Lexend is bundled (`@fontsource-variable/lexend`). No font or asset may load from the network.
- Headings are bold uppercase (`base.css` does it). Numbers that change use `font-variant-numeric: tabular-nums`.
- Plain words for the player. Zones are Homes, Shops and Works. No SimCity or DraftKings names, art or wording.

## Parts

| Part                    | How it looks                                                                                                                                                     |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Panel                   | `--color-surface`, `--border-width` `--color-border`, `--radius-lg`, `--space-4` to `--space-5` padding                                                          |
| Button                  | 2.75rem tall, `--radius-md`, bold `--text-sm`. Variants: primary (accent fill), default (outline), ghost, danger (outline); destructive confirm is a danger fill |
| Button states           | hover brightens, focus is a 3px accent outline offset 2px, disabled is 45% opacity                                                                               |
| Segmented control       | `--color-bg` track with border, selected segment in accent. Speed, theme, tabs                                                                                   |
| Switch                  | pill, accent when on, `<button role="switch" aria-checked>`                                                                                                      |
| Slider, checkbox, radio | native inputs with `accent-color: var(--color-accent)`                                                                                                           |
| Field                   | 2.75rem, `--radius-sm`, `--color-bg`; label above in muted small text; error in `--color-danger` below                                                           |
| Dialog                  | `<dialog>`: title and close button, body, actions bottom right with the primary last                                                                             |
| Toast                   | `--color-surface-raised`, status dot (`ok`, `warn`, `danger`, `highlight`), optional action in accent                                                            |
| Sound                   | header button swaps speaker and muted-speaker icons; panel has Music, Effects and Mute all                                                                       |
| Empty state             | dashed border, logo, one line, one primary button                                                                                                                |
| Icons                   | inline SVG, 24 viewBox, stroke `currentColor` width 2, round caps; `aria-label` on icon-only buttons                                                             |

`base.css` has the shared ones: `.panel`, `.button` with `primary`, `ghost` or `danger`, `.actions` for a row of
buttons, `.muted`, `.error`, and `dialog`. Everything else is styled in the component that uses it.

## Game screen

Header (logo, city name and save state, funds, people, power, date, speed, sound, settings), tool rail on the
left with each tool's price and key, and the Wanted bars under it, map filling the rest. In a window under 53rem tall the tools are
2.25rem, and scroll if they still don't fit, so the Wanted bars are always in sight. A bar fills to the right for
"More" and to the left for "Too many", and is empty for "Enough". When more is wanted but power is what is missing, it says
"Needs power" in `--color-warn` instead of "More". Over the map: lot details bottom right (what is there, its land value and why, how it is doing),
zoom and layers bottom left, toasts beside them.

Money is whole dollars, written by `dollars` and `change` in `src/money.ts`: "$1,250", "+$310", "−$72". Under the funds
is what a month like today would bring, in `--color-warn` when funds run out within a year and `--color-danger` in debt.
Clicking the funds opens the Monthly budget dialog. Power is what the city uses and what its plants make, "640 / 1,100",
in `--color-warn` when it is nearly full or when a lack of it keeps the city from growing ("Needs power to keep growing",
"more power needed", "some not joined"), and `--color-danger` when lots go without. A city that needs no power yet shows a quiet "None". A city that is short of power opens
paused. In a narrow window the logo loses its words.

`Alerts.svelte` says what the player should act on, at the top right of the map: a status dot, one sentence, Show (goes to
the place or turns on the layer) and a close button. Only the most urgent one shows, because two don't fit in the map's
margin. Crime and traffic take turns by which holds back more. What is closed stays closed until the city is opened again, but each fire is a message of its own. The first fire
that no station reaches pauses the city. In a narrow window it goes under a layer's legend.

## Map

40px tiles with a 1px grid, `--color-map-*` tokens. A zoned empty lot is a 20% tint of its zone color with its
shape in outline. A building fills it in: size 1 is a small shape inside the outline, size 2 fills it, size 3 is bigger, and size 4 is biggest with a hole in the middle. Color is never the only cue: Homes are circles, Shops squares,
Works wide bars, parks three trees. A building that covers several lots is drawn once over all of them, on a raised slab
with an outline: a coal plant is an L-shaped hall and a round chimney, a solar farm rows of panels, a police station a shield and a fire
station a flame (`MARKS` in `draw.ts`, also on their buttons). It follows the
pointer whole, is selected whole and is cleared whole. A road has a dashed lane toward each road it touches, and a main road two unbroken lines. The selected tile gets a 2px `--color-highlight` outline. The tile under
the pointer gets a 16% `--color-highlight` tint. Below 6px a tile there is only color, stronger for
bigger buildings: no grid and no shapes, and `draw.ts` paints one pixel a tile and scales it up. A lot on fire is filled
with `--color-map-fire`, with a flame where there is room, and a frame around the whole fire shows at every zoom and in
every layer.

While a tool drags, the map looks as if it were already built, inside a 2px `--color-highlight` outline. A build the
city can't pay for gets a `--color-danger` outline, and the panel says how much is missing. What a bulldoze will clear
keeps its look under a red tint and a cross, inside a `--color-danger` outline.

A layer (`Layer` in `draw.ts`) shows something about the land instead: Land value, Pollution, Power, Crime, Fire cover or Traffic. One color gets stronger with
the grade, and dots at the bottom of each tile count it, so it never rests on color. What is built steps back to faint
shapes, and a legend sits top left. A layer's buttons are toggles above the zoom buttons. In the Power layer the plants keep
their full look, and a road that carries power has an unbroken `--color-map-current` line. The Park tool draws a
dashed `--color-highlight` line around what it reaches, and the Coal plant tool one in `--color-map-pollution`. The station tools draw one around exactly what this station
would cover and around what each of its kind already does. The Crime and Fire cover layers draw those too, and the
stations keep their full look there. The Traffic layer is about the roads, so only they get a shade and dots. With a road
selected, the Homes whose trips go over it are filled with `--color-highlight`.

The map has a 100px margin. Whatever sits over a corner has to fit in it, or it hides tiles.

## Logo

Three towers in `--color-accent`, beside "CITY KINGS".

```svg
<svg viewBox="0 0 48 48"><path fill="currentColor" d="M4 42V14l12 11v17zM19 42V6h10v36zM32 42V25l12-11v28z"/></svg>
```
