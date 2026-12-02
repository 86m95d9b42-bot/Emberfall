#!/usr/bin/env node
'use strict';
/*
 * Emberfall balance simulator. Plays the real game rules headless with a bot.
 *
 *   node tools/sim/sim.js battle   [--depth 3] [--level 3] [--runs 300] [--boss ogre|lich|spiderQueen|any] [--lineup fighter,rogue,ranger,mage]
 *   node tools/sim/sim.js depths   [--from 1] [--to 10] [--runs 200]        win rate of normal fights and bosses at each depth
 *   node tools/sim/sim.js elites   [--from 1] [--to 10] [--runs 200]        win rate against a bounty's elite monster and its escort
 *   node tools/sim/sim.js classes  [--depth 4] [--level 4] [--runs 1200]    how each class does in random parties
 *   node tools/sim/sim.js enemies  [--depth 4] [--level 4] [--runs 200]     how dangerous each enemy is
 *   node tools/sim/sim.js talents  [--depth 8] [--level 6] [--runs 300] [--class monk,bard]   each class talent against none
 *   node tools/sim/sim.js ultimates [--depth 10] [--level 8] [--runs 300] [--class monk]    each class ultimate against none
 *   node tools/sim/sim.js campaign [--runs 8] [--ascend 0] [--random] [--lineup ...] [--max 80]   whole games to the Ember King (and Ascensions)
 *   node tools/sim/sim.js check    [--runs 6]                               bug hunt: invariants over many games (exit 1 on problems)
 *
 * Try a change without editing the game: --set "SCALING.enemyHp = 0.25; DUNGEON.recoverAfterWin = 0.2"
 * Common options: --seed N (default 1), --difficulty story|normal|hard, --policy smart|naive (naive = a careless player), --json.
 * With no --level, battle/depths use the level a campaign typically has at that depth (LEVEL_AT_DEPTH).
 */
const path = require('path');
const { loadGame } = require('./harness');

const BOT = path.join(__dirname, 'bot.js');
const args = parseArgs(process.argv.slice(2));
const mode = args._[0] || 'help';
const seed = Number(args.seed || 1);
const difficulty = args.difficulty || 'normal';

/** Typical average hero level when a party first reaches each depth (from `campaign` runs; update after rebalancing). */
const LEVEL_AT_DEPTH = { 1: 1, 2: 1, 3: 1, 4: 2, 5: 3, 6: 4, 7: 5, 8: 6, 9: 7, 10: 8 };

function parseArgs(list) {
  const out = { _: [] };
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (a.startsWith('--')) {
      const key = a.slice(2), next = list[i + 1];
      if (next === undefined || next.startsWith('--')) out[key] = true;
      else { out[key] = next; i++; }
    } else out._.push(a);
  }
  return out;
}

const newGame = (s = seed) => {
  const game = loadGame({ seed: s, difficulty, extraFiles: [BOT] });
  if (args.policy) game.run(`SIM.policy = ${JSON.stringify(String(args.policy))};`);
  if (args.set) game.run(String(args.set));          // try a tuning change, e.g. --set "SCALING.enemyHp = 0.25"
  return game;
};
const pct = x => `${(100 * x).toFixed(0)}%`.padStart(5);
const num = (x, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : '-');
const pad = (s, n) => String(s).padEnd(n);
const mean = list => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : NaN);

/* ---- set-up code that runs inside the game ---- */

const SETUP = `
/** A party at a level, with sensible shop gear for the depth and random perks. */
function simParty(lineup, level, depth) {
  party = createParty(lineup);
  party.gold = 0;
  party.items = { potion: 3, greater: depth >= 4 ? 1 : 0, recall: 1 };
  for (const hero of activeHeroes()) {
    hero.level = level;
    simPickPerks(hero);
    const budget = 60 + depth * 70;
    for (const slot of ['weapon', 'armor', 'trinket']) {
      let best = null, bestGain = 0;
      for (const [id, item] of Object.entries(ITEMS)) {
        if (item.slot !== slot || !item.price || item.price > budget) continue;
        const gain = simGearGain(hero, id);
        if (gain > bestGain) { best = id; bestGain = gain; }
      }
      if (best) hero.equipment[slot] = best;
    }
    refreshHero(hero);
    hero.hp = hero.maxHp;
  }
  return party;
}

/** A dungeon battle like the ones on a floor at this depth. */
function simEncounter(depth, { boss = null, enemies = null, elite = false } = {}) {
  const theme = themeFor(depth).id;
  if (elite) {                                   // what a hunt bounty puts on the floor (see QUEST_TEMPLATES)
    const type = pick([...monstersAt(depth)].filter(t => ELITES[t]));
    const escort = rollEnemyGroup(depth).filter(t => t !== type).slice(0, depth < 3 ? 1 : 2);
    const group = { kind: 'enemies', elite: { type, name: 'Elite ' + type, quest: 0 }, enemies: escort };
    return { label: 'Depth ' + depth + ' elite ' + type + '+' + escort.join('+'), enemies: escort, elite: group.elite, boss: null,
      terrain: 'room', theme, party, depth, context: 'dungeon', group };
  }
  if (boss) {
    const type = boss === 'any' || boss === true ? bossTypeFor(depth) : boss;
    return { label: 'Depth ' + depth + ' boss ' + type, enemies: bossEscort(depth, type), boss: { type, cell: { c: 7, r: 2 }, hp: bossHp(depth, type) },
      terrain: 'room', theme, party, depth, context: 'dungeon', group: { boss: true, bossType: type } };
  }
  const group = enemies || rollEnemyGroup(depth);
  return { label: 'Depth ' + depth + ' ' + group.join('+'), enemies: group, boss: null, terrain: 'room',
    theme, party, depth, context: 'dungeon', group: { enemies: group } };
}
`;

async function fightMany(game, { runs, depth, level, lineup, boss, enemies, randomLineup, elite }) {
  game.run(SETUP);
  const results = [];
  for (let i = 0; i < runs; i++) {
    const cls = randomLineup ? game.run('[...CLASS_ORDER].sort(() => Math.random() - 0.5).slice(0, 4)') : lineup;
    game.ctx.__opts = { cls, level, depth, boss, enemies, elite };
    const result = await game.run(`(async () => {
      const o = __opts;
      simParty(o.cls, o.level, o.depth);
      const enc = simEncounter(o.depth, { boss: o.boss, enemies: o.enemies, elite: o.elite });
      const r = await simFight(() => startBattle(enc));
      if (r) r.lineup = o.cls;
      return r;
    })()`);
    if (result) results.push(result);
  }
  return results;
}

function summarise(results) {
  const wins = results.filter(r => r.win);
  return {
    n: results.length,
    win: wins.length / Math.max(1, results.length),
    rounds: mean(results.map(r => r.rounds)),
    hpLeft: mean(wins.map(r => r.hpLeft)),
    lost: mean(results.map(r => r.heroesLost)),
    stalemates: results.filter(r => r.stalemate).length,
  };
}

function reportProblems(game) {
  const problems = game.run('SIM.problems');
  if (!problems.length) return 0;
  const byKind = {};
  for (const p of problems) (byKind[p.kind] = byKind[p.kind] || []).push(p.detail);
  console.log(`\n!! ${problems.length} problem(s):`);
  for (const [kind, list] of Object.entries(byKind)) {
    console.log(`  ${kind} ×${list.length}`);
    for (const d of list.slice(0, 3)) console.log(`     ${d.split('\n').slice(0, 4).join('\n     ')}`);
  }
  return problems.length;
}

const defaultLineup = () => (args.lineup ? String(args.lineup).split(',') : ['fighter', 'rogue', 'ranger', 'mage']);
const levelFor = depth => Number(args.level || LEVEL_AT_DEPTH[depth] || depth);

/* ---- modes ---- */

const MODES = {
  async battle() {
    const game = newGame();
    const depth = Number(args.depth || 3), level = levelFor(depth), runs = Number(args.runs || 300);
    const results = await fightMany(game, { runs, depth, level, lineup: defaultLineup(), boss: args.boss || null });
    if (args.json) return console.log(JSON.stringify(results));
    const s = summarise(results);
    console.log(`${args.boss ? 'Boss' : 'Normal'} battles at depth ${depth}, heroes level ${level}, ${defaultLineup().join('/')}: ${s.n} fights`);
    console.log(`  win ${pct(s.win)}   rounds ${num(s.rounds)}   HP left after a win ${pct(s.hpLeft)}   heroes lost per fight ${num(s.lost, 2)}   stalemates ${s.stalemates}`);
    const dealt = {}, taken = {};
    for (const r of results) { for (const [k, v] of Object.entries(r.dealt)) dealt[k] = (dealt[k] || 0) + v; for (const [k, v] of Object.entries(r.taken)) taken[k] = (taken[k] || 0) + v; }
    console.log('  per fight:', Object.keys(dealt).map(k => `${k} deals ${num(dealt[k] / s.n)} takes ${num((taken[k] || 0) / s.n)}`).join(' · '));
    return reportProblems(game);
  },

  async depths() {
    const from = Number(args.from || 1), to = Number(args.to || 10), runs = Number(args.runs || 200);
    const game = newGame();
    console.log(`depth  level  | normal: win  rounds  hp-left lost | boss: win  rounds  hp-left lost   (${runs} fights each, ${defaultLineup().join('/')})`);
    const rows = [];
    for (let depth = from; depth <= to; depth++) {
      const level = levelFor(depth);
      const n = summarise(await fightMany(game, { runs, depth, level, lineup: defaultLineup() }));
      const b = summarise(await fightMany(game, { runs: Math.ceil(runs / 2), depth, level, lineup: defaultLineup(), boss: 'any' }));
      rows.push({ depth, level, normal: n, boss: b });
      console.log(`${pad(depth, 6)} ${pad(level, 6)} |       ${pct(n.win)}  ${num(n.rounds).padStart(5)}   ${pct(n.hpLeft)}  ${num(n.lost, 2)} |     ${pct(b.win)}  ${num(b.rounds).padStart(5)}   ${pct(b.hpLeft)}  ${num(b.lost, 2)}`);
    }
    if (args.json) console.log(JSON.stringify(rows));
    return reportProblems(game);
  },

  async elites() {
    const from = Number(args.from || 1), to = Number(args.to || 10), runs = Number(args.runs || 200);
    const game = newGame();
    console.log(`depth  level  | elite: win  rounds  hp-left lost   (${runs} fights each, ${defaultLineup().join('/')})`);
    for (let depth = from; depth <= to; depth++) {
      const level = levelFor(depth);
      const e = summarise(await fightMany(game, { runs, depth, level, lineup: defaultLineup(), elite: true }));
      console.log(`${pad(depth, 6)} ${pad(level, 6)} |        ${pct(e.win)}  ${num(e.rounds).padStart(5)}   ${pct(e.hpLeft)}  ${num(e.lost, 2)}`);
    }
    return reportProblems(game);
  },

  async classes() {
    const depth = Number(args.depth || 4), level = levelFor(depth), runs = Number(args.runs || 1200);
    const game = newGame();
    const results = [...await fightMany(game, { runs: Math.ceil(runs * 0.6), depth, level, randomLineup: true }),
      ...await fightMany(game, { runs: Math.ceil(runs * 0.4), depth, level, randomLineup: true, boss: 'any' })];
    const all = summarise(results);
    console.log(`Random 4-class parties at depth ${depth}, level ${level}: ${results.length} fights (60% normal, 40% boss), overall win ${pct(all.win)}`);
    console.log('class        fights  win   vs-avg  hp-left  dmg/fight  heal/fight  taken/fight');
    const rows = game.run('CLASS_ORDER').map(cls => {
      const mine = results.filter(r => r.lineup.includes(cls)), s = summarise(mine);
      return { cls, s, dealt: mean(mine.map(r => r.dealt[cls] || 0)), healed: mean(mine.map(r => r.healed[cls] || 0)), taken: mean(mine.map(r => r.taken[cls] || 0)) };
    }).sort((a, b) => b.s.win - a.s.win);
    for (const r of rows) console.log(`${pad(r.cls, 12)} ${String(r.s.n).padStart(6)} ${pct(r.s.win)}  ${(r.s.win - all.win >= 0 ? '+' : '') + (100 * (r.s.win - all.win)).toFixed(0).padStart(3)}%   ${pct(r.s.hpLeft)}  ${num(r.dealt).padStart(9)}  ${num(r.healed).padStart(10)}  ${num(r.taken).padStart(11)}`);
    return reportProblems(game);
  },

  /** Each class talent against no talent at all: the class plus three random others, nobody else has a talent. */
  async talents() {
    const depth = Number(args.depth || 8), level = levelFor(depth), runs = Number(args.runs || 300);
    const only = args.class ? String(args.class).split(',') : null;
    const classes = newGame().run('CLASS_ORDER').filter(c => !only || only.includes(c));
    console.log(`Talents at depth ${depth}, level ${level}: the class + 3 random others, ${runs} fights per row (60% normal, 40% boss), same seed per row`);
    console.log('class        talent          win   vs-none  hp-left  lost   dealt  healed  taken');
    for (const cls of classes) {
      const ids = newGame().run(`CLASS_TALENTS[${JSON.stringify(cls)}]`);
      let none = null;
      for (const id of [null, ...ids]) {
        const game = newGame();
        game.run(SETUP);
        game.ctx.__t = { cls, id, level, depth };
        const results = [];
        for (let i = 0; i < runs; i++) {
          game.ctx.__t.boss = i % 5 >= 3 ? 'any' : null;
          const r = await game.run(`(async () => {
            const o = __t, others = CLASS_ORDER.filter(c => c !== o.cls).sort(() => Math.random() - 0.5).slice(0, 3);
            simParty([o.cls, ...others], o.level, o.depth);
            for (const hero of activeHeroes()) {
              delete hero.perks[5];
              if (hero.cls === o.cls && o.id) hero.perks[5] = o.id;
              refreshHero(hero); hero.hp = hero.maxHp;
            }
            const r = await simFight(() => startBattle(simEncounter(o.depth, { boss: o.boss })));
            if (r) r.lineup = [o.cls, ...others];
            return r;
          })()`);
          if (r) results.push(r);
        }
        const s = summarise(results);
        if (!id) none = s;
        const avg = key => mean(results.map(r => r[key][cls] || 0));
        const delta = id ? `${(s.win - none.win >= 0 ? '+' : '') + (100 * (s.win - none.win)).toFixed(0)}%` : '';
        console.log(`${pad(id ? '' : cls, 12)} ${pad(id || '(none)', 14)} ${pct(s.win)}  ${delta.padStart(7)}   ${pct(s.hpLeft)}  ${num(s.lost, 2)}  ${num(avg('dealt')).padStart(6)}  ${num(avg('healed')).padStart(6)}  ${num(avg('taken')).padStart(6)}`);
        reportProblems(game);
      }
    }
    return 0;
  },

  /** Each class's ultimate against none: the class plus three random others, and only that class has one. */
  async ultimates() {
    const depth = Number(args.depth || 10), level = Number(args.level || 8), runs = Number(args.runs || 300);
    const only = args.class ? String(args.class).split(',') : null;
    const classes = newGame().run('CLASS_ORDER').filter(c => !only || only.includes(c));
    console.log(`Ultimates at depth ${depth}, level ${level}: the class + 3 random others, ${runs} fights per row (60% normal, 40% boss), same seed per row`);
    console.log('class        ultimate         win   vs-none  hp-left  lost  used  boss-win');
    for (const cls of classes) {
      let none = null;
      for (const on of [false, true]) {
        const game = newGame();
        game.run(SETUP);
        game.ctx.__u = { cls, on, level, depth };
        const results = [];
        for (let i = 0; i < runs; i++) {
          game.ctx.__u.boss = i % 5 >= 3 ? 'any' : null;
          const r = await game.run(`(async () => {
            const o = __u, others = CLASS_ORDER.filter(c => c !== o.cls).sort(() => Math.random() - 0.5).slice(0, 3);
            for (const c of CLASS_ORDER) if (!globalThis.__ULTS) globalThis.__ULTS = { ...CLASS_ULTIMATES };
            for (const c of CLASS_ORDER) CLASS_ULTIMATES[c] = c === o.cls && o.on ? __ULTS[c] : null;
            simParty([o.cls, ...others], o.level, o.depth);
            const r = await simFight(() => startBattle(simEncounter(o.depth, { boss: o.boss })));
            if (r) { r.lineup = [o.cls, ...others]; r.used = battle.units.some(u => u.type === o.cls && u.ultimateUsed); r.boss = !!o.boss; }
            return r;
          })()`);
          if (r) results.push(r);
        }
        const s = summarise(results), bosses = results.filter(r => r.boss);
        if (!on) none = s;
        const delta = on ? `${(s.win - none.win >= 0 ? '+' : '') + (100 * (s.win - none.win)).toFixed(0)}%` : '';
        const name = on ? game.run(`ULTIMATES[__ULTS[${JSON.stringify(cls)}]].name`) : '(none)';
        console.log(`${pad(on ? '' : cls, 12)} ${pad(name, 15)} ${pct(s.win)}  ${delta.padStart(7)}   ${pct(s.hpLeft)}  ${num(s.lost, 2)}  ${on ? pct(mean(results.map(r => (r.used ? 1 : 0)))) : '     '}  ${pct(mean(bosses.map(r => (r.win ? 1 : 0))))}`);
        reportProblems(game);
      }
    }
    return 0;
  },

  async enemies() {
    const depth = Number(args.depth || 4), level = levelFor(depth), runs = Number(args.runs || 200);
    const game = newGame();
    const types = game.run("Object.keys(UNIT_TYPES).filter(t => UNIT_TYPES[t].team === 'enemy' && !UNIT_TYPES[t].boss)");
    console.log(`Three of a kind vs ${defaultLineup().join('/')} at depth ${depth}, level ${level} (${runs} fights each)`);
    console.log('enemy        win   rounds  hp-left  lost');
    for (const type of types) {
      const s = summarise(await fightMany(game, { runs, depth, level, lineup: defaultLineup(), enemies: [type, type, type] }));
      console.log(`${pad(type, 12)} ${pct(s.win)}  ${num(s.rounds).padStart(6)}   ${pct(s.hpLeft)}  ${num(s.lost, 2)}`);
    }
    return reportProblems(game);
  },

  async campaign() {
    const runs = Number(args.runs || 8), goal = Number(args.goal || 10), max = Number(args.max || 80), ascend = Number(args.ascend || 0);
    const records = [];
    let problems = 0;
    for (let i = 0; i < runs; i++) {
      const game = newGame(seed + i);
      game.ctx.__opts = { lineup: args.lineup ? String(args.lineup).split(',') : (args.random ? null : ['fighter', 'rogue', 'ranger', 'mage']), goal, max, ascend };
      const record = await game.run(`(async () => {
        const o = __opts;
        if (o.goal < FINAL_DEPTH) SIM.stopAtDepth = o.goal;
        const lineup = o.lineup || [...CLASS_ORDER].sort(() => Math.random() - 0.5).slice(0, 4);
        return simCampaign({ lineup, goalDepth: o.goal, maxExpeditions: o.max, ascend: o.ascend });
      })()`);
      records.push(record);
      const lastLevel = record.levels.join('/');
      const climbs = record.climbs.map(c => `A${c.ascension}: ${c.won ? 'won' : 'not won'} in ${c.trips} trips, ${c.wipes} wipes, ${c.finalTries} tries at the King`).join('; ');
      console.log(`game ${i + 1}: ${record.lineup.join('/')} levels ${lastLevel}, ${record.battles.length} battles. ${climbs}`);
      problems += reportProblems(game);
    }
    // Per-depth table.
    console.log('\ndepth  reached  trips-to-reach  battles-to-reach  avg-level  normal-win  boss-win  boss-tries/kill');
    for (let d = 1; d <= goal; d++) {
      const got = records.filter(r => r.reached[d]);
      const fights = records.flatMap(r => r.battles.filter(b => b.depth === d));
      const normal = fights.filter(b => !b.boss), bosses = fights.filter(b => b.boss);
      const tries = records.reduce((s, r) => s + (r.bossTries[d] || 0), 0), kills = records.reduce((s, r) => s + (r.bossKills[d] || 0), 0);
      console.log(`${pad(d, 6)} ${pct(got.length / records.length)}    ${num(mean(got.map(r => r.reached[d].expedition))).padStart(10)}    ${num(mean(got.map(r => r.reached[d].battles)), 0).padStart(12)}    ${num(mean(got.map(r => r.reached[d].level))).padStart(9)}    ${pct(normal.filter(b => b.win).length / Math.max(1, normal.length))}      ${pct(bosses.filter(b => b.win).length / Math.max(1, bosses.length))}     ${kills ? num(tries / kills) : '-'}`);
    }
    console.log('\nparty on arrival (averages):  depth  level  xp-unspent  damage  armour  max-hp  power  gold  wipes-here');
    for (let d = 1; d <= goal; d++) {
      const snaps = records.map(r => r.snapshots[d]).filter(Boolean);
      if (!snaps.length) continue;
      const m = key => num(mean(snaps.map(s => s[key])));
      const wipes = records.reduce((s, r) => s + (r.wipesAt[d] || 0), 0);
      console.log(`                              ${pad(d, 6)} ${pad(m('level'), 6)} ${pad(m('xpBanked'), 11)} ${pad(m('dmg'), 7)} ${pad(m('armor'), 7)} ${pad(m('hp'), 7)} ${pad(m('power'), 6)} ${pad(m('gold'), 5)} ${num(wipes / records.length, 2)}`);
    }
    console.log('\nclimb         won    trips  wipes  tries-at-the-King');
    for (let a = 0; a <= ascend; a++) {
      const climbs = records.map(r => r.climbs.find(c => c.ascension === a)).filter(Boolean);
      if (!climbs.length) continue;
      const won = climbs.filter(c => c.won);
      console.log(`${pad(a ? 'Ascension ' + a : 'first', 12)} ${pct(won.length / records.length)}  ${num(mean(won.map(c => c.trips))).padStart(6)}  ${num(mean(climbs.map(c => c.wipes))).padStart(5)}  ${num(mean(won.map(c => c.finalTries))).padStart(10)}`);
    }
    if (args.json) console.log(JSON.stringify(records.map(r => ({ ...r, battles: undefined }))));
    return problems;
  },

  async check() {
    const runs = Number(args.runs || 6);
    let problems = 0, battles = 0;
    const started = Date.now();
    for (let i = 0; i < runs; i++) {
      const game = newGame(seed + i * 101);
      game.run(SETUP);
      // Every class, every enemy, every boss, every theme.
      const classes = game.run('CLASS_ORDER');
      for (let d = 1; d <= 10; d += 3) {
        const lineup = [...classes].sort(() => Math.random() - 0.5).slice(0, 4);
        battles += (await fightMany(game, { runs: 6, depth: d, level: d, lineup })).length;
        for (const boss of ['ogre', 'lich', 'spiderQueen']) battles += (await fightMany(game, { runs: 1, depth: d, level: d, lineup, boss })).length;
      }
      for (const cls of classes) battles += (await fightMany(game, { runs: 1, depth: 3, level: 5, lineup: [cls, cls, cls, cls] })).length;
      problems += reportProblems(game);
      // A short campaign: town, floors, traps, shrines, merchants, stairs, wipes.
      const camp = newGame(seed + i * 101 + 7);
      game.ctx.__opts = null;
      const record = await camp.run(`(async () => { SIM.stopAtDepth = 6; return simCampaign({ lineup: [...CLASS_ORDER].sort(() => Math.random() - 0.5).slice(0, 4), goalDepth: 6, maxExpeditions: 12 }); })()`);
      battles += record.battles.length;
      problems += reportProblems(camp);
      // The ending: a strong party on the bottom floor, the victory screen, Ascending, and saving it all.
      const end = newGame(seed + i * 101 + 13);
      end.run(SETUP);
      const ending = await end.run(`(async () => {
        const out = [];
        const lineup = [...CLASS_ORDER].sort(() => Math.random() - 0.5).slice(0, 4);
        simParty(lineup, 10, FINAL_DEPTH);
        party.gold = 2000; party.deepest = FINAL_DEPTH - 1; party.items.potion = 6; party.items.greater = 2;
        refillOffers(); goToTown();
        const record = { battles: [], expeditions: [], reached: {}, wipesAt: {}, bossTries: {}, bossKills: {}, snapshots: {}, deepest: 0 };
        let ended = null;
        for (let tries = 0; tries < 12 && ended !== 'final'; tries++) {
          simTownVisit();
          ended = await simExpedition(record, FINAL_DEPTH);
          if (screen === 'explore') returnToTown('check');
        }
        const note = ended !== 'final' ? lineup.join('/') + ' never beat the Ember King in 12 tries (balance, not a bug)' : null;
        if (ended === 'final') {
          if (screen !== 'victory') out.push('no victory screen after the Ember King');
          if (party.victories !== 1 || !party.lastVictory || !party.lastVictory.heroes.length) out.push('victory not recorded: ' + JSON.stringify(party.lastVictory));
          if (!record.battles.some(b => b.boss === 'emberKing')) out.push('the final boss was not the Ember King');
          const before = difficulty();
          ascend();
          const after = difficulty();
          if (party.ascension !== 1 || party.deepest !== 0 || screen !== 'town') out.push('ascend did not reset: ' + JSON.stringify({ a: party.ascension, d: party.deepest, screen }));
          if (!(after.hp > before.hp && after.dmg > before.dmg)) out.push('ascension did not toughen monsters');
          const restored = restoreParty(JSON.parse(JSON.stringify({ ...party, deepest: 14 })));
          if (restored.ascension !== 1 || restored.victories !== 1 || restored.deepest !== FINAL_DEPTH) out.push('save round trip lost the ending: ' + JSON.stringify({ a: restored.ascension, v: restored.victories, d: restored.deepest }));
        }
        for (let d = 1; d <= FINAL_DEPTH; d++) {
          const floor = generateFloor(d);
          const stairs = floor.entities.some(e => e.kind === 'stairs'), king = floor.entities.some(e => e.boss && e.bossType === 'emberKing');
          if (isFinalDepth(d) ? (stairs || !king) : (!stairs || king)) out.push('depth ' + d + ': stairs ' + stairs + ', Ember King ' + king);
          if (!floor.check.ok) out.push('depth ' + d + ' floor check: ' + floor.check.problems.join('; '));
        }
        return { out, note, battles: record.battles.length };
      })()`);
      if (ending.note) console.log(`  note: ${ending.note}`);
      for (const line of ending.out) end.run(`simProblem('ending', ${JSON.stringify(line)})`);
      battles += ending.battles;
      problems += reportProblems(end);
      process.stdout.write(`  run ${i + 1}/${runs}: ok so far, ${battles} battles\n`);
    }
    console.log(`\ncheck: ${battles} battles in ${((Date.now() - started) / 1000).toFixed(0)}s, ${problems} problem(s)`);
    return problems;
  },

  help() {
    console.log(require('fs').readFileSync(__filename, 'utf8').split('\n').slice(2, 15).map(l => l.replace(/^ \* ?/, '')).join('\n'));
    return 0;
  },
};

(MODES[mode] || MODES.help)().then(problems => { process.exitCode = problems ? 1 : 0; }, error => { console.error(error); process.exitCode = 2; });
