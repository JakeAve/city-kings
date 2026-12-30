---
name: city-kings-ui
description: Use when building or changing anything the player sees in City Kings - a screen, dialog, control, toast, map tile, icon or the logo - so it matches the agreed UI kit.
---

# City Kings UI

Sleek and modern, like a sports app. Not medieval, not cartoon. Dark is the main design; light must work too.

The city itself is drawn by `v2/src/draw` and `v2/src/art`; this is about everything over it, in `v2/src/ui`.

**Reference:** the [UI kit](https://claude.ai/artifact/YRy3xtbvtzTaYYFB3vMyW3#page-kit) canvas, page "UI kit"
(game screen, dialogs, controls, each dark and light). It is private to the owner: open it with the artifact
tools, and if you can't, follow this file. Other pages on the canvas are rejected explorations.
It was made for version 1, so where it shows a flat map or a fixed header, this file wins.

## Rules

- Every value comes from `v2/src/styles/tokens.css`. Add a token there before using a new color or size.
- Lexend is bundled (`@fontsource-variable/lexend`). No font or asset may load from the network.
- Headings are bold uppercase (`base.css` does it). Numbers that change use `font-variant-numeric: tabular-nums`.
- Plain words for the player. Zones are Homes, Shops and Works, and in version 3 Homes, Retail, Office and Works (a Shop is what stands on Retail land). No SimCity or DraftKings names, art or wording.

## Parts

| Part                    | How it looks                                                                                                                                                                                           |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Panel                   | `--color-surface`, `--border-width` `--color-border`, `--radius-lg`, `--space-4` to `--space-5` padding                                                                                                |
| Button                  | `--size-button` tall, `.small` is `--size-control`, `--radius-md`, bold `--text-sm`. Variants: primary (accent fill), default (outline), ghost, danger (outline); destructive confirm is a danger fill |
| Button states           | hover brightens, focus is a 3px accent outline offset 2px, disabled is 45% opacity                                                                                                                     |
| Segmented control       | `--color-bg` track with border, selected segment in accent. Speed, theme, tabs                                                                                                                         |
| Switch                  | pill, accent when on, `<button role="switch" aria-checked>`                                                                                                                                            |
| Slider, checkbox, radio | native inputs with `accent-color: var(--color-accent)`                                                                                                                                                 |
| Field                   | 2.75rem, `--radius-sm`, `--color-bg`; label above in muted small text; error in `--color-danger` below                                                                                                 |
| Dialog                  | `<dialog>`: title and close button, body, actions bottom right with the primary last                                                                                                                   |
| Toast                   | `--color-surface-raised`, status dot (`ok`, `warn`, `danger`, `highlight`), optional action in accent                                                                                                  |
| Sound                   | button swaps speaker and muted-speaker icons; panel has Music, Effects and Mute all                                                                                                                    |
| Empty state             | dashed border, logo, one line, one primary button                                                                                                                                                      |
| Icons                   | `<Icon name>` from `icons.ts`: lines on a 24 square, stroke `currentColor` width 2; `aria-label` on icon-only buttons                                                                                  |

`base.css` has the shared ones: `.panel` (`.over` when it floats on the map), `.button` with `primary`, `ghost`, `danger`,
`small` or `icon`, `.segments`, `.menu` for a `popover`, `.actions` for a row of buttons, `.muted`, `.error`, `.unseen` for
screen readers only, and `dialog`. Everything else is styled in the component that uses it.

## Start screen

`Start.svelte`: a new city on the left (`NewCity.svelte`: land with "Another", name, difficulty), saved cities on the right. The scenarios
(`Scenarios.svelte`) are under the new city. Everything fits in 1280x720 without scrolling.

## Game screen

`Play.svelte` puts everything together. The map fills the window, and panels float over it with `--space-2` around them. Only
panels take the pointer. It must work at 1280x720, with a 40 letter name and seven figures of money.
Under 64rem wide the bar wraps, the tools show only their pictures, and news moves to the bottom. That must work at 390x844.

| Where          | What                                                                                                                                                                        |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Top            | `TopBar.svelte`: name and save state, date, funds (opens the budget), people, class, score, demand bars, speed, disasters, menu                                             |
| Left           | `Tools.svelte`: every tool with its price and key, in groups. A price the city can't pay is in `--color-danger`. Beside it `Guide.svelte` or, in a scenario, `Goals.svelte` |
| Top right      | `Toasts.svelte`: the newest three pieces of news. They leave by themselves, danger last, and it is never pushed out by less                                                 |
| Bottom right   | From the bottom: small map, map controls (layers, time of day, turn, zoom), the layer's legend, the selected place                                                          |
| By the pointer | What the tool would cost, and what stops it                                                                                                                                 |

A demand bar fills to the right for "more wanted" and to the left for "too many". Colors are never the only cue: `wanted` in
`text.ts` says it in words for screen readers. Words and number formats that more than one component uses are in `text.ts`.

The city waits while any dialog is open. When the budget isn't automatic, it opens by itself at the end of every December.

## How the parts talk

- `Game` (`game.svelte.ts`) is the only thing that changes the city. Svelte can't see inside a city, so read `game.live.<something>`
  in a template or `$derived` to follow it, and never store `game.live` itself. `game.city` follows nothing, for drawing.
- `MapState` (`map.svelte.ts`) is where the player looks from and what they hold and point at. Only the renderer knows how the
  map lands on the screen, so `view.ts` asks its `placeAt` for every move.
- Sound is `sound` in `sound.svelte.ts`: `sound.effect("build")` when something happens. News makes its own sound.
- Say news with `tell(city, ...)` in the simulation. It becomes a toast by itself.
- Saving is in `v2/src/save`. A new field of `City` is saved without any work there, unless a new city has it empty (`null` or `[]`):
  then the types ask for its shape in `SHAPES`.

## Logo

Three towers in `--color-accent`, beside "CITY KINGS".

```svg
<svg viewBox="0 0 48 48"><path fill="currentColor" d="M4 42V14l12 11v17zM19 42V6h10v36zM32 42V25l12-11v28z"/></svg>
```
