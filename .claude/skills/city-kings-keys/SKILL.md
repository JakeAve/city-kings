---
name: city-kings-keys
description: Use when adding or changing a keyboard shortcut in City Kings, handling any key press, or showing a shortcut on a button - so every key goes through the one command table.
---

# City Kings keys

Every shortcut is a row in `COMMANDS` in `src/ui/commands.ts`. Don't compare `event.key` in a component.

## Add a command

1. Add a row: `"zoom-in": { label: "Zoom in", keys: ["+", "="] }`. The label says what it does, in the player's words.
   Every tool in `PRICES` needs a `tool-<name>` row, or the types fail.
2. Say what it does in `actions` in `Play.svelte`, the only place that listens for keys. What moves the map or holds a
   tool is a method of `MapState` (`map.svelte.ts`), and what changes the city or its speed is one of `Game`.
3. Add it to a group in `Keys.svelte`, the list the player opens with `?`. Tools get there by themselves.
4. If it has a button, use the same method for `onclick`, with `aria-label={COMMANDS[id].label}` and
   `title={tooltip(id)}`. `keyLabel` gives the key alone.

Nothing runs while you type in a field (any `input`, `textarea`, `select` or editable text), or behind an open modal dialog.

## Pick keys

- Write the character typed, not its place on the keyboard: `"+"`, `"b"`, `"Enter"`, `"Escape"`. Letters are lowercase.
- Only keys that belong together by where they are go by place, as `"KeyQ"`: Q and E turn the map. W, A, S, D and the arrows
  move it while held, and are in `WAYS` in `map.svelte.ts`, because a command runs once per press.
  Where a keyboard has a command's letter at one of those places, the letter wins (`typesCommand`).
- So never use the letters w, a, s, d, q, e or z: on some keyboard each of them is at one of those places. A test checks it.
- Free letters: X. Everything else is taken: B R L J (bulldoze, road, rail, power line), H P K (zones), T G F (park, police,
  fire), C N (plants), U O I (stadium, seaport, airport), M budget, V next layer, Y time of day. 1 to 4 are the speeds, 0 the whole map.
- `mod+z` is Cmd+Z on a Mac and Ctrl+Z elsewhere. Order is `mod+shift+z`. Shift without `mod` is ignored, so
  write `"?"`, not `"shift+/"`. Alt can't be used, because it types other characters.
- Leave the browser's keys alone: `mod` with T, N, W, Q, R, L, P, F, `+`, `-` or `0`.
- The first key in the list is the one shown to the player. Only the zoom keys repeat while held.

## Focus

- Space pauses when it comes up, unless a drag used it: Space and drag moves the map. Space and Enter press the button you
  reached with Tab. After a mouse click `Play.svelte` takes the focus off the button, so Space pauses then too.
- Picking a tool, Escape and moving the map with the keys give the focus to the map (`takeKeys`), so the next Enter is for the map.
- With the keyboard the player points at the middle of the screen (`MapState.byKeys`). Enter selects there, or begins a build and
  then finishes it. What is there is read out by the live region in `MapView.svelte`.
- Escape undoes one thing at a time: the build that has begun, the tool, the selection, then the layer.

## Test

`src/ui/commands.test.ts` checks how every key is written and that none is used twice. Then try the key in a real browser, with a
field focused, a button focused and nothing focused.
