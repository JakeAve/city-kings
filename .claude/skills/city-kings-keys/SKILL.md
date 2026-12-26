---
name: city-kings-keys
description: Use when adding or changing a keyboard shortcut in City Kings, handling any key press, or showing a shortcut on a button - so every key goes through the one command table.
---

# City Kings keys

Every shortcut is a row in `COMMANDS` in `src/commands.ts`. Don't compare `event.key` in a component.

## Add a command

1. Add a row: `"zoom-in": { label: "Zoom in", keys: ["+", "="] }`. The label says what it does, in the player's words.
2. Say what it does in the `Actions` object of the component that owns the state, like `actions` in `CityMap.svelte`.
   A command that isn't available right now should be left out of the object, so the browser keeps the key.
3. If it has a button, use the same action for `onclick`, with `aria-label={COMMANDS[id].label}` and
   `title={tooltip(id)}`. `keyLabel` gives the key alone.

## Where it works

A command works where `runKey(event, actions)` is attached:

- **One part of the screen:** `onkeydown` on that element, which must have focus. The map does this, and its
  zoom buttons take the zoom keys too. Use `aria-disabled` on such a button, because `disabled` drops its focus.
- **Everywhere:** `<svelte:window onkeydown={(event) => runKey(event, actions)} />`. `CityMap.svelte` does it for
  the tools, layers, undo and Escape, `Clock.svelte` for pause and speed, and `Budget.svelte` for the budget.

The focused element goes first, and a key it used is skipped further out, so Escape can mean one thing on the map
and another elsewhere. Within one `Actions` object, a key must belong to one command only.

Nothing runs while you type in a field (any `input`, `textarea`, `select` or editable text), so Cmd+Z there still
undoes text. Nothing runs behind an open modal dialog either.

## Pick keys

- Write the character typed, not its place on the keyboard: `"+"`, `"b"`, `"Space"`, `"Escape"`, `"ArrowUp"`. Letters are lowercase.
- `mod+z` is Cmd+Z on a Mac and Ctrl+Z elsewhere. Order is `mod+shift+z`. Shift without `mod` is ignored, so
  write `"?"`, not `"shift+/"`. Alt can't be used, because it types other characters.
- W, A, S and D move the map while held. They go by place on the keyboard and are handled in `CityMap.svelte`,
  because a command runs once per press. Don't use those letters. On a French
  keyboard the same places are Z, Q, S and D, so avoid Z and Q without `mod` too.
- Space presses the button you reached with Tab, and pauses the city anywhere else. After a mouse click on a button,
  `CityMap.svelte` gives focus back to the map, so Space pauses then too.
- 1 to 3 set the game speed.
- Hardly any letters are left: U and Y, and Z and Q only with `mod`. Police station is G because P is Shops, Fire cover is X because F is
  the Fire station, Main road is N because M is the budget, and Traffic is J.
- Leave the browser's keys alone: `mod` with T, N, W, Q, R, L, P, F, `+`, `-` or `0`.
- The first key in the list is the one shown to the player. Named keys show as written, like "ArrowUp", so
  teach `keyLabel` a nicer name before putting one on a button.
- Holding a key repeats its command, except pause and speed. Players can't change keys, and nothing is stored.

## Test

`src/commands.test.ts` checks how every key in the table is written. Then try the key in a real browser, with a field
focused and with the map focused.
