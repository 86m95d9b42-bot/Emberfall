'use strict';
/* =========================================================================
   EMBERFALL SIMULATOR BOT
   Loaded into the game sandbox after the game scripts (see harness.js). The
   player AI itself lives in the game (js/23-autoplay.js: simHeroTurn,
   simTownVisit and friends) and is shared with the in-game "Watch the Computer
   Play" mode. This file adds what only the simulator needs:

   1. Tracking: damage, healing and log lines attributed to each class.
   2. A headless campaign driver: fights battles to the end, plays the dungeon
      (teleporting from thing to thing), and records how a whole run went.

   It also checks invariants as it goes; anything odd lands in SIM.problems.
   ========================================================================= */

/* ---- tracking: wrap the damage and healing functions to attribute numbers to classes ---- */

const simRealDealDamage = dealDamage;
dealDamage = async function (target, amount, options) {
  if (!Number.isFinite(amount)) simProblem('bad-damage', `${target.name} was dealt ${amount}`);
  const before = target.hp, source = battle && battle.active;
  await simRealDealDamage(target, amount, options);
  const dealt = before - Math.max(0, target.hp);
  const t = SIM.battle;
  if (!SIM.trial && t && dealt > 0) {
    if (source && source.team === 'hero' && target.team === 'enemy') t.dealt[source.type] = (t.dealt[source.type] || 0) + dealt;
    if (target.team === 'hero') t.taken[target.type] = (t.taken[target.type] || 0) + dealt;
    if (source && source.team === 'hero' && target.team === 'hero') t.friendly += dealt;
  }
};

const simRealHealUnit = healUnit;
healUnit = async function (target, amount, color) {
  const healer = battle && battle.active;
  const healed = await simRealHealUnit(target, amount, color);
  const t = SIM.battle;
  if (!SIM.trial && t && healed > 0 && healer && healer.team === 'hero' && target.team === 'hero') t.healed[healer.type] = (t.healed[healer.type] || 0) + healed;
  return healed;
};

const simRealLogMessage = logMessage;
logMessage = function (text) {
  if (!SIM.trial && SIM.battle) { SIM.battle.log.push(text); if (SIM.battle.log.length > 60) SIM.battle.log.shift(); }
  return simRealLogMessage(text);
};

/* ---- one battle ---- */

/**
 * Play a battle to the end. `start` begins it (startBattle(...) or beginEncounter(...)) and returns
 * the game's promise. Returns a summary.
 */
async function simFight(start) {
  const t = SIM.battle = { dealt: {}, taken: {}, healed: {}, friendly: 0, log: [] };
  try { await start(); } catch (error) { simProblem('battle-start', error && error.stack); return null; }
  const encounter = battle.encounter;
  let turns = 0;
  while (!battle.outcome) {
    if (battle.round > SIM.maxRounds) { simProblem('stalemate', `${encounter.label}: still going after ${SIM.maxRounds} rounds. ${livingUnits().map(u => `${u.name}${u.def.boss ? '(boss)' : ''} ${u.hp}/${u.maxHp} at ${u.c},${u.r}${u.rootedTurns ? ' rooted' : ''}`).join('; ')}. Tiles: ${battle.tiles.map(r => r.join('')).join('/')}. Last moves: ${t.log.slice(-40).join(' | ')}`); battle.outcome = 'lose'; battle.stalemate = true; break; }
    if (!heroInControl()) { simProblem('stuck', `${encounter.label}: nobody to move (busy ${battle.busy}, active ${battle.active && battle.active.name})`); battle.outcome = 'lose'; break; }
    const before = battle.active;
    try { await simHeroTurn(); } catch (error) { simProblem('turn-error', `${before.name}: ${error && error.stack}`); battle.outcome = 'lose'; break; }
    simCheckBoard(encounter.label);
    if (++turns > 4000) { simProblem('runaway', encounter.label); break; }
  }
  const heroes = battle.units.filter(u => u.team === 'hero');
  const summary = {
    label: encounter.label, depth: encounter.depth || 1, boss: encounter.boss ? encounter.boss.type : null,
    win: battle.outcome === 'win', stalemate: !!battle.stalemate, rounds: battle.round,
    heroesLost: heroes.filter(u => u.dead).length, hpLeft: heroes.reduce((s, u) => s + (u.dead ? 0 : u.hp), 0) / Math.max(1, heroes.reduce((s, u) => s + u.maxHp, 0)),
    dealt: t.dealt, taken: t.taken, healed: t.healed, friendly: t.friendly,
    enemies: battle.units.filter(u => u.team === 'enemy').map(u => u.type),
  };
  SIM.battle = null;
  if (SIM.log) SIM.log.push(summary);
  return summary;
}

/* =========================================================================
   CAMPAIGN BOT
   ========================================================================= */

/** Fight whatever battle the game just started (or is about to), then settle it the way the result screen does. */
async function simSettle(start, record) {
  const result = await simFight(start);
  if (!result) return 'error';
  record.battles.push(result);
  if (result.win) {
    try { returnFromBattle(); } catch (error) { simProblem('after-battle', error && error.stack); }
    return 'win';
  }
  try { rescueParty(); } catch (error) { simProblem('rescue', error && error.stack); }
  return 'wipe';
}

/** Arrive on a dungeon cell the way a step would, and deal with whatever happens there. */
async function simStepOnto(x, y, record) {
  explorer.x = x; explorer.y = y; explorer.anim = null; explorer.transition = null;
  const depthBefore = dungeon.depth;
  let outcome = null;
  const started = finishStep();
  if (battle && screen === 'battle' && !battle.outcome && started) outcome = await simSettle(() => started, record);
  return { outcome, newFloor: dungeon && dungeon.depth !== depthBefore };
}

/** One trip into the dungeon: returns how it ended. */
async function simExpedition(record, startDepth) {
  enterDungeon(startDepth);
  if (screen !== 'explore') { simProblem('enter', `could not enter depth ${startDepth}`); return 'error'; }
  for (let floors = 0; floors < 30; floors++) {
    const depth = dungeon.depth;
    record.lastDepth = depth;
    record.deepest = Math.max(record.deepest, depth);
    if (!record.snapshots[depth]) {
      const heroes = activeHeroes(), avg = f => +(heroes.reduce((s, h) => s + f(heroStats(h)), 0) / heroes.length).toFixed(1);
      record.snapshots[depth] = { level: +(heroes.reduce((s, h) => s + h.level, 0) / heroes.length).toFixed(1), xpBanked: Math.round(heroes.reduce((s, h) => s + h.xp, 0) / heroes.length),
        dmg: avg(s => s.attack.damage), armor: avg(s => s.armor), hp: avg(s => s.maxHp), power: avg(s => s.power), gold: party.gold, trip: record.expeditions.length + 1, battles: record.battles.length };
    }
    const cleared = await simClearFloor(record);
    if (cleared !== 'stairs') return cleared;
    if (screen !== 'explore' || dungeon.depth === depth) { simProblem('stairs', `stairs at depth ${depth} did not lead down`); return 'error'; }
    if (SIM.stopAtDepth && dungeon.depth > SIM.stopAtDepth) return 'goal';
    // On a new floor: carry on only while healthy.
    if (simPartyHealth() < 0.55 || simFallen() > 0) { returnToTown('sim: home from the new floor'); return 'home'; }
  }
  return 'home';
}

/** Visit things on the floor nearest-first; fight the boss and take the stairs when ready. Returns 'stairs' | 'home' | 'wipe'. */
async function simClearFloor(record) {
  for (let guard = 0; guard < 80; guard++) {
    if (screen !== 'explore') return screen === 'town' ? 'wipe' : 'error';
    const health = simPartyHealth(), potions = party.items.potion + party.items.greater;
    const fountain = dungeon.entities.find(e => e.kind === 'fountain');
    if (health < 0.55 && fountain) { await simStepOnto(fountain.x, fountain.y, record); continue; }
    if ((health < 0.35 && potions < 2) || simFallen() >= 2) { returnToTown('sim: retreat'); return 'home'; }

    const near = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
    const wanted = dungeon.entities.filter(e => (e.kind === 'enemies' && !e.boss) || e.kind === 'chest' || e.kind === 'shrine' || e.kind === 'merchant' || e.kind === 'key' || e.kind === 'lever');
    wanted.sort((a, b) => near(a, explorer) - near(b, explorer));
    const target = wanted[0];
    // Walking about can set off a trap on the way.
    const traps = dungeon.entities.filter(e => e.kind === 'trap');
    if (traps.length && Math.random() < 0.18) {
      const trap = pick(traps);
      const r = await simStepOnto(trap.x, trap.y, record);
      if (r.outcome === 'wipe') return 'wipe';
      if (r.newFloor) return 'stairs';                        // a trapdoor drops the party a floor
      continue;
    }
    if (!target) break;
    if (target.kind === 'enemies') {
      const r = await simSettle(() => beginEncounter(target, false), record);
      if (r === 'wipe') return 'wipe';
      continue;
    }
    if (target.kind === 'shrine') {
      openOverlay(target);
      const prefer = simPartyHealth() < 0.7 ? ['vigor', 'ward', 'might'] : ['might', 'focus', 'ward', 'vigor', 'swift', 'fortune'];
      const choice = prefer.find(id => target.offer.includes(id)) || target.offer[0];
      if (!acceptBlessing(target, choice)) { simProblem('shrine', `could not accept ${choice}`); removeEntity(target); }
      continue;
    }
    if (target.kind === 'merchant') {
      openOverlay(target);
      target.stock.forEach((line, i) => { if ((line.kind === 'potion' && party.items.potion < 4) || (line.kind === 'gear' && activeHeroes().some(h => simGearGain(h, line.item) > 6) && party.gold > line.price + 60)) buyFromMerchant(target, i); });
      closeOverlay();
      removeEntity(target);
      for (const hero of activeHeroes()) { const i = party.stash.findIndex(id => simGearGain(hero, id) > 0.5); if (i >= 0) equipFromStash(hero, i); }
      continue;
    }
    if (target.kind === 'lever') { pullLever(target); removeEntity(target); continue; }
    const r = await simStepOnto(target.x, target.y, record);
    if (r.outcome === 'wipe') return 'wipe';
    if (r.newFloor) return 'stairs';
    if (dungeon.entities.includes(target)) removeEntity(target);       // whatever it was, it's been dealt with
    for (const hero of activeHeroes()) { const i = party.stash.findIndex(id => simGearGain(hero, id) > 0.5); if (i >= 0) equipFromStash(hero, i); }
  }
  // Everything else done: the boss, then the stairs.
  if (simPartyHealth() < 0.6 && party.items.potion + party.items.greater < 2) { returnToTown('sim: too hurt for the boss'); return 'home'; }
  const boss = dungeon.entities.find(e => e.kind === 'enemies' && e.boss);
  if (boss) {
    record.bossTries[dungeon.depth] = (record.bossTries[dungeon.depth] || 0) + 1;
    const depth = dungeon.depth, final = !!boss.final;
    const r = await simSettle(() => beginEncounter(boss, false), record);
    if (r === 'wipe') return 'wipe';
    record.bossKills[depth] = (record.bossKills[depth] || 0) + 1;
    if (final) {
      if (screen !== 'victory') simProblem('no-victory', `beat the final boss at depth ${depth} but the screen is ${screen}`);
      return 'final';
    }
  }
  const stairs = dungeon.entities.find(e => e.kind === 'stairs');
  if (!stairs) { simProblem('no-stairs', `depth ${dungeon.depth}${isFinalDepth(dungeon.depth) ? ' (final floor, but no final boss either)' : ''}`); return 'error'; }
  const r = await simStepOnto(stairs.x, stairs.y, record);
  return r.newFloor ? 'stairs' : 'error';
}

/** Play a whole campaign. Returns a record of how it went. */
/**
 * Play a whole campaign. `ascend` is how many times to Ascend after beating the Ember King
 * (0: stop at the first victory). Returns a record of how it went; record.climbs has one entry per climb.
 */
async function simCampaign({ lineup = CLASSIC_LINEUP, maxExpeditions = 80, goalDepth = FINAL_DEPTH, ascend: ascents = 0 } = {}) {
  party = createParty(lineup);
  refillOffers();
  goToTown();
  const record = { lineup, expeditions: [], battles: [], deepest: 0, reached: {}, bossTries: {}, bossKills: {}, wipesAt: {}, snapshots: {}, finished: false, climbs: [] };
  let wipesInARow = 0, climb = { ascension: 0, trips: 0, wipes: 0, battles: 0, won: false, finalTries: 0 };
  for (let n = 0; n < maxExpeditions; n++) {
    simTownVisit();
    if (!activeHeroes().some(h => h.hp > 0)) { simProblem('no-heroes', 'nobody can enter the dungeon'); break; }
    const deepest = Math.max(1, party.deepest);
    const startDepth = wipesInARow >= 2 ? Math.max(1, deepest - 1) : deepest;
    const before = record.battles.length;
    const ended = await simExpedition(record, startDepth);
    if (screen === 'explore') returnToTown('sim: done');
    if (screen === 'battle') { simProblem('left-in-battle', ended); goToTown(); }
    wipesInARow = ended === 'wipe' ? wipesInARow + 1 : 0;
    climb.trips++; climb.battles += record.battles.length - before;
    if (ended === 'wipe') { climb.wipes++; if (!climb.ascension) record.wipesAt[record.lastDepth] = (record.wipesAt[record.lastDepth] || 0) + 1; }
    if (record.battles.slice(before).some(b => b.boss === 'emberKing')) climb.finalTries++;
    if (!climb.ascension) for (let d = 1; d <= party.deepest; d++) if (!record.reached[d]) record.reached[d] = { expedition: n + 1, battles: record.battles.length, level: +(activeHeroes().reduce((s, h) => s + h.level, 0) / activeHeroes().length).toFixed(1), gold: party.gold };
    record.expeditions.push({ ascension: climb.ascension, start: startDepth, ended, deepest: party.deepest, battles: record.battles.length - before, gold: party.gold, levels: activeHeroes().map(h => h.level) });
    if (ended === 'final') {
      climb.won = true;
      record.climbs.push(climb);
      if (screen !== 'victory') simProblem('no-victory', `ended 'final' on screen ${screen}`);
      if (climb.ascension >= ascents) { record.finished = true; leaveVictory(); break; }
      ascend();
      if (party.deepest !== 0 || screen !== 'town' || party.ascension !== climb.ascension + 1) simProblem('ascend', `after ascending: deepest ${party.deepest}, screen ${screen}, ascension ${party.ascension}`);
      climb = { ascension: party.ascension, trips: 0, wipes: 0, battles: 0, won: false, finalTries: 0 };
      wipesInARow = 0;
      continue;
    }
    if (ended === 'goal' || party.deepest > goalDepth) { record.finished = true; break; }
  }
  if (!climb.won) record.climbs.push(climb);
  record.deepest = party.deepest;
  record.levels = activeHeroes().map(h => h.level);
  return record;
}
