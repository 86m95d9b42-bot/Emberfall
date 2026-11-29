'use strict';
/*
 * Loads the real game scripts into a Node sandbox in headless mode (no canvas, no sound,
 * instant animations), so the simulator plays exactly the rules the browser plays.
 *
 *   const game = loadGame({ seed: 42 });
 *   game.run('createParty(["fighter","rogue","ranger","mage"])');   // evaluate inside the game
 *   game.ctx.someGlobalFunction(...)                                  // functions are reachable too
 *
 * Every game gets its own sandbox, so runs never leak state into each other.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..', '..');
const GAME_FILES = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
  .match(/<script src="js\/[^"]+"><\/script>/g)
  .map(tag => tag.match(/src="([^"]+)"/)[1])
  .filter(file => !file.endsWith('pwa.js'));               // the service worker needs a browser

/** Seeded random numbers (mulberry32), so a seed always replays the same games. */
function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Something that can stand in for any browser object: every property and call gives back another stand-in. */
function anything() {
  const target = function () {};
  const proxy = new Proxy(target, {
    get(t, key) {
      if (key === Symbol.toPrimitive) return () => 0;
      if (key === 'then') return undefined;                  // never look like a promise
      if (key === 'width' || key === 'height' || key === 'length') return 0;
      return proxy;
    },
    set() { return true; },
    apply() { return proxy; },
    construct() { return proxy; },
  });
  return proxy;
}

function memoryStorage() {
  const data = new Map();
  return {
    getItem: k => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: k => data.delete(k),
    clear: () => data.clear(),
  };
}

function loadGame({ seed = 1, difficulty = 'normal', extraFiles = [], browser = false } = {}) {
  let clock = 0;                                             // a fake clock that ticks on every read
  const sandbox = {
    EMBERFALL_HEADLESS: !browser,                           // browser: run start-up and animations as a page would
    devicePixelRatio: 1,
    console,
    setTimeout: (fn) => { Promise.resolve().then(fn); return 0; },
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    requestAnimationFrame: () => 0,
    performance: { now: () => (clock += 1) },
    localStorage: memoryStorage(),
    sessionStorage: memoryStorage(),
    navigator: { onLine: false, serviceWorker: undefined },
    location: { protocol: 'file:', hostname: '', reload() {} },
    addEventListener() {},
    removeEventListener() {},
    document: anything(),
    Image: function () { return anything(); },
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  const ctx = vm.createContext(sandbox);
  const run = (code, filename = 'sim-eval.js') => vm.runInContext(code, ctx, { filename });

  run(`Math.random = (${seededRandom.toString()})(${Number(seed) >>> 0});`);
  for (const file of GAME_FILES) run(fs.readFileSync(path.join(ROOT, file), 'utf8'), file);
  if (!browser) run(`Settings.data.difficulty = ${JSON.stringify(difficulty)}; Settings.data.tips = false;`);
  for (const file of extraFiles) run(fs.readFileSync(file, 'utf8'), path.basename(file));
  return { ctx, run };
}

module.exports = { loadGame, GAME_FILES, ROOT };
