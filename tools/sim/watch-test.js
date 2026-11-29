#!/usr/bin/env node
'use strict';
/*
 * Runs "Watch the Computer Play" the way the browser does, animations and all, against a fake clock
 * and a fake canvas, and reports what it got through and any problems it noticed.
 *
 *   node tools/sim/watch-test.js [--minutes 90] [--speed 4] [--seed 7]
 *
 * --minutes is game time on the fake clock (it runs far faster than that).
 */
const { loadGame } = require('./harness');

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? Number(process.argv[i + 1]) : fallback; };
const minutes = arg('minutes', 90), speed = arg('speed', 4), seed = arg('seed', 7);

const game = loadGame({ seed });
const { ctx } = game;

// A fake clock: timers and frames run only when the driver below moves time on.
let now = 0;
const timers = [];
ctx.performance.now = () => now;
ctx.setTimeout = (fn, ms = 0) => { timers.push({ at: now + Math.max(0, ms), fn }); return timers.length; };
ctx.requestAnimationFrame = fn => { timers.push({ at: now + 16, fn: () => fn(now) }); return 0; };

game.run(`CONFIG.headless = false; Fx.reset(); Save.ref = { set: async () => { throw new Error('the computer tried to save'); } }; Save.status = 'saved';`);
game.run(`screen = 'menu'; party = null; Auto.start(); Auto.speed = ${speed};`);

const flush = () => new Promise(resolve => setImmediate(resolve));
game.run(`function watchTestUpdate() {
  const t = performance.now();
  watchdogs(t); Fx.update(t, 0.016); if (Auto.on) Auto.tick();
  if (screen === 'battle') Fx.drawEffects(ctx, t);              // effects end when drawn, as they are every frame in the browser
  if (battle) for (const unit of battle.units) unit.flash = Math.max(0, unit.flash - 0.064);
  if (screen === 'explore') updateExplorer(t, 0.016); else if (screen === 'town') updateTown(0.016);
}`);
const update = () => ctx.watchTestUpdate();

(async () => {
  const seen = new Map();
  const depths = new Set();
  let frames = 0, lastScreen = '';
  const end = minutes * 60000;
  const started = Date.now();
  while (now < end) {
    now += 16;
    for (let guard = 0; guard < 50; guard++) {
      timers.sort((a, b) => a.at - b.at);
      if (!timers.length || timers[0].at > now) break;
      const { fn } = timers.shift();
      try { fn(); } catch (error) { console.log('timer error', error && error.stack); }
      await flush();
    }
    // Draw in full once a second (drawing the 3D view against the fake canvas is slow); in between, just run the frame's updates.
    try { if (frames % 60 === 0) ctx.drawFrame(now); else update(); } catch (error) { console.log('draw error', error && error.stack); }
    frames++;
    await flush();
    const screen = game.run('screen');
    if (screen !== lastScreen) { seen.set(screen, (seen.get(screen) || 0) + 1); lastScreen = screen; }
    const depth = game.run('dungeon && dungeon.depth');
    if (depth) depths.add(depth);
    if (!game.run('Auto.on')) { console.log('watch mode stopped by itself on screen', screen); break; }
    if (frames % (process.env.EVERY ? +process.env.EVERY : 15000) === 0) console.log(`  ${(now / 60000).toFixed(0)} min: ${game.run('`${screen}, depth ${dungeon ? dungeon.depth : "-"}, trips ${Auto.stats.trips}, wipes ${Auto.stats.wipes}, wins ${Auto.stats.wins}, victories ${Auto.stats.victories}, levels ${activeHeroes().map(h => h.level).join("/")}, status: ${Auto.status}`')}`);
  }
  const stats = game.run('JSON.stringify(Auto.stats)');
  const problems = game.run('SIM.problems');
  const saveStatus = game.run('Save.status');
  game.run('Auto.stop()');
  const restored = game.run('screen === "menu" && party === null && !Auto.on');
  console.log(`\n${(now / 60000).toFixed(0)} game minutes in ${((Date.now() - started) / 1000).toFixed(0)} s: ${stats}`);
  console.log(`screens: ${[...seen].map(([s, n]) => `${s}×${n}`).join(', ')}; depths visited: ${[...depths].sort((a, b) => a - b).join(', ')}`);
  console.log(`time at normal speed: ${game.run("formatPlayTime(Auto.stats.playedMs)")}; Ember King beaten at: ${game.run("Auto.stats.victoryAtMs.map(formatPlayTime).join(', ')") || 'not yet'}`);
  console.log(`potions drunk in battle: ${game.run('SIM.potionsDrunk')}`);
  console.log(`save untouched: ${saveStatus === 'saved'}; menu and player party restored on stop: ${restored}`);
  for (const p of problems.slice(0, 20)) console.log(`  PROBLEM ${p.kind}: ${p.detail.slice(0, 400)}`);
  console.log(problems.length ? `\n${problems.length} problem(s)` : '\nno problems');
  process.exitCode = problems.length || saveStatus !== 'saved' || !restored ? 1 : 0;
})();
