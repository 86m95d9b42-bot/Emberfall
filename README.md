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
js/01-config.js … js/22-main.js   the game, one file per section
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
- **Each device and browser keeps its own save.** Installing on several devices doesn't sync
  progress between them.
- When the game runs as a Claude artifact, it saves to the artifact's storage instead.
