'use strict';
/* =========================================================================
   23. COMPUTER PLAY
   The game's own player bot, in two parts:

   1. The AI (the sim* functions): how a sensible player fights a battle and
      spends a visit to town. The balance simulator in tools/sim plays with
      exactly these functions, so what you watch is what was tuned.
   2. Watch mode (Auto): from the main menu, a fresh random party plays the
      whole game on screen, at normal pace, with every animation: town, the
      dungeon walked step by step, battles click by click. It never touches
      your saved game, and anything odd it notices is counted and logged to
      the browser console.
   ========================================================================= */

const SIM = {
  problems: [],
  trial: false,            // true while trying a plan on a copy (no tracking, no checks)
  maxRounds: 60,           // a battle this long counts as a stalemate (and a problem)
  perkPolicy: 'random',    // 'random' | 'first' | 'second'
  policy: 'smart',         // 'smart' plays carefully; 'naive' charges the nearest enemy and never drinks potions (a careless player)
  battle: null,            // tracking for the battle in progress (simulator only)
  log: null,               // when an array, battles are summarised into it (simulator only)
  beat: null,              // when set, awaited before each click so a watcher can follow along
  onProblem: null,         // when set, called with each new problem
};

function simProblem(kind, detail) {
  if (SIM.problems.length >= 300) return;
  const problem = { kind, detail: String(detail).slice(0, 2500) };
  SIM.problems.push(problem);
  if (SIM.onProblem) SIM.onProblem(problem);
}

/* ---- copying a battle for trials ---- */

const SIM_SHARED_KEYS = new Set(['def', 'encounter']);      // rule tables and the encounter are shared, never copied
function simClone(value, memo = new Map()) {
  if (value === null || typeof value !== 'object') return value;
  if (memo.has(value)) return memo.get(value);
  let out;
  if (Array.isArray(value)) { out = []; memo.set(value, out); for (const v of value) out.push(simClone(v, memo)); return out; }
  if (value instanceof Set) { out = new Set(); memo.set(value, out); for (const v of value) out.add(simClone(v, memo)); return out; }
  if (value instanceof Map) { out = new Map(); memo.set(value, out); for (const [k, v] of value) out.set(k, simClone(v, memo)); return out; }
  out = {}; memo.set(value, out);
  for (const key of Object.keys(value)) out[key] = SIM_SHARED_KEYS.has(key) ? value[key] : simClone(value[key], memo);
  return out;
}

/* ---- judging a position ---- */

/** How dangerous an enemy is, so killing a shaman or boss counts for more than a goblin. */
function simThreat(u) {
  return 1 + u.stats.attack.damage / 4 + (u.def.boss ? 1.5 : 0) + (u.def.ai === 'support' ? 0.8 : 0) + (u.def.ai === 'ranged' ? 0.3 : 0);
}

/** Score the whole board from the heroes' side: damage and kills are good, hero wounds and deaths bad. */
function simValue() {
  let v = 0;
  const enemiesAlive = [];
  for (const u of battle.units) {
    if (u.team === 'enemy') {
      const t = simThreat(u);
      if (u.dead) { v += t * (u.maxHp + 8); continue; }
      enemiesAlive.push(u);
      v += t * (u.maxHp - u.hp);
      if (u.rootedTurns > 0) v += 2 * t;
      if (u.poison) v += u.poison.damage * u.poison.turns * 0.7 * t;
    } else {
      if (u.dead) { v -= 2.2 * u.maxHp + 30; continue; }
      const missing = u.maxHp - u.hp;
      v -= missing * (1.2 + missing / u.maxHp);
      if (u.poison) v -= u.poison.damage * u.poison.turns;
    }
  }
  for (const trap of battle.traps) {
    const near = enemiesAlive.some(e => Hex.distance(e, trap) <= e.stats.move);
    v += trap.damage * (near ? 0.9 : 0.3);
  }
  for (const fire of battle.fires) {
    const u = unitAt(fire);
    if (u) v += u.team === 'enemy' ? 3 * simThreat(u) : -4;
  }
  if (battle.slamWarning) for (const c of battle.slamWarning) { const u = unitAt(c); if (u && u.team === 'hero') v -= 12; }
  if (!enemiesAlive.length) v += 200;
  return v;
}

/** Where to end a turn: out of reach if fragile, within range of something to hit, off the fire. */
function simPosition(actor, cell, ignore = null) {
  const enemies = livingUnits('enemy').filter(e => !ignore || !ignore.has(e.id));
  if (!enemies.length) return 0;
  if (SIM.policy === 'naive') return -Math.min(...enemies.map(e => Hex.distance(e, cell))) * 0.8;   // just charge
  let incoming = 0, nearest = Infinity, walk = Infinity;
  for (const e of enemies) {
    const d = Hex.distance(e, cell);
    nearest = Math.min(nearest, d);
    const field = SIM.fields && SIM.fields.get(e.id);
    walk = Math.min(walk, field ? field[cell.r][cell.c] : d);
    const reach = (e.rootedTurns > 0 ? 0 : e.stats.move) + e.stats.attack.maxRange;
    if (d <= reach) incoming += Math.max(1, e.stats.attack.damage - actor.stats.armor) * (d <= e.stats.attack.maxRange ? 1 : 0.75);
  }
  incoming *= Math.min(1, 1.6 / Math.max(1, livingUnits('hero').length) + 0.25);    // each enemy picks one victim
  let score = -incoming * 0.6;
  if (incoming >= actor.hp) score -= 15;
  const range = actor.stats.attack.maxRange;
  // Close in, and press harder the longer the fight drags on (a lone healer hiding behind lava must not stall it).
  const urgency = 1 + Math.max(0, battle.round - 6) * 0.6;
  // Walking distance, not straight-line: an archer behind water and walls must be walked around.
  const gap = Number.isFinite(walk) ? Math.max(nearest, walk) : nearest;
  if (gap > range) score -= (gap - range) * 0.8 * urgency;
  if (actor.stats.attack.minRange > 1 && nearest === 1) score -= 3;
  if (battle.fires.some(f => Hex.same(f, cell)) || tileAt(cell) === TILE.LAVA) score -= 6;
  if (battle.slamWarning && battle.slamWarning.some(c => Hex.same(c, cell))) score -= 12;
  return score;
}

/* ---- what a hero could do from a hex ---- */

const SIM_SELF_SKILLS = ['whirlwind', 'song', 'secondWind'];
const SIM_PUSH_SKILLS = ['shieldBash', 'shove'];
const SIM_GROUND_SKILLS = ['fireball', 'entangle'];

function simAbilityCells(user, id) {
  const enemies = livingUnits('enemy');
  if (SIM_SELF_SKILLS.includes(id)) return [{ c: user.c, r: user.r }];
  if (id === 'spikeTrap') return Hex.all.filter(c => enemies.some(e => Hex.distance(e, c) <= 2));
  if (SIM_GROUND_SKILLS.includes(id)) return Hex.all.filter(c => enemies.some(e => Hex.distance(e, c) <= 1));
  if (id === 'mend') return livingUnits('hero').map(u => ({ c: u.c, r: u.r }));
  return enemies.map(u => ({ c: u.c, r: u.r }));
}

/** Every action open to `actor` where it stands now. Each says whether its outcome depends on where the actor stands. */
function simActions(actor) {
  const out = [];
  if (battle.hasActed) return out;
  for (const e of livingUnits('enemy')) {
    if (canAttack(actor, e)) out.push({ kind: 'attack', target: { c: e.c, r: e.r }, posDependent: actor.stats.attack.maxRange <= 1 });
  }
  const tryAbility = (kind, id, ability) => {
    for (const cell of simAbilityCells(actor, id)) {
      if (!ability.canTarget(actor, cell)) continue;
      out.push({ kind, target: cell, posDependent: SIM_SELF_SKILLS.includes(id) || SIM_PUSH_SKILLS.includes(id) || id === 'volley' });
    }
  };
  if (actor.cooldown <= 0) tryAbility('skill', actor.def.skill, SKILLS[actor.def.skill]);
  if (actor.stats.talent && actor.talentCooldown <= 0) tryAbility('talent', actor.stats.talent, TALENTS[actor.stats.talent]);
  if (potionCount() > 0 && SIM.policy !== 'naive') {
    for (const ally of livingUnits('hero')) {
      if (ally.hp <= ally.maxHp * 0.5 && canUsePotionOn(actor, ally)) out.push({ kind: 'item', target: { c: ally.c, r: ally.r }, posDependent: false });
    }
  }
  return out;
}

/**
 * Play one action on a copy of the battle with the actor standing on `cell`; return the score and who died.
 * The copy plays headless (instant, silent), so trials never show on screen even while someone is watching.
 */
async function simTry(actorId, cell, action) {
  const real = battle, realItems = party ? { ...party.items } : null, wasHeadless = CONFIG.headless;
  battle = simClone(real);
  SIM.trial = true;
  CONFIG.headless = true;
  try {
    const actor = battle.units.find(u => u.id === actorId);
    placeUnit(actor, cell);
    const aliveBefore = new Set(livingUnits('enemy').map(u => u.id));
    let cost = 0;
    if (action.kind === 'attack') await basicAttack(actor, unitAt(action.target));
    else if (action.kind === 'skill') { await SKILLS[actor.def.skill].perform(actor, action.target); cost = 1.5; }
    else if (action.kind === 'talent') { await TALENTS[actor.stats.talent].perform(actor, action.target); cost = 1.5; }
    else if (action.kind === 'item') {
      const target = unitAt(action.target), kind = choosePotion(target);
      target.hp = Math.min(target.maxHp, target.hp + CONSUMABLES[kind].heal);
      cost = kind === 'greater' ? 10 : 5;
    }
    const killed = new Set([...aliveBefore].filter(id => !livingUnits('enemy').some(u => u.id === id)));
    return { value: simValue() - cost, killed, actorHp: actor.hp, actorDead: actor.dead };
  } catch (error) {
    simProblem('trial-error', `${action.kind} ${JSON.stringify(action.target)}: ${error && error.stack}`);
    return { value: -Infinity, killed: new Set() };
  } finally {
    battle = real;
    SIM.trial = false;
    CONFIG.headless = wasHeadless;
    if (realItems) party.items = realItems;
  }
}

/** Choose and play the active hero's whole turn. */
async function simHeroTurn() {
  const actor = battle.active, home = { c: actor.c, r: actor.r };
  const cells = [home];
  if (!battle.hasMoved && !actor.stuck) {
    for (const node of reachableFrom(actor, battle.movesLeft).values()) if (!Hex.same(node.cell, actor) && canStandOn(actor, node.cell)) cells.push(node.cell);
  }
  SIM.fields = new Map(livingUnits('enemy').map(e => [e.id, distanceField(e)]));
  const base = simValue();
  let best = { score: base + simPosition(actor, home), cell: home };
  const consider = plan => { if (plan.score > best.score) best = plan; };
  const cache = new Map();

  for (const cell of cells) {
    const from = { c: actor.c, r: actor.r };
    placeUnit(actor, cell);
    const actions = simActions(actor);
    placeUnit(actor, from);
    consider({ score: base + simPosition(actor, cell), cell });
    for (const action of actions) {
      const key = `${action.kind}:${Hex.key(action.target)}${action.posDependent ? '@' + Hex.key(cell) : ''}`;
      let result = cache.get(key);
      if (!result) { result = await simTry(actor.id, cell, action); cache.set(key, result); }
      if (result.actorDead) continue;
      consider({ score: result.value + simPosition(actor, cell, result.killed), cell, action });
      // Act from where we stand, then use the movement to step somewhere safer.
      if (Hex.same(cell, home) && cells.length > 1) {
        let after = null, afterScore = -Infinity;
        for (const c of cells) { const s = simPosition(actor, c, result.killed); if (s > afterScore) { afterScore = s; after = c; } }
        consider({ score: result.value + afterScore + 0.01, cell: home, action, after });
      }
    }
  }
  if (SIM.battle && battle.round > SIM.maxRounds - 6) {
    SIM.battle.log.push(`[bot] ${actor.name} hp ${actor.hp} stuck ${!!actor.stuck} acted ${battle.hasActed} cd ${actor.cooldown}: ${cells.length} cells, plan ${best.action ? best.action.kind + '@' + Hex.key(best.action.target) : 'none'} move ${Hex.key(best.cell)} score ${best.score.toFixed(1)} base ${base.toFixed(1)}; problems so far ${SIM.problems.length}`);
  }
  await simPlay(actor, best);
}

/** Which turn it is: the same hero can have two turns in a row (the last hero standing), so the unit alone is not enough. */
const simTurnToken = () => `${battle.round}:${battle.turnIndex}`;
const simStillMyTurn = (actor, token) => heroInControl() && battle.active === actor && simTurnToken() === token;

/** Make sure the game agrees the click is legal, then click (after a beat, when someone is watching). */
async function simClick(actor, command, cell, token) {
  if (!simStillMyTurn(actor, token)) return false;
  setCommand(command);
  if (battle.command !== command) { battle.command = command; refreshHighlights(); }
  if (!battle.highlights.targets.has(Hex.key(cell))) {
    simProblem('illegal-plan', `${actor.name} (${actor.type}) wanted ${command} at ${Hex.key(cell)} but the game does not offer it`);
    return false;
  }
  if (SIM.beat) {
    battle.hover = cell;                                     // show the choice before making it
    await SIM.beat();
    if (!simStillMyTurn(actor, token)) return false;
  }
  await handleBoardClick(cell);
  return true;
}

async function simPlay(actor, plan) {
  const token = simTurnToken();
  if (!Hex.same(plan.cell, actor)) await simClick(actor, 'move', plan.cell, token);
  if (plan.action) await simClick(actor, plan.action.kind, plan.action.target, token);
  if (plan.after && !Hex.same(plan.after, actor) && simStillMyTurn(actor, token) && !battle.hasMoved) await simClick(actor, 'move', plan.after, token);
  if (simStillMyTurn(actor, token)) { if (SIM.beat) await SIM.beat(); if (simStillMyTurn(actor, token)) await endHeroTurn(); }
}

/* ---- invariants: things that must always hold on the board ---- */

function simCheckBoard(where) {
  const cells = new Map();
  for (const u of battle.units) {
    if (!Number.isFinite(u.hp) || !Number.isFinite(u.maxHp)) simProblem('bad-hp', `${where}: ${u.name} hp ${u.hp}/${u.maxHp}`);
    if (u.dead) continue;
    if (u.hp <= 0) simProblem('alive-at-zero', `${where}: ${u.name} has ${u.hp} HP but is not dead`);
    if (u.hp > u.maxHp) simProblem('overhealed', `${where}: ${u.name} ${u.hp}/${u.maxHp}`);
    if (!Hex.inBounds(u)) { simProblem('off-board', `${where}: ${u.name} at ${u.c},${u.r}`); continue; }
    if (!u.def.phasing && !walkable(tileAt(u))) simProblem('in-wall', `${where}: ${u.name} stands on tile ${tileAt(u)}`);
    const key = Hex.key(u);
    if (cells.has(key) && !u.def.phasing && !cells.get(key).def.phasing) simProblem('stacked', `${where}: ${u.name} and ${cells.get(key).name} share ${key}`);
    cells.set(key, u);
  }
}

/* ---- town ---- */

/** How much better a hero gets from a piece of gear (rough, but consistent). */
function simGearGain(hero, id) {
  if (!canEquip(hero, id)) return -Infinity;
  const slot = itemOf(id).slot, old = hero.equipment[slot];
  const a = heroStats(hero);
  hero.equipment[slot] = id;
  const b = heroStats(hero);
  hero.equipment[slot] = old;
  return (b.attack.damage - a.attack.damage) * 3 + (b.power - a.power) * 2 + (b.maxHp - a.maxHp) * 0.6 + (b.armor - a.armor) * 5
    + (b.move - a.move) * 3 + (b.initiative - a.initiative) * 0.3 + (b.attack.maxRange - a.attack.maxRange) * 2.5
    + (b.leech - a.leech) * 1.5 + (b.thorns - a.thorns) + (b.blazing - a.blazing) * 2.5;
}

function simPickPerks(hero) {
  let picked = 0;
  for (let level = pendingPerk(hero); level; level = pendingPerk(hero)) {
    const options = perkOptions(hero, level);
    const choice = SIM.perkPolicy === 'first' ? options[0] : SIM.perkPolicy === 'second' ? options[1] : pick(options);
    if (!choosePerk(hero, level, choice)) { simProblem('perk', `${hero.name} could not take ${choice} at ${level}`); break; }
    picked++;
  }
  return picked;
}

/** Equip the best upgrade waiting in the inventory for each hero; returns a note of what changed. */
function simEquipFromStash() {
  const done = [];
  for (const hero of activeHeroes()) {
    for (let again = true; again;) {
      again = false;
      let bestIndex = -1, bestGain = 0.5;
      party.stash.forEach((id, i) => { const g = simGearGain(hero, id); if (g > bestGain) { bestGain = g; bestIndex = i; } });
      const id = party.stash[bestIndex];
      if (bestIndex >= 0 && equipFromStash(hero, bestIndex)) { again = true; done.push(`${hero.name}: ${itemTitle(id)}`); }
    }
  }
  return done;
}

const simPlural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const SIM_GEAR_SHOP = { weapon: 'forge', armor: 'armory', shield: 'armory', trinket: 'emporium' };

/**
 * Everything a sensible player does between expeditions, in order. Each step returns a short note of
 * what it did (or nothing), and the building it happened in, so watch mode can show it.
 */
const SIM_TOWN_STEPS = [
  () => {
    let n = 0, gold = 0;
    for (let i = party.quests.length - 1; i >= 0; i--) if (questDone(party.quests[i])) { const q = claimQuest(i); if (q) { n++; gold += q.reward; } }
    return n && { at: 'guild', note: `Claimed ${simPlural(n, 'bounty').replace('bountys', 'bounties')} for ${gold} gold.` };
  },
  () => {
    const raised = [];
    for (const hero of activeHeroes()) if (hero.hp <= 0 && party.gold >= resurrectCost(hero)) { party.gold -= resurrectCost(hero); hero.hp = hero.maxHp; raised.push(hero.name); }
    return raised.length && { at: 'temple', note: `Raised ${raised.join(', ')} from the dead.` };
  },
  () => {
    const living = rosterHeroes().filter(h => h.hp > 0);
    if (!living.some(h => h.hp < h.maxHp)) return null;
    if (party.gold >= innCost()) { party.gold -= innCost(); for (const h of living) h.hp = h.maxHp; return { at: 'inn', note: 'Rested at the inn: everyone is back to full health.' }; }
    for (const h of living) h.hp = Math.min(h.maxHp, h.hp + Math.ceil(h.maxHp * STABLE_HEAL) * 2);     // a couple of nights in the stables
    return { at: 'inn', note: 'Too poor for a room: two nights in the stables.' };
  },
  () => {
    // Training first: levels are the best value.
    const trained = [];
    let perks = 0;
    for (let again = true; again;) {
      again = false;
      for (const hero of activeHeroes()) if (canTrain(hero) && trainHero(hero)) { again = true; trained.push(hero); perks += simPickPerks(hero); }
    }
    for (const hero of activeHeroes()) perks += simPickPerks(hero);
    const names = [...new Set(trained)].map(h => `${h.name} (Lv ${h.level})`);
    return (names.length || perks) && { at: 'training', note: `${names.length ? `Trained ${names.join(', ')}.` : ''}${perks ? ` Picked ${simPlural(perks, 'perk')}.` : ''}`.trim() };
  },
  () => {
    // Equip anything better from the inventory, then sell what nobody wants.
    const equipped = simEquipFromStash();
    const before = party.gold;
    let sold = 0;
    for (let i = party.stash.length - 1; i >= 0; i--) {
      if (!activeHeroes().some(h => simGearGain(h, party.stash[i]) > 0.5)) { sellFromStash(i); sold++; }
    }
    const notes = [equipped.length && `Equipped ${equipped.join('; ')}.`, sold && `Sold ${simPlural(sold, 'unwanted item')} for ${party.gold - before} gold.`].filter(Boolean);
    return notes.length && { at: null, note: notes.join(' ') };
  },
  () => {
    // Supplies before shopping for gear.
    const bought = simBuySupplies([['potion', 3], ['recall', 1]]);
    return bought && { at: 'emporium', note: `Bought ${bought}.` };
  },
  () => {
    // Shop: the biggest upgrade per gold, while keeping a little in reserve.
    const bought = [];
    let at = null;
    for (let again = true; again;) {
      again = false;
      let best = null;
      for (const hero of activeHeroes()) {
        for (const [id, item] of Object.entries(ITEMS)) {
          if (!item.price || item.price > party.gold - 30) continue;
          const gain = simGearGain(hero, id);
          if (gain <= 1) continue;
          const value = gain / item.price;
          if (!best || value > best.value) best = { hero, id, value };
        }
      }
      if (best && buyEquipment(best.hero, best.id)) { again = true; bought.push(`${itemTitle(best.id)} for ${best.hero.name}`); at = at || SIM_GEAR_SHOP[itemOf(best.id).slot] || 'forge'; }
    }
    return bought.length && { at, note: `Bought ${bought.join(', ')}.` };
  },
  () => {
    const bought = simBuySupplies([['potion', 5], ['greater', 1]]);
    return bought && { at: 'emporium', note: `Bought ${bought}.` };
  },
  () => {
    if (party.buffs.wellFed || party.gold < 60) return null;
    party.gold -= 15; party.buffs.wellFed = true; refreshAllHeroes();
    return { at: 'inn', note: 'Hearty stew all round: +4 max HP this trip.' };
  },
  () => {
    if (party.buffs.blessed || party.gold < 150) return null;
    party.gold -= 40; party.buffs.blessed = true; refreshAllHeroes();
    return { at: 'temple', note: 'Blessed at the temple: +1 armour this trip.' };
  },
  () => {
    let n = 0;
    while (party.quests.length < 3 && party.offers.length) { acceptQuest(0); n++; }
    for (const hero of activeHeroes()) if (hero.hp > 0) hero.hp = Math.min(hero.hp, hero.maxHp);
    return n && { at: 'guild', note: `Took ${n === 1 ? 'a new bounty' : `${n} new bounties`}.` };
  },
];

/** Buy consumables up to the amounts given, keeping 10 gold back. Returns a note, or '' if nothing was bought. */
function simBuySupplies(wants) {
  const got = [];
  for (const [kind, keep] of wants) {
    let n = 0;
    while (party.items[kind] < keep && party.gold >= CONSUMABLES[kind].price + 10) { party.gold -= CONSUMABLES[kind].price; party.items[kind]++; n++; }
    if (n) got.push(`${n} × ${CONSUMABLES[kind].name}`);
  }
  return got.join(', ');
}

function simTownVisit() {
  for (const step of SIM_TOWN_STEPS) step();
}

const simPartyHealth = () => {
  const heroes = activeHeroes();
  return heroes.reduce((s, h) => s + Math.max(0, h.hp), 0) / Math.max(1, heroes.reduce((s, h) => s + h.maxHp, 0));
};
const simFallen = () => activeHeroes().filter(h => h.hp <= 0).length;

/* =========================================================================
   WATCH MODE
   ========================================================================= */

const AUTO_STOP = { stopped: true };

const Auto = {
  on: false,
  gen: 0,                  // bumped on start and stop, so a stopped run's waits end it
  speed: 1,
  status: '',
  saved: null,             // the player's own party, put back on stop
  stats: null,
  floor: null,             // the dungeon floor last seen (to notice arriving on a new one)
  target: null,
  tries: 0,
  lastSpot: null,
  skip: new Set(),         // things on this floor the bot gave up trying to reach
  used: new Set(),         // merchants already visited on this floor
  leaving: false,
  progress: { key: '', since: 0 },

  start() {
    if (this.on) return;
    this.saved = { party };
    this.on = true;
    this.gen++;
    this.speed = 1;
    const lineup = shuffled(CLASS_ORDER).slice(0, 4);
    party = createParty(lineup);
    refillOffers();
    this.stats = { trips: 0, wipes: 0, wins: 0, victories: 0, lineup, problemsAtStart: SIM.problems.length };
    this.resetFloor();
    this.floor = null;
    this.leaving = false;
    this.wipesInARow = 0;
    SIM.beat = () => this.wait(380);
    SIM.onProblem = problem => {
      console.warn(`[Computer play] ${problem.kind}: ${problem.detail}`);
      reportProblem(new Error(`${problem.kind}: ${problem.detail.slice(0, 60)}`), 'computer play');
    };
    goToTown(`The computer takes over: ${lineup.map(t => UNIT_TYPES[t].name).join(', ')}.`);
    console.info(`[Computer play] started with ${lineup.join(', ')}. Problems it notices are logged here.`);
    this.loop(this.gen);
  },

  stop() {
    if (!this.on) return;
    this.on = false;
    this.gen++;
    SIM.beat = null;
    SIM.onProblem = null;
    if (battle && !battle.outcome) battle.outcome = 'stopped';          // let any animation in flight run out harmlessly
    Fx.reset();
    dungeon = null;
    explorer = null;
    town.open = null;
    party = this.saved ? this.saved.party : null;
    this.saved = null;
    screen = 'menu';
    const found = SIM.problems.length - this.stats.problemsAtStart;
    console.info(`[Computer play] stopped after ${this.stats.trips} trips, ${this.stats.wipes} wipes, ${this.stats.victories} victories; ${found} problem(s) noticed.`);
  },

  /** Wait (sped up by the speed setting); a stopped run ends here. */
  async wait(ms) {
    const gen = this.gen;
    await new Promise(resolve => setTimeout(resolve, ms / this.speed));
    if (gen !== this.gen) throw AUTO_STOP;
  },
  async nextFrame() {
    const gen = this.gen;
    await new Promise(resolve => (document.hidden ? setTimeout(resolve, 100) : requestAnimationFrame(resolve)));
    if (gen !== this.gen) throw AUTO_STOP;
  },
  async until(test, ms = 15000) {
    for (const end = performance.now() + ms; !test();) {
      if (performance.now() > end) return false;
      await this.nextFrame();
    }
    return true;
  },

  async loop(gen) {
    while (gen === this.gen) {
      try {
        this.watchProgress();
        if (screen === 'battle') await this.battleTick();
        else if (screen === 'explore') await this.exploreTick();
        else if (screen === 'town') await this.townVisit();
        else if (screen === 'victory') await this.victory();
        else { this.stop(); return; }
        await this.nextFrame();
      } catch (error) {
        if (error === AUTO_STOP || gen !== this.gen) return;
        simProblem('watch-error', `${screen}: ${error && error.stack || error}`);
        try { await this.wait(1000); } catch (e) { return; }
      }
    }
  },

  /** Nothing has changed for a long time: note it and get going again. */
  watchProgress() {
    const now = performance.now();
    const key = [screen, explorer && `${explorer.x},${explorer.y}`, dungeon && dungeon.depth, battle && !battle.outcome && `${battle.round}:${battle.turnIndex}:${battle.units.map(u => u.hp).join('.')}`].join('|');
    if (key !== this.progress.key) { this.progress = { key, since: now }; return; }
    if (now - this.progress.since < 40000) return;
    this.progress.since = now;
    simProblem('watch-stalled', `nothing changed for 40 s on ${key}`);
    if (screen === 'explore') { this.status = 'Stuck: heading home'; returnToTown('The computer got stuck and walked home.'); }
    else if (screen === 'battle' && battle && !battle.outcome) rescueBattle(new Error('computer play stalled'));
  },

  resetFloor() {
    this.skip = new Set(); this.used = new Set(); this.target = null; this.tries = 0; this.lastSpot = null; this.searching = false; this.retried = false;
  },

  /* ---- battle ---- */

  async battleTick() {
    if (battle.outcome) {
      if (battle.outcome === 'stopped') return;
      this.status = battle.outcome === 'win' ? 'Victory!' : 'The party has fallen…';
      if (!(await this.until(() => performance.now() >= battle.outcomeShownAt))) return;
      await this.wait(1600);
      if (screen !== 'battle') return;
      if (battle.context !== 'dungeon') { this.stop(); return; }
      if (battle.outcome === 'win') {
        this.stats.wins++;
        this.wipesInARow = 0;
        try { returnFromBattle(); } catch (error) {
          simProblem('after-battle', error && error.stack);
          if (battle.encounter.group) removeEntity(battle.encounter.group);
          if (explorer) { explorer.transition = null; explorer.anim = null; }
          screen = dungeon ? 'explore' : 'town';
        }
      } else {
        this.stats.wipes++;
        this.wipesInARow++;
        try { rescueParty(); } catch (error) { simProblem('rescue', error && error.stack); goToTown(); }
      }
      return;
    }
    if (!heroInControl()) { this.status = battle.active && battle.active.team === 'enemy' ? `${battle.active.name}'s turn` : 'Fighting'; return; }
    const hero = battle.active;
    this.status = `${hero.name} is thinking…`;
    await this.nextFrame();                                  // let the status show before the (brief) thinking
    if (!heroInControl() || battle.active !== hero) return;
    this.status = `${hero.name}'s turn`;
    if (battle.round > SIM.maxRounds) simProblem('stalemate', `${battle.encounter.label}: past round ${SIM.maxRounds}`);
    await simHeroTurn();
    if (battle && !battle.outcome) simCheckBoard(`watch: ${battle.encounter.label}`);
  },

  /* ---- town ---- */

  async townVisit() {
    this.status = 'Back in Emberfall';
    town.open = null;
    await this.wait(1500);
    for (const step of SIM_TOWN_STEPS) {
      const done = step();
      if (!done) continue;
      this.status = done.note;
      if (done.at) openFacility(done.at); else town.open = null;
      townToast(done.note);
      await this.wait(1700);
    }
    town.open = null;
    if (!activeHeroes().some(h => h.hp > 0)) { simProblem('no-heroes', 'nobody can enter the dungeon'); this.stop(); return; }
    const deepest = Math.max(1, party.deepest);
    const depth = this.wipesInARow >= 2 ? Math.max(1, deepest - 1) : deepest;
    this.status = `Setting off for depth ${depth}`;
    openFacility('gate');
    await this.wait(1400);
    this.stats.trips++;
    this.leaving = false;
    this.floor = null;
    enterDungeon(depth);
    if (screen !== 'explore') { simProblem('enter', `could not enter depth ${depth}`); this.stop(); }
  },

  async victory() {
    this.stats.victories++;
    this.status = 'The Ember King is dead! Ascending in a moment…';
    await this.wait(6000);
    if (screen !== 'victory') return;
    this.wipesInARow = 0;
    ascend();
  },

  /* ---- the dungeon ---- */

  /** Can the party walk through (x, y) on its way somewhere? */
  passable(x, y) {
    if (!inMap(x, y)) return false;
    const tile = dungeon.grid[y][x], key = cellKey({ x, y });
    if (tile === MAP.FLOOR || tile === MAP.DOOR) return true;
    if (tile === MAP.LOCKED) { const door = dungeon.doors.get(key); return dungeon.keys.has((door && door.color) || 'gold'); }
    if (tile === MAP.SECRET) return this.searching || dungeon.spotted.has(key);     // stuck: push on every wall that might give
    return false;
  },

  /** Walking distances from the party, and the first step towards each cell. */
  routes(goals) {
    const size = DUNGEON.size, first = new Map(), dist = new Map();
    const blocked = new Set(dungeon.entities.filter(e => BLOCKING.includes(e.kind) || e.kind === 'enemies').map(e => cellKey(e)));
    const goalKeys = new Set(goals.map(e => cellKey(e)));
    const start = cellKey(explorer);
    dist.set(start, 0);
    const queue = [[explorer.x, explorer.y]];
    while (queue.length) {
      const [x, y] = queue.shift(), k = y * size + x;
      if (k !== start && blocked.has(k)) continue;          // reach things that block, but never walk through them
      for (const [dx, dy] of STEP) {
        const nx = x + dx, ny = y + dy, nk = ny * size + nx;
        if (dist.has(nk) || !this.passable(nx, ny)) continue;
        if (blocked.has(nk) && !goalKeys.has(nk)) continue;
        dist.set(nk, dist.get(k) + 1);
        first.set(nk, k === start ? { x: nx, y: ny } : first.get(k));
        queue.push([nx, ny]);
      }
    }
    return { dist, first };
  },

  /** What the party wants to do next on this floor. */
  chooseTarget() {
    const health = simPartyHealth(), potions = party.items.potion + party.items.greater;
    const ents = dungeon.entities.filter(e => !this.skip.has(e));
    const fountain = ents.find(e => e.kind === 'fountain');
    const exit = ents.find(e => e.kind === 'exit');
    if (this.leaving) return { entity: exit, why: 'Heading home to rest' };
    if (health < 0.55 && fountain) return { entity: fountain, why: 'Hurt: making for the healing fountain', fallback: true };
    if ((health < 0.35 && potions < 2) || simFallen() >= 2) return { leave: 'Badly hurt: going home' };
    const wanted = ents.filter(e => (e.kind === 'enemies' && !e.boss) || e.kind === 'chest' || e.kind === 'key' || e.kind === 'shrine'
      || (e.kind === 'merchant' && !this.used.has(e)) || (e.kind === 'lever' && !e.pulled));
    if (wanted.length) return { list: wanted, fallback: true };
    if (health < 0.6 && potions < 2) return { leave: 'Too hurt to face the boss: going home' };
    const boss = ents.find(e => e.kind === 'enemies' && e.boss);
    if (boss) return { entity: boss, why: `Taking on the ${UNIT_TYPES[boss.bossType || 'ogre'].name}` };
    const stairs = ents.find(e => e.kind === 'stairs');
    if (stairs) return { entity: stairs, why: 'Taking the stairs down' };
    return { leave: 'Nothing left to do here: going home' };
  },

  describe(e) {
    if (e.kind === 'enemies') return e.boss ? 'the boss' : `a fight with ${groupName(e)}`;
    return { chest: 'a chest', key: 'a key', shrine: 'a shrine', merchant: 'the merchant',
      lever: 'a lever', fountain: 'the fountain', stairs: 'the stairs', exit: 'the ladder home' }[e.kind] || e.kind;
  },

  goHome(why) {
    this.status = why;
    this.leaving = true;
    if (onLadder()) { leaveDungeon(); return true; }
    if (party.items.recall > 0) { leaveDungeon(); return true; }
    return false;                                           // no scroll: walk back to the ladder
  },

  async exploreTick() {
    if (explorer.transition || explorer.anim || [...dungeon.doors.values()].some(d => d.opening)) return;
    if (dungeon.overlay) { await this.useOverlay(dungeon.overlay); return; }
    if (this.floor !== dungeon) {
      const newFloor = !!this.floor;
      this.floor = dungeon;
      this.resetFloor();
      await this.wait(1200);
      if (newFloor && (simPartyHealth() < 0.55 || simFallen() > 0)) { this.goHome('Arrived hurt: going home before exploring'); return; }
    }
    const plan = this.chooseTarget();
    if (plan.leave && this.goHome(plan.leave)) return;
    const goals = plan.list || [plan.entity || dungeon.entities.find(e => e.kind === 'exit')].filter(Boolean);
    const { dist, first } = this.routes(goals);
    const reachable = goals.filter(e => dist.has(cellKey(e))).sort((a, b) => dist.get(cellKey(a)) - dist.get(cellKey(b)));
    let target = reachable[0];
    if (!target && plan.fallback) {                         // nothing reachable on the list: carry on with the boss or stairs
      for (const e of goals) this.skip.add(e);
      return;
    }
    if (!target && !this.searching) {                     // stuck: look for hidden passages, like a player feeling along the walls
      this.searching = true;
      this.status = 'Searching the walls for a hidden way on';
      return;
    }
    if (!target && !this.retried && this.skip.size) {     // and try again what was given up on
      this.retried = true;
      this.skip.clear();
      return;
    }
    if (!target) {
      const what = goals[0] ? this.describe(goals[0]) : 'anything';
      const left = dungeon.entities.filter(e => ['key', 'lever', 'chest', 'enemies'].includes(e.kind)).map(e => `${e.kind}${e.color ? ' ' + e.color : ''}${e.pulled ? ' (pulled)' : ''}@${e.x},${e.y}`);
      console.warn('[Computer play] stuck floor', { depth: dungeon.depth, at: [explorer.x, explorer.y], keys: [...dungeon.keys], left, grid: dungeon.grid.map(r => r.join('')).join('
') });
      simProblem('watch-no-path', `depth ${dungeon.depth}: no way to reach ${what} from ${explorer.x},${explorer.y}; keys held: ${[...dungeon.keys].join(', ') || 'none'}; still on the floor: ${left.join(', ') || 'nothing'}`);
      this.status = `Can't find a way to ${what}: heading home`;
      returnToTown('The computer could not find a way on and climbed home.');
      return;
    }
    if (target !== this.target) { this.target = target; this.tries = 0; }
    this.status = plan.why || `Heading for ${this.describe(target)}`;
    if (plan.leave) this.status = plan.leave;

    if (target.kind === 'exit' && explorer.x === target.x && explorer.y === target.y) { leaveDungeon(); return; }
    const next = first.get(cellKey(target));
    if (!next) return;
    const spot = `${explorer.x},${explorer.y},${explorer.dir}`;
    this.tries = spot === this.lastSpot ? this.tries + 1 : 0;
    this.lastSpot = spot;
    if (this.tries > 8) {
      simProblem('watch-blocked', `depth ${dungeon.depth}: stuck at ${explorer.x},${explorer.y} trying to reach ${this.describe(target)} at ${target.x},${target.y}`);
      this.skip.add(target);
      return;
    }
    await this.stepTo(next);
  },

  /** Turn to face the next cell, then step (or bump) into it. */
  async stepTo(next) {
    const want = STEP.findIndex(([dx, dy]) => explorer.x + dx === next.x && explorer.y + dy === next.y);
    if (want < 0) return;
    const turn = (want - explorer.dir + 4) % 4;
    if (turn) {
      exploreCommand(turn === 3 ? 'left' : 'right');
      await this.until(() => screen !== 'explore' || !explorer.anim);
      return;                                               // look again after each turn: something may have moved
    }
    await this.wait(90);
    if (screen !== 'explore' || dungeon.overlay) return;
    exploreCommand('forward');
    await this.until(() => screen !== 'explore' || (!explorer.anim && !explorer.transition));
  },

  async useOverlay(overlay) {
    if (overlay.kind === 'map') { closeOverlay(); return; }
    await this.wait(1400);
    if (dungeon.overlay !== overlay) return;
    if (overlay.kind === 'shrine') {
      const prefer = simPartyHealth() < 0.7 ? ['vigor', 'ward', 'might'] : ['might', 'focus', 'ward', 'vigor', 'swift', 'fortune'];
      const choice = prefer.find(id => overlay.offer.includes(id)) || overlay.offer[0];
      this.status = `Shrine: chose ${SHRINE_BLESSINGS[choice].name}`;
      if (!acceptBlessing(overlay, choice)) { simProblem('shrine', `could not accept ${choice}`); closeOverlay(); this.skip.add(overlay); }
    } else if (overlay.kind === 'merchant') {
      const bought = [];
      overlay.stock.forEach((line, i) => {
        const want = (line.kind === 'potion' && party.items.potion < 4)
          || (line.kind === 'gear' && !line.sold && activeHeroes().some(h => simGearGain(h, line.item) > 6) && party.gold > line.price + 60);
        if (want && buyFromMerchant(overlay, i)) bought.push(line.kind === 'gear' ? itemTitle(line.item) : CONSUMABLES[line.kind].name);
      });
      this.status = bought.length ? `Merchant: bought ${bought.join(', ')}` : 'Merchant: nothing worth buying';
      this.used.add(overlay);
      await this.wait(1000);
      closeOverlay();
      const equipped = simEquipFromStash();
      if (equipped.length) showMessage(`The computer equips ${equipped.join('; ')}.`);
    } else closeOverlay();
  },

  /* ---- the banner and its buttons ---- */

  rect() { return screen === 'town' ? { x: 305, y: 4, w: 430, h: 46 } : { x: 512, y: 4, w: 430, h: 46 }; },
  buttons() {
    const r = this.rect();
    return [
      { id: 'speed', label: `${this.speed}×`, x: r.x + r.w - 128, y: r.y + 8, w: 54, h: 30 },
      { id: 'stop', label: 'Stop', x: r.x + r.w - 66, y: r.y + 8, w: 58, h: 30 },
    ];
  },
  click(p) {
    const button = this.buttons().find(b => pointInRect(p, b));
    if (!button) return false;
    Sound.play('click');
    if (button.id === 'stop') this.stop();
    else this.speed = this.speed >= 4 ? 1 : this.speed * 2;
    return true;
  },
  key(key) {
    if (key === 'escape') this.stop();
    else if (key === '+' || key === '=') this.speed = Math.min(4, this.speed * 2);
    else if (key === '-') this.speed = Math.max(1, this.speed / 2);
  },
  draw() {
    const r = this.rect();
    roundRectPath(ctx, r.x, r.y, r.w, r.h, 10);
    ctx.fillStyle = 'rgba(18,12,30,.92)'; ctx.fill();
    ctx.strokeStyle = COLOR.gold; ctx.lineWidth = 1.5; ctx.stroke();
    const pulse = 0.6 + 0.4 * Math.sin(performance.now() / 300);
    ctx.fillStyle = `rgba(255,90,70,${pulse.toFixed(2)})`; ctx.beginPath(); ctx.arc(r.x + 14, r.y + 15, 4, 0, TAU); ctx.fill();
    const s = this.stats, problems = SIM.problems.length - s.problemsAtStart;
    drawText('COMPUTER PLAYING', r.x + 24, r.y + 19, { size: 11, color: COLOR.gold, weight: 800 });
    drawText(`trip ${s.trips} · wipes ${s.wipes}${party && party.ascension ? ` · Asc ${party.ascension}` : ''}`, r.x + 140, r.y + 19, { size: 11, color: COLOR.muted, weight: 600 });
    if (problems) drawText(`⚠ ${problems}`, r.x + r.w - 140, r.y + 19, { size: 11, color: '#ff8a7a', weight: 800, align: 'right' });
    ctx.font = font(12, 500);
    let status = this.status || '';
    while (status.length > 4 && ctx.measureText(status).width > r.w - 150) status = status.slice(0, -2);
    if (status !== (this.status || '')) status = status.trimEnd() + '…';
    drawText(status, r.x + 14, r.y + 37, { size: 12, color: COLOR.text, weight: 500 });
    for (const b of this.buttons()) {
      roundRectPath(ctx, b.x, b.y, b.w, b.h, 7);
      ctx.fillStyle = pointInRect(pointer, b) ? '#4a3a60' : '#2c2440'; ctx.fill();
      ctx.strokeStyle = b.id === 'stop' ? '#c06060' : COLOR.border; ctx.lineWidth = 1.2; ctx.stroke();
      drawText(b.label, b.x + b.w / 2, b.y + 20, { size: 13, color: '#fff', weight: 700, align: 'center' });
    }
  },
};
