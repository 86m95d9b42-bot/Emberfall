# Emberfall

Raycaster dungeon crawling and isometric hex tactics battles, in plain HTML, CSS and JavaScript.
There is no build step. It's an installable Progressive Web App (PWA) that works offline.

## Project layout

```
index.html              page shell; loads the CSS and scripts in order
manifest.webmanifest    PWA metadata: name, icons, colours, landscape orientation
sw.js                   service worker: offline cache (network first, cache fallback)
version.json            the published version; the game offers an update when it is newer than its own
css/style.css           page and canvas layout
icons/                  app icons (icon.svg is the source design)
js/01-config.js … js/23-autoplay.js   the game, one file per section
js/pwa.js               registers the service worker
```

The `js/` files are classic scripts that share one global scope, and **their load order matters**.
`js/01-config.js` has a table of what each file holds. When you add, rename or remove a file:

1. add or update its `<script>` tag in `index.html`, and
2. add or update its path in `APP_FILES` in `sw.js`, and raise `CACHE_VERSION` (for example `emberfall-v2`).

## Running it locally

Service workers only run over `https://` or `localhost`. Opening `index.html` straight from disk
still plays the game, but you won't get offline support or installing. To test those, serve the folder:

- **VS Code:** install the recommended *Live Server* extension, then click **Go Live**.
- **Python:** `python -m http.server 8000`, then open <http://localhost:8000>.

## Publishing on GitHub Pages

```bash
git init
git add .
git commit -m "Emberfall PWA"
git branch -M main
git remote add origin https://github.com/<you>/emberfall.git
git push -u origin main
```

Then in the repository go to **Settings → Pages → Build and deployment**, choose
**Deploy from a branch**, then **main** / **(root)**. The game is published at
`https://<you>.github.io/emberfall/`. All paths are relative, so the repository can have any name.

## Installing on devices

Open the GitHub Pages URL, then:

- **Windows, macOS, Linux (Chrome or Edge):** click the install icon in the address bar.
- **Android (Chrome):** menu ⋮, then **Install app** (or **Add to Home screen**).
- **iPhone and iPad (Safari):** Share, then **Add to Home Screen**.

### Updates

After you push changes, each installed copy picks them up the next time it opens online.
Offline, it runs the last version it downloaded.

To have players offered the update with a dialog when they start the game, raise the version
in **both** `APP_VERSION` (in `js/01-config.js`) and `version.json` to the same new value, for
example `1.0.1`. You can put a short line about what changed in `notes` in `version.json`; the
dialog shows it. A copy older than the published version shows *Update available* with
**Update now** (saves, clears the offline cache and reloads) or **Later**. Enter and Escape pick them too.

## Saves

- Settings and game progress are stored in `localStorage` (`emberfall-settings` and `emberfall-save`).
- The save also records where the party is: in town, or on a dungeon floor with its cell and facing. **Continue**
  puts it back there. It saves after every few steps in the dungeon and whenever the game is hidden or closed.
  If the game closed mid-battle, the party is back on the cell it fought from with the monsters still there.
- **Each device and browser keeps its own save.** Installing on several devices doesn't sync
  progress between them.
- When the game runs as a Claude artifact, it saves to the artifact's storage instead.

## Kept floors

**Settings → Dungeon floors** chooses between **Kept** (the default) and **New each visit**.

- **Kept:** all ten floors are made when a new game starts, and again when the party Ascends.
- Each floor stays as the party left it: beaten monsters stay beaten, opened chests, doors and secret
  walls stay open, and the map stays drawn.
- This holds after climbing the ladder, reading a Scroll of Recall, or being carried home after a wipe.
- Every floor has a ladder where the party arrives: on depth 1 it leads home, deeper it climbs to the
  floor above (arriving at that floor's stairs down), so the party can always walk out.
- A Scroll of Recall goes straight home from any depth and marks the spot where it was read: the gate then offers **Descend to depth 1** or **Return to depth N**, which puts the
  party back on that spot (the mark is used up).
- The floors are saved with the party, so a save grows from about 1 KB to about 80 KB.
- **New each visit** makes a fresh floor on every trip down, as before. Switching to it discards the
  kept floors.
- The setting also applies to the computer's games.

## Watching the computer play

**Watch the Computer Play** on the main menu starts a fresh random party of four. The computer plays
the whole game by itself, with every animation: it shops and trains in town, walks the dungeon step by
step, fights each battle move by move, and Ascends after beating the Ember King. A banner at the top
shows what it is doing, its trips and wipes, and a ⚠ count of anything odd it noticed. Each problem
is also written to the browser console (F12) under `[Computer play]`.

- **Speed** (or `+` and `-`) cycles 1×, 2×, 4×, 8× and 16×. Everything speeds up: battle animations,
  walking, turning, doors, the encounter flash, particles and floating numbers. **Stop** (or Escape)
  returns to the menu.
- **Time at normal speed** on the banner is how long the game so far would have taken at 1×, and
  "won at" is when the Ember King fell. While an animation or pause is playing, each real second
  counts as Speed seconds; the moments in between count as they are, and a hidden tab counts nothing.
  It is the same whichever speed you watch at. The computer clicks quickly and never stops to read,
  so a person will take somewhat longer.
- At high speeds the screen's frame rate sets a limit: 16× runs about 8× faster than 1× in practice,
  8× about 5×, 4× about 3½×. The time shown stays right regardless.
- Your own saved game is never touched: the computer's games are not saved.
- In the dungeon the computer knows only what you would: the cells the party has seen (what the map
  shows) and what stands in them. It explores the dark edges of the map, and when it finds no way on
  it pushes on walls to look for hidden passages.
- In battle it drinks or passes a healing potion when a hero is low, most of all when the next enemy
  turn would likely kill them.

The computer uses the same player AI as the balance simulator below (`js/23-autoplay.js`).

## Balance simulator and tests

`tools/sim/` plays the real game rules in Node (no browser), with a bot for the heroes. It loads the
same `js/` files the page does, in headless mode, so whatever it measures is the game as shipped.
It needs only Node, no packages.

```bash
node tools/sim/sim.js check            # bug hunt: hundreds of battles, campaigns and the ending, checking invariants
node tools/sim/rules-test.js           # exact tests of individual rules (monster abilities, the final floor, Ascension)
node tools/sim/render-smoke.js         # draws every screen against a fake canvas to catch drawing errors
node tools/sim/watch-test.js --minutes 30   # runs Watch the Computer Play, animations and all, on a fake clock
node tools/sim/sim.js campaign --runs 10 --random --ascend 1   # whole games: trips, wipes, levels per depth
node tools/sim/sim.js depths           # win rates of ordinary and boss fights at each depth
node tools/sim/sim.js classes          # how each class does in random parties
node tools/sim/sim.js enemies          # how dangerous each monster is
```

Run `check`, `rules-test.js` and `render-smoke.js` before publishing; each exits non-zero on a problem.

To try a tuning change without editing the game, pass `--set`, for example
`--set "SCALING.enemyHp = 0.5; ASCENSION.dmg = 2"`. The main knobs are `SCALING` and `ASCENSION`
in `js/01-config.js`, `DUNGEON` in `js/13-dungeon.js`, and each monster's numbers in `js/04-units.js`.
`--policy naive` plays like a careless player (charges in, never drinks potions), which is useful
for judging the Story difficulty.

Current tuning, measured with the bot on Normal: reaching the Ember King takes about 8 trips, arriving
around level 7, with 3 or so wipes along the way; the King himself takes about two attempts. Ascension 1 takes about as many trips with more wipes and about three attempts at the King; Ascension 2 is a long endgame that a little over half of parties finish.
