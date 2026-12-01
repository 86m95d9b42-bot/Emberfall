#!/usr/bin/env node
'use strict';
/*
 * Draws every screen once against a fake canvas, so a typo or a missing figure in drawing code
 * (which the rules simulator never touches) shows up as an error here instead of in the browser.
 *
 *   node tools/sim/render-smoke.js
 */
const path = require('path');
const { loadGame } = require('./harness');

const game = loadGame({ seed: 3, extraFiles: [path.join(__dirname, 'bot.js')] });
const run = code => game.run(code);
const failures = [];
const check = (name, code) => {
  try { run(`{ ${code} }`); console.log(`  ok   ${name}`); } catch (error) { failures.push(name); console.log(`  FAIL ${name}: ${error && error.stack ? error.stack.split('\n').slice(0, 3).join(' | ') : error}`); }
};

// Draw for real: the fake canvas swallows every call, but the game's own drawing code runs in full.
run('CONFIG.headless = false; Fx.reset();');
const frame = 'drawFrame(1000 + Math.random() * 1000);';

check('menu', `screen = 'menu'; ${frame}`);
check('party creation', `startPartyCreation(); ${frame}`);
check('town', `party = createParty(); refillOffers(); refreshRecruits(); goToTown(); ${frame}`);
for (const id of ['temple', 'guild', 'inn', 'training', 'emporium', 'forge', 'armory', 'gate']) check(`town: ${id}`, `openFacility('${id}'); ${frame}; town.open = null;`);
check('hero sheet', `openSheet(); ${frame}; closeSheet();`);
for (let d = 1; d <= 10; d++) check(`dungeon depth ${d}`, `CONFIG.headless = true; enterFloor(${d}); CONFIG.headless = false; ${frame}; openMap(); ${frame}; closeOverlay();`);
for (let d = 1; d <= 10; d++) check(`battle on depth ${d}'s tiles`, `CONFIG.headless = true; enterFloor(${d}); startBattle({ label: 'smoke', enemies: ['goblin'], boss: null, terrain: 'room', theme: dungeon.theme, depth: ${d}, context: 'dungeon' }); CONFIG.headless = false; ${frame}`);
check('ambush: party surrounded', `CONFIG.headless = true; enterFloor(5); startBattle({ label: 'smoke', enemies: ['goblin', 'goblin', 'orc', 'archer', 'spider', 'goblin'], boss: null, terrain: 'room', theme: dungeon.theme, depth: 5, context: 'dungeon', party, ambush: true }); const mid = Hex.center(AMBUSH_CENTER); const foes = battle.units.filter(u => u.team === 'enemy'); if (foes.length !== 6) throw new Error('only ' + foes.length + ' monsters placed'); if (!foes.some(u => u.x < mid.x) || !foes.some(u => u.x > mid.x)) throw new Error('monsters not on both sides'); CONFIG.headless = false; ${frame}`);
for (const half of [0, 1]) {
  check(`every monster in battle (${half + 1}/2)`, `CONFIG.headless = true; const all = Object.keys(UNIT_TYPES).filter(t => UNIT_TYPES[t].team === 'enemy' && !UNIT_TYPES[t].boss); startBattle({ label: 'smoke', enemies: all.slice(${half} * 9, ${half} * 9 + 9), boss: null, terrain: 'arena', context: 'test' }); CONFIG.headless = false; ${frame}`);
}
check('every monster as a dungeon sprite', `CONFIG.headless = true; enterFloor(3); for (const t of Object.keys(UNIT_TYPES).filter(t => UNIT_TYPES[t].team === 'enemy')) dungeon.entities.push({ kind: 'enemies', enemies: [t, t], x: explorer.x + 1, y: explorer.y, rx: explorer.x + 1, ry: explorer.y }); CONFIG.headless = false; ${frame}`);
for (const boss of ['ogre', 'lich', 'spiderQueen', 'emberKing']) {
  check(`boss: ${boss}`, `CONFIG.headless = true; startBattle({ label: 'smoke', enemies: [], boss: { type: '${boss}', cell: { c: 7, r: 2 } }, terrain: 'room', context: 'test', depth: 10 }); telegraphBossPower(battle.units.find(u => u.def.boss)); CONFIG.headless = false; ${frame}`);
}
check('battle result', `battle.outcome = 'win'; battle.outcomeShownAt = 0; ${frame}`);
check('victory', `party = createParty(); goToTown(); winGame(); ${frame}`);
check('after ascending', `ascend(); ${frame}`);
check('settings', `settingsOpen = true; ${frame}; settingsOpen = false;`);
for (const where of ['town', 'explore', 'battle']) {
  check(`computer play banner: ${where}`, `Auto.on = true; Auto.stats = { trips: 3, wipes: 1, problemsAtStart: 0, playedMs: 7384000, victoryAtMs: [5400000] }; Auto.status = 'Heading for a fight with 2 Goblins, an Orc Brute and a very long name indeed'; party = createParty(); ${where === 'town' ? 'goToTown();' : where === 'explore' ? 'CONFIG.headless = true; enterFloor(2); CONFIG.headless = false;' : "CONFIG.headless = true; startBattle({ label: 'smoke', enemies: ['goblin'], boss: null, terrain: 'arena', context: 'test' }); CONFIG.headless = false;"} ${frame}; Auto.on = false;`);
}
check('update dialog', `Updater.open = true; Updater.latest = '9.9.9'; Updater.notes = 'Test notes'; ${frame}; Updater.open = false;`);

console.log(failures.length ? `\n${failures.length} screen(s) failed to draw` : '\nevery screen drew without errors');
process.exitCode = failures.length ? 1 : 0;
