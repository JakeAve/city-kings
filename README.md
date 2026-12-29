# City Kings

Lay roads, power lines and land for Homes, Shops and Works, and people move in by themselves. Then keep the city going
through crime, traffic, pollution, taxes, fires, floods and the odd monster. It runs in your browser, and there is no
account and no server.

**[Play it](https://jakeave.github.io/city-kings/)**

![A city of about 200,000 people by a river, by day](docs/day.webp)
![The same city at night, with its windows and streets lit](docs/night.webp)

## How to play

Start a new city, or pick a scenario: a town in trouble and a goal to reach. In a new city:

1. Build a power plant. Coal costs less, but it pollutes, so keep it away from where people will live.
2. Mark land for Homes, Shops and Works.
3. Join them with roads. Every lot needs a road or rail close by.
4. Run a power line from the plant. Buildings and lots that touch pass the power on.
5. Press Space to start time.

The bars at the top show what the city wants more of.

| Key                     | What it does                           |
| ----------------------- | -------------------------------------- |
| Drag, `W` `A` `S` `D`   | Move the map                           |
| Scroll, `+` `-` `0`     | Zoom in, out, and to the whole map     |
| `Q` `E`, Shift and drag | Turn the map. Dragging tilts it too    |
| `Space`, `1` to `4`     | Pause, and how fast time runs          |
| `R` `J` `H` `P` `K`     | Road, power line, Homes, Shops, Works  |
| `B`, `Esc`              | Bulldoze, put the tool down            |
| `V`, `Y`                | Next map layer, and day, dusk or night |
| `M` `7` `8` `9`         | Budget, city report, graphs, news      |
| `?`                     | Every key                              |

Cities are saved as you play, in your browser. Clearing the browser's data deletes them, so download the ones you want to
keep. Chrome and Edge on a computer can save to a folder of yours instead.

## Work on it

```bash
npm install
npm run dev
```

Each version is an app of its own, in `v1/`, `v2/` and `v3/`, and they share no code. `-w v1` or `-w v3` after a script
runs it for that one. Without `-w`, `check`, `test` and `build` cover all three, and `dev`, `preview` and the rest of
this part are about version 2.

| Script            | What it does                            |
| ----------------- | --------------------------------------- |
| `npm run dev`     | Runs the game and the development pages |
| `npm run check`   | Checks formatting, lint and types       |
| `npm run fix`     | Fixes formatting and what lint can fix  |
| `npm test`        | Runs the tests                          |
| `npm run build`   | Builds each app into its own `dist/`    |
| `npm run preview` | Serves what was built                   |

In `v2/`, `npx vpx scripts/measure-city.ts` has simple robot players grow cities, to check the balance.
`npx vpx scripts/measure-scenarios.ts` does the same for the scenarios.

### Where things are

| Folder           | What is in it                                                                        |
| ---------------- | ------------------------------------------------------------------------------------ |
| `v2/src/sim`     | The city and its rules. No page and no drawing, so it also runs in tests and scripts |
| `v2/src/balance` | Every number that decides how the game plays                                         |
| `v2/src/art`     | What each building looks like, as data, and how to paint it                          |
| `v2/src/draw`    | The map on a 2D canvas, from any angle                                               |
| `v2/src/ui`      | Everything over the map, in Svelte                                                   |
| `v2/src/save`    | City files, and where they are kept                                                  |
| `v2/src/sound`   | Music and effects, all made in code                                                  |

### Development pages

`npm run dev` serves these. The built site leaves them out.

- `/art.html` shows every design at once.
- `/sound.html` plays every sound.
- `/dev/map.html` shows the map alone, full of buildings. Add `?time=night`, or `?robot=600` for a city that a robot player
  has built over 600 months.

### Releases

Merging to `main` publishes the site. A deploy replaces the whole site, so each one builds all three versions, to
[`/v1/`](https://jakeave.github.io/city-kings/v1/), [`/v2/`](https://jakeave.github.io/city-kings/v2/) and
[`/v3/`](https://jakeave.github.io/city-kings/v3/). At the front address, `.github/root.html`, you choose one.

A pull request and the pre-push hook run only the apps that changed. A change outside `v1/`, `v2/` and `v3/` runs all of
them.

Version 3 is a beta, and unstable. Its page is the game's screens, in `v3/src/ui`. The plain page for developers, with every
number of a city, is at [`/v3/dev.html`](https://jakeave.github.io/city-kings/v3/dev.html).

## Credits

The rules are inspired by the classic city builders of 1989, and by reading how the open source
[Micropolis](https://github.com/SimHacker/micropolis) behaves. No code, art or text was taken from any of them.

The typeface is [Lexend](https://www.lexend.com), under the SIL Open Font License.
