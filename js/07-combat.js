'use strict';
/* =========================================================================
   7. COMBAT ACTIONS & SKILLS
   ========================================================================= */

/** Where the unit's feet are on screen. */
const footOf = u => ({ x: u.x + u.offsetX, y: u.y + u.offsetY });
/** Where hits and projectiles land on screen. */
const bodyOf = u => ({ x: u.x + u.offsetX, y: u.y + u.offsetY - 27 * (u.def.size || 1) });
/** Turn a unit to face a screen x position. */
const faceToward = (u, x) => { if (Math.abs(x - u.x) > 1) u.facing = x > u.x ? 1 : -1; };

/* ---- status effects ----
   Each lives in unit.status[id] = { turns, amount } and counts down at the start of the unit's own turn.
   Poison (unit.poison) and roots (unit.rootedTurns) are older and work the same way on their own. */
const STATUS = {
  stun:  { name: 'Stunned',      label: 'STUNNED',  color: '#ffe05a', bad: true, about: () => 'Loses its next turn.' },
  slow:  { name: 'Slowed',       label: 'SLOWED',   color: '#7ab8ff', bad: true, about: () => `Moves ${RULES.slowBy} fewer hexes (never less than 1).` },
  weak:  { name: 'Weakened',     label: 'WEAKENED', color: '#c08aff', bad: true, about: () => `Deals ${Math.round((1 - RULES.weakFactor) * 100)}% less damage.` },
  ward:  { name: 'Warded',       label: 'WARD',     color: '#8ad8ff', about: s => `A shield soaks up the next ${s.amount} damage.` },
  regen: { name: 'Regenerating', label: 'REGEN',    color: '#7dff9a', about: s => `Heals ${s.amount} HP at the start of each turn.` },
  taunt:   { name: 'Taunted',  label: 'TAUNTED',  color: '#ff6a5a', bad: true, about: () => 'Must go for the hero who challenged it, if it can.' },
  exposed: { name: 'Exposed',  label: 'EXPOSED',  color: '#ff8a5a', bad: true, about: s => `Takes ${s.amount} more damage from every hit.` },
  cursed:  { name: 'Cursed',   label: 'CURSED',   color: '#9a6ad8', bad: true, about: s => `Takes ${s.amount} more damage from every hit.` },
  guarded: { name: 'Guarded',  label: 'GUARDED',  color: '#9ab8e8', about: () => 'Hits on it land on its Paladin instead, while the Paladin stands.' },
  bark:    { name: 'Barkskinned', label: 'BARKSKIN', color: '#a8784a', about: () => '+3 armour.' },
  haste:   { name: 'Hasted',   label: 'HASTE',    color: '#9ae8ff', about: () => 'Moves 2 more hexes.' },
  fortified: { name: 'Fortified', label: 'SHIELD WALL', color: '#8ad8ff', about: s => `+${s.amount} armour.` },
  rage:    { name: 'Raging',   label: 'RAGE',     color: '#ff5a3a', about: () => 'Deals 50% more damage, and can\'t be stunned or slowed.' },
  doom:    { name: 'Quivering', label: 'QUIVERING', color: '#ffd35a', bad: true, about: s => `Takes ${s.amount} damage at the start of its next turn.` },
};

const hasStatus = (unit, id) => !!(unit && unit.status && unit.status[id] && unit.status[id].turns > 0);

/** Give a unit a status for `turns` of its own turns. Bosses shrug off stuns (they're slowed instead). */
function addStatus(unit, id, turns, amount = 0) {
  if (!unit || unit.dead) return;
  if ((id === 'stun' || id === 'slow') && hasStatus(unit, 'rage')) {             // a raging Barbarian shrugs it off
    const body = bodyOf(unit);
    Fx.floatText(body.x, body.y - 66, 'UNSTOPPABLE', STATUS.rage.color);
    return;
  }
  if (id === 'stun' && unit.def.boss) {
    const body = bodyOf(unit);
    Fx.floatText(body.x, body.y - 66, 'RESISTS STUN', '#cccccc');
    id = 'slow';
  }
  unit.status = unit.status || {};
  const old = unit.status[id];
  unit.status[id] = { turns: Math.max(turns, old ? old.turns : 0), amount: Math.max(amount, old ? old.amount || 0 : 0) };
  const def = STATUS[id], body = bodyOf(unit);
  Fx.floatText(body.x, body.y - 52, def.label, def.color);
  logMessage(`${unit.name} is ${def.name.toLowerCase()}.`);
}

const hasBadStatus = unit => !!unit.poison || unit.rootedTurns > 0 || Object.keys(STATUS).some(id => STATUS[id].bad && hasStatus(unit, id));

/** Clear every harmful status, poison and roots included. */
function cleanse(unit) {
  unit.poison = null;
  unit.rootedTurns = 0;
  if (unit.status) for (const id of Object.keys(STATUS)) if (STATUS[id].bad) delete unit.status[id];
}

/** Slowed or weakened this turn? The active unit uses what it started its turn with; anyone else, what's coming. */
const slowedNow = unit => (battle && battle.active === unit ? !!unit.slowNow : hasStatus(unit, 'slow'));
const weakNow = unit => (battle && battle.active === unit ? !!unit.weakNow : hasStatus(unit, 'weak'));
const hastedNow = unit => (battle && battle.active === unit ? !!unit.hasteNow : hasStatus(unit, 'haste'));
/** How far a unit may walk this turn. */
const moveBudget = unit => (slowedNow(unit) ? Math.max(1, unit.stats.move - RULES.slowBy) : unit.stats.move) + (hastedNow(unit) ? 2 : 0);
/** Armour right now: Barkskin adds 3, Shield Wall its amount. */
const armorOf = unit => unit.stats.armor + (hasStatus(unit, 'bark') ? 3 : 0) + (hasStatus(unit, 'fortified') ? unit.status.fortified.amount : 0);
/** Who a taunted enemy must go for this turn (a unit id), or null. */
const tauntedBy = unit => (battle && battle.active === unit ? unit.tauntNow : hasStatus(unit, 'taunt') ? unit.tauntedBy : null);

/** Count statuses down at the start of a unit's turn. Returns true if it is stunned and loses the turn. */
async function tickStatuses(unit) {
  const st = unit.status || {};
  unit.slowNow = hasStatus(unit, 'slow');
  unit.weakNow = hasStatus(unit, 'weak');
  unit.hasteNow = hasStatus(unit, 'haste');
  unit.tauntNow = hasStatus(unit, 'taunt') ? unit.tauntedBy : null;
  if (hasStatus(unit, 'regen')) await healUnit(unit, st.regen.amount, STATUS.regen.color);
  let stunned = false;
  if (hasStatus(unit, 'stun')) {
    stunned = true;
    const body = bodyOf(unit);
    Fx.floatText(body.x, body.y - 52, 'STUNNED', STATUS.stun.color);
    logMessage(`${unit.name} is stunned and loses the turn.`);
    await Fx.wait(450);
  }
  let doom = 0;
  for (const id of Object.keys(st)) if (--st[id].turns <= 0) { if (id === 'doom') doom = st[id].amount; delete st[id]; }
  if (doom > 0) {                                                                 // Quivering Palm goes off
    const body = bodyOf(unit);
    Fx.burst(body.x, body.y, { count: 40, color: '#ffd35a', speed: 200, life: 0.6, size: 4 });
    Fx.addShake(8);
    await dealDamage(unit, doom, { ignoreArmor: true, label: 'QUIVERING PALM', color: '#ffd35a' });
  }
  return stunned && !unit.dead;
}

function placeUnit(unit, cell) {
  const pos = Hex.center(cell);
  unit.c = cell.c; unit.r = cell.r; unit.x = pos.x; unit.y = pos.y;
}

async function moveAlong(unit, path) {
  for (const cell of path) {
    const from = { x: unit.x, y: unit.y }, to = Hex.center(cell);
    faceToward(unit, to.x);
    unit.walking = true;
    await Fx.tween(120, p => {
      unit.x = lerp(from.x, to.x, p);
      unit.y = lerp(from.y, to.y, p);
      unit.hop = Math.sin(p * Math.PI) * 0.5;
    });
    unit.hop = 0;
    unit.walking = false;
    placeUnit(unit, cell);
    if (!unit.def.phasing) Sound.play('step', { x: to.x, soft: true, surface: tileAt(cell) === TILE.WATER ? 'splash' : 'stone' });
    if (unit.def.trail && tileAt(cell) !== TILE.WATER) setFire(cell);              // Fire Imps leave flames behind them
    Fx.burst(to.x, to.y + 2, { count: 3, color: 'rgba(200,190,170,.5)', speed: 30, life: 0.4, size: 2.5 });

    if (unit.team === 'enemy' && !unit.def.phasing && await triggerTrap(unit)) break;
  }
}

async function triggerTrap(unit) {
  const index = battle.traps.findIndex(t => Hex.same(t, unit));
  if (index < 0) return false;
  const [trap] = battle.traps.splice(index, 1);
  logMessage(`${unit.name} springs a trap!`);
  Sound.play('spikes', { x: unit.x });
  Fx.burst(unit.x, unit.y, { count: 18, color: '#d8d8e8', speed: 160, life: 0.5 });
  Fx.addShake(5);
  await dealDamage(unit, trap.damage, { ignoreArmor: true, label: 'TRAP!', color: '#ffd35a' });
  return true;
}

async function lunge(attacker, target) {
  const a = footOf(attacker), b = footOf(target);
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1, reachPx = Hex.S * 0.55;
  faceToward(attacker, b.x);
  attacker.action = 'strike';
  await Fx.tween(190, p => {                                                       // wind up, then the blow (see nearArmPose)
    attacker.swing = p;
    p = Math.max(0, (p - 0.3) / 0.7);                                              // stepping in only as the blow falls
    attacker.offsetX = (b.x - a.x) / len * reachPx * p;
    attacker.offsetY = (b.y - a.y) / len * reachPx * p;
  });
}

async function recoil(attacker) {
  const ox = attacker.offsetX, oy = attacker.offsetY;
  attacker.action = 'recover';                                                     // follow through, then settle back
  await Fx.tween(170, p => { attacker.offsetX = ox * (1 - p); attacker.offsetY = oy * (1 - p); attacker.swing = 1 - p; });
  attacker.offsetX = attacker.offsetY = 0;
  attacker.swing = 0;
  attacker.action = null;
}

const PROJECTILE_SOUNDS = { arrow: 'bow', thorn: 'thorn', shadow: 'shadow', web: 'web', hook: 'whoosh' };
const BLUNT = ['cleric', 'monk', 'ogre', 'bloat'], BITERS = ['spider', 'spiderQueen'];
const meleeSound = unit => (BLUNT.includes(unit.type) ? 'blunt' : BITERS.includes(unit.type) ? 'bite' : unit.type === 'ghost' ? 'chill' : 'blade');

async function fireProjectile(attacker, target, kind) {
  const a = bodyOf(attacker), b = bodyOf(target);
  Sound.play(PROJECTILE_SOUNDS[kind] || 'bolt', { x: a.x });
  faceToward(attacker, b.x);
  attacker.swing = 0.6;
  attacker.action = kind === 'arrow' ? 'shoot' : 'cast';
  await Fx.tween(170, p => { attacker.draw = p; });                                // draw the bow, or gather the spell
  attacker.draw = 0;                                                               // and let fly
  attacker.action = kind === 'arrow' ? 'loose' : 'hurl';
  const duration = clamp(Math.hypot(b.x - a.x, b.y - a.y) * 1.1, 170, 420);
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  await Fx.effect(duration, (g, p) => {
    const x = lerp(a.x, b.x, p);
    const y = lerp(a.y, b.y, p) - (kind === 'arrow' ? Math.sin(p * Math.PI) * 12 : 0);
    if (kind === 'arrow') drawArrow(g, x, y, angle);
    else {
      const [mid, edge, spark] = { thorn: ['#9aff7a', 'rgba(60,200,60,0)', '#7dff9a'], shadow: ['#c08aff', 'rgba(110,40,200,0)', '#b07aff'], web: ['#ffffff', 'rgba(220,220,255,0)', '#e8e8ff'], hook: ['#d8d4c0', 'rgba(200,200,190,0)', '#b8b8b8'] }[kind]
        || ['#ffc46b', 'rgba(255,120,30,0)', '#ffb347'];
      drawGlow(g, x, y, 14, mid, edge);
      Fx.burst(x, y, { count: 1, color: spark, speed: 20, life: 0.4 });
    }
  });
  attacker.swing = 0;
  attacker.action = null;
}

/**
 * Apply damage with feedback. Armour reduces damage (minimum 1) unless ignoreArmor.
 * Kills the target if it drops to 0.
 */
async function dealDamage(target, amount, { ignoreArmor = false, pierce = 0, label = '', color = null, flanked = false } = {}) {
  const striker = battle.active, hazard = ['POISON', 'BURN', 'LAVA', 'THORNS'].includes(label);
  if (!hazard && hasStatus(target, 'guarded')) {                                    // a Paladin's Guardian takes the blow instead
    const guard = battle.units.find(u => u.id === target.guardedBy && !u.dead);
    if (guard && guard !== target) {
      const b = bodyOf(target);
      Fx.floatText(b.x, b.y - 60, 'GUARDED', STATUS.guarded.color);
      logMessage(`${guard.name} takes the blow meant for ${target.name}.`);
      target = guard;
    }
  }
  if (striker && striker !== target && !hazard && weakNow(striker)) amount = Math.max(1, Math.round(amount * RULES.weakFactor));   // a weakened attacker hits softer
  if (striker && striker !== target && !hazard && hasStatus(striker, 'rage')) amount = Math.round(amount * 1.5);
  let damage = ignoreArmor ? amount : Math.max(1, amount - Math.max(0, armorOf(target) - pierce));
  for (const id of ['exposed', 'cursed']) if (hasStatus(target, id)) damage += target.status[id].amount;
  if (target.def.aquatic && tileAt(target) === TILE.WATER) damage = Math.max(1, Math.ceil(damage / 2));   // Mire Lurkers shrug off blows in water
  if (hasStatus(target, 'ward')) {                                                 // a ward soaks up the hit first
    const ward = target.status.ward, soaked = Math.min(ward.amount, damage);
    ward.amount -= soaked; damage -= soaked;
    if (ward.amount <= 0) delete target.status.ward;
    const b = bodyOf(target);
    Fx.floatText(b.x, b.y - (target.def.large ? 60 : 48), `WARD -${soaked}`, STATUS.ward.color);
    Fx.burst(b.x, b.y, { count: 12, color: STATUS.ward.color, speed: 90, life: 0.4, size: 2.5 });
    if (damage <= 0) { Sound.play('blunt', { x: b.x }); await Fx.wait(120); return; }
  }
  target.hp = Math.max(0, target.hp - damage);
  target.flash = 1;
  target.hurt = 1;                                                                 // flinch away from whoever struck (backward from a hazard)
  target.hurtDir = striker && striker !== target && !hazard && Math.abs(target.x - striker.x) > 1 ? Math.sign(target.x - striker.x) : -target.facing;
  if (['BURN', 'LAVA', 'FIRE'].includes(label)) target.scorched = true;          // fire stops a Cave Troll regrowing

  const body = bodyOf(target), top = body.y - (target.def.large ? 44 : 32);
  Sound.play(['BURN', 'LAVA', 'FIRE'].includes(label) ? 'burn' : label === 'POISON' ? 'poison' : 'hit',
    { x: body.x, amount: damage, armored: !ignoreArmor && armorOf(target) > 0, flanked });
  Fx.floatText(body.x, top, `${label ? label + ' ' : ''}-${damage}`, color || (flanked ? '#ffd35a' : COLOR.danger), damage >= 6 || flanked);
  if (flanked) Fx.floatText(body.x, top - 18, 'FLANKED!', '#ffd35a');
  Fx.burst(body.x, body.y, { count: 10, color: target.team === 'hero' ? '#ff6b6b' : '#c9d28a', speed: 130, life: 0.5 });
  Fx.addShake(damage >= 6 ? 5 : 3);

  await Fx.wait(120);
  if (target.hp <= 0) await kill(target);
}

async function kill(unit) {
  logMessage(`${unit.name} is slain.`);
  const body = bodyOf(unit);
  Sound.play(unit.team === 'hero' ? 'heroFall' : ['archer', 'lich'].includes(unit.type) ? 'bones' : unit.type === 'ghost' ? 'wail' : 'death', { x: body.x });
  Fx.burst(body.x, body.y, { count: 26, color: unit.team === 'hero' ? '#ff8a8a' : '#d5dc9a', speed: 170, life: 0.8, size: 4, gravity: 120 });
  Fx.addShake(unit.def.boss ? 10 : 4);
  unit.action = null; unit.swing = 0; unit.draw = 0;
  await Fx.tween(520, p => { unit.fall = p; unit.alpha = 1 - Math.max(0, p - 0.35) / 0.65; unit.scale = 1 - 0.12 * p; });   // topple, then fade
  unit.dead = true;
  if (unit.def.explodes) await explode(unit);
  if (unit.def.deathFire) {                                                        // Magma Golems crack open in a burst of flame
    logMessage(`${unit.name} cracks apart in a gout of flame!`);
    for (const cell of [unit, ...Hex.neighbors(unit)]) if (Hex.inBounds(cell)) setFire(cell);
    Fx.burst(body.x, body.y, { count: 30, color: '#ff7a30', speed: 150, life: 0.7, size: 3.5 });
    Sound.play('burn', { x: body.x });
  }
}

/** Plague Bloats burst when they die, hurting everyone next to them, friend or foe. */
async function explode(unit) {
  logMessage(`${unit.name} bursts!`);
  const { x, y } = Hex.center(unit);
  Sound.play('burst', { x });
  Fx.burst(x, y - 14, { count: 50, color: '#b0e05a', speed: 200, life: 0.8, size: 4.5, gravity: 80 });
  Fx.addShake(8);
  const caught = Hex.neighbors(unit).map(c => unitAt(c)).filter(Boolean);
  for (const victim of caught) if (!victim.dead) await dealDamage(victim, unit.def.explodes, { label: 'BURST', color: '#b0e05a' });
}

async function basicAttack(attacker, target) {
  const attack = attacker.stats.attack;
  const ranged = attack.maxRange > 1;
  logMessage(`${attacker.name} ${ranged ? 'shoots' : 'attacks'} ${target.name}.`);

  if (ranged) await fireProjectile(attacker, target, attack.projectile);
  else { Sound.play(meleeSound(attacker), { x: attacker.x }); await lunge(attacker, target); }

  const flanked = !ranged && isFlanked(attacker, target);
  const wa = WEAPON_ATTACKS[attack.family] || {};
  const multiplier = flanked ? (attacker.def.flankMultiplier || RULES.flankMultiplier) + (wa.flank || 0) : 1;
  const hit = { flanked, pierce: wa.pierce || 0, ignoreArmor: !!wa.ignoreArmor };
  // Giant Rats: +1 damage for every other rat beside the target.
  const pack = attacker.def.pack ? livingUnits(attacker.team).filter(a => a !== attacker && a.def.pack && Hex.distance(a, target) === 1).length : 0;
  if (wa.twin) {
    // daggers: two quick stabs
    await dealDamage(target, Math.max(1, Math.ceil(attack.damage * 0.6 * multiplier)), hit);
    if (!target.dead) { await Fx.wait(120); Sound.play('blade', { x: attacker.x }); await dealDamage(target, Math.max(1, Math.ceil(attack.damage * 0.6 * multiplier)), { ...hit, flanked: false }); }
  } else await dealDamage(target, Math.round((attack.damage + pack) * multiplier), hit);
  if (wa.cleave) {
    // axes: the swing carries on into one more foe beside both of you
    const other = livingUnits().find(u => u !== target && isEnemyOf(attacker, u) && Hex.distance(u, attacker) === 1 && Hex.distance(u, target) === 1);
    if (other) { logMessage(`The swing carries on into ${other.name}!`); await dealDamage(other, Math.max(1, Math.floor(attack.damage / 2)), { label: 'CLEAVE' }); }
  }
  if (wa.knock && !target.dead && Math.random() < wa.knock) {
    const dir = Hex.directionTo(attacker, target);
    if (dir >= 0) { logMessage(`${target.name} is knocked back!`); await push(target, dir); }
  }
  // Magic gear effects: bonus fire, life steal, and thorns that bite melee attackers.
  if (attacker.stats.blazing && !target.dead) await dealDamage(target, attacker.stats.blazing, { ignoreArmor: true, label: 'FIRE', color: '#ff9a3c' });
  if (attacker.stats.leech && !attacker.dead) await healUnit(attacker, attacker.stats.leech, '#ff6a8a');
  if (attacker.def.poison && !target.dead) {
    target.poison = { ...attacker.def.poison };
    const body = bodyOf(target);
    Fx.floatText(body.x, body.y - 52, 'POISONED', '#9aff5a');
  }
  if (attacker.def.drain && !attacker.dead) await healUnit(attacker, attacker.def.drain, '#ff4a6a');   // Vampire Bats feed on every bite
  if (attacker.def.inflict && !target.dead) addStatus(target, attacker.def.inflict.id, attacker.def.inflict.turns, attacker.def.inflict.amount);
  if (!ranged && target.stats.thorns && !attacker.dead) await dealDamage(attacker, target.stats.thorns, { ignoreArmor: true, label: 'THORNS', color: '#9aff5a' });

  if (!ranged) await recoil(attacker);
}

/** Push one hex in `dir`. Pits kill instantly; walls, units and the board edge crush. */
async function push(target, dir) {
  if (target.def.large) {
    const body = bodyOf(target);
    Fx.floatText(body.x, body.y - 50, 'Too heavy!', '#ccc');
    return;
  }
  const dest = Hex.neighbor(target, dir);
  if (!Hex.inBounds(dest) || tileAt(dest) === TILE.WALL || unitAt(dest)) {
    logMessage(`${target.name} is crushed against the obstacle!`);
    await dealDamage(target, RULES.crushDamage, { ignoreArmor: true, label: 'CRUSH', color: '#ffd35a' });
    return 'crushed';
  }

  const from = { x: target.x, y: target.y }, to = Hex.center(dest);
  await Fx.tween(170, p => { target.x = lerp(from.x, to.x, p); target.y = lerp(from.y, to.y, p); });

  if (tileAt(dest) === TILE.PIT) {
    logMessage(`${target.name} plunges into the pit!`);
    Sound.play('pit', { x: target.x });
    const body = bodyOf(target);
    Fx.floatText(body.x, body.y - 34, 'INTO THE PIT!', '#ffd35a', true);
    target.hp = 0;
    await Fx.tween(380, p => { target.scale = 1 - 0.8 * p; target.alpha = 1 - p; target.y = to.y + p * 14; });
    target.c = dest.c; target.r = dest.r;
    target.dead = true;
    Fx.addShake(4);
  } else {
    placeUnit(target, dest);
  }
}

function setFire(cell) {
  if (tileAt(cell) === TILE.WALL) return;
  battle.fires = battle.fires.filter(f => !Hex.same(f, cell));
  battle.fires.push({ c: cell.c, r: cell.r, roundsLeft: RULES.fireRounds });
}

/**
 * Each skill: name, cooldown (turns), description,
 *   canTarget(user, cell) – is this a legal target?
 *   area(user, cell)      – cells affected (used for the hover preview)
 *   perform(user, cell)   – async, plays out the effect
 */
/**
 * Talents: a second ability each hero learns at level 5, a choice of two per class (CLASS_TALENTS).
 * Same shape as SKILLS, plus:
 *   summary        – a short line for the perk card in the Training Hall
 *   posDependent   – the outcome depends on where the user stands, not only on the target (the bot uses this)
 *   movesUser      – the user ends up somewhere else (the bot judges the landing spot, not the start)
 *   simCells(user) – optional: the cells worth trying, for the bot (default: every enemy)
 * Used with the Talent command (T), on their own cooldown.
 */
const UNDEAD = ['archer', 'ghost', 'zombie', 'lich'];
const isUndead = unit => UNDEAD.includes(unit.type);

/** The direction from `from` to `cell` if it lies in a straight line within `reach` hexes, else -1. */
function lineDirection(from, cell, reach) {
  for (let dir = 0; dir < 6; dir++) {
    let c = from;
    for (let i = 0; i < reach; i++) {
      c = Hex.neighbor(c, dir);
      if (!Hex.inBounds(c) || tileAt(c) === TILE.WALL) break;
      if (Hex.same(c, cell)) return dir;
    }
  }
  return -1;
}

/** Hexes along a straight line, stopping at walls and the board edge. */
function rayCells(from, dir, reach) {
  const out = [];
  for (let c = from, i = 0; i < reach; i++) {
    c = Hex.neighbor(c, dir);
    if (!Hex.inBounds(c) || tileAt(c) === TILE.WALL) break;
    out.push(c);
  }
  return out;
}

/** Vanish here, appear there. */
async function teleport(unit, cell, color) {
  const a = bodyOf(unit);
  Fx.burst(a.x, a.y, { count: 22, color, speed: 110, life: 0.5, size: 3 });
  await Fx.tween(140, p => { unit.alpha = 1 - p; });
  placeUnit(unit, cell);
  const b = bodyOf(unit);
  Fx.burst(b.x, b.y, { count: 22, color, speed: 110, life: 0.5, size: 3 });
  await Fx.tween(140, p => { unit.alpha = p; });
  unit.alpha = 1;
}

const safeGround = cell => !battle.fires.some(f => Hex.same(f, cell)) && tileAt(cell) !== TILE.LAVA;
const adjacentEnemy = (user, cell) => isEnemyOf(user, unitAt(cell)) && Hex.distance(user, cell) === 1;
const enemiesNear = (user, cell, d) => livingUnits().filter(u => isEnemyOf(user, u) && Hex.distance(u, cell) <= d);
const alliesNear = (user, cell, d) => livingUnits(user.team).filter(u => Hex.distance(u, cell) <= d);
const selfCell = user => [{ c: user.c, r: user.r }];
const cellsNearEnemies = (user, d) => Hex.all.filter(c => livingUnits().some(u => isEnemyOf(user, u) && Hex.distance(u, c) <= d));

const TALENTS = {
  /* ---- Fighter ---- */
  challenge: {
    name: 'Challenge', cooldown: 3, posDependent: true,
    summary: 'Strike an adjacent enemy and roar: every enemy within 2 must come for you on its next turn.',
    description: 'Adjacent enemy: attack it as usual. Then every enemy within 2 hexes is Taunted: on its next turn it goes for the Fighter if it can. You gain a Ward that soaks up 3 damage (plus skill power) until your next turn.',
    canTarget: adjacentEnemy,
    area: user => Hex.all.filter(c => Hex.distance(user, c) <= 2),
    async perform(user, cell) {
      await basicAttack(user, unitAt(cell));
      const foot = footOf(user);
      user.swing = 0.8;
      await Fx.effect(360, (g, p) => {
        g.strokeStyle = `rgba(255,90,70,${0.9 * (1 - p)})`; g.lineWidth = 5 * (1 - p) + 1;
        g.beginPath(); g.ellipse(foot.x, foot.y, Hex.S * 3 * p, Hex.S * 3 * p * Hex.K, 0, 0, TAU); g.stroke();
      });
      user.swing = 0;
      for (const enemy of enemiesNear(user, user, 2)) { enemy.tauntedBy = user.id; addStatus(enemy, 'taunt', 1); }
      addStatus(user, 'ward', 1, 3 + user.stats.power);
    },
  },
  sweep: {
    name: 'Sweeping Blow', cooldown: 3, posDependent: true,
    summary: 'Attack an adjacent enemy, and the swing carries on into every foe beside both of you.',
    description: 'Adjacent enemy: attack it as usual, and the swing also hits each enemy standing next to both of you for your weapon damage (plus half skill power).',
    canTarget: adjacentEnemy,
    area: (user, cell) => [cell, ...Hex.neighbors(cell).filter(n => Hex.distance(user, n) === 1)],
    async perform(user, cell) {
      const sides = this.area(user, cell).slice(1).map(c => unitAt(c)).filter(u => isEnemyOf(user, u));
      await basicAttack(user, unitAt(cell));
      for (const v of sides) if (!v.dead) await dealDamage(v, user.stats.attack.damage + Math.floor(user.stats.power / 2), { label: 'SWEEP' });
    },
  },

  /* ---- Rogue ---- */
  shadowstep: {
    name: 'Shadowstep', cooldown: 3, posDependent: true,
    summary: 'Appear beside an enemy within 4, on its flank if you can, strike, and vanish back where you were.',
    description: 'Enemy within 4 hexes: step through the shadows to a free hex beside it, choosing one that flanks it with an ally when there is one, attack it, then return to where you started.',
    canTarget: (user, cell) => isEnemyOf(user, unitAt(cell)) && Hex.distance(user, cell) <= 4 && TALENTS.shadowstep.landing(user, cell) !== null,
    area: (user, cell) => { const land = TALENTS.shadowstep.landing(user, cell); return land ? [cell, land] : [cell]; },
    /** The best free hex beside the target: one that flanks it, then one that doesn't burn, then the closest. */
    landing(user, cell) {
      let best = null, bestScore = -Infinity;
      for (const n of Hex.neighbors(cell)) {
        if (!Hex.same(n, user) && !canStandOn(user, n)) continue;
        const dir = Hex.directionTo(n, cell), behind = Hex.neighbor(cell, dir);
        const ally = Hex.inBounds(behind) ? unitAt(behind) : null;
        const score = (ally && ally !== user && ally.team === user.team ? 10 : 0) + (safeGround(n) ? 5 : 0) - Hex.distance(user, n) * 0.1;
        if (score > bestScore) { best = n; bestScore = score; }
      }
      return best;
    },
    async perform(user, cell) {
      const target = unitAt(cell), land = this.landing(user, cell), home = { c: user.c, r: user.r };
      if (Hex.same(land, user)) return basicAttack(user, target);
      await teleport(user, land, '#7a4ab8');
      await basicAttack(user, target);
      if (!user.dead && canStandOn(user, home)) await teleport(user, home, '#7a4ab8');
    },
  },
  envenom: {
    name: 'Envenom', cooldown: 3, posDependent: true,
    summary: 'A poisoned stab: your normal attack, and the target is poisoned for three turns.',
    description: 'Adjacent enemy: attack it as usual (flanking counts), and it is Poisoned for 3 turns, taking 3 damage (plus half skill power) each turn.',
    canTarget: adjacentEnemy,
    area: (user, cell) => [cell],
    async perform(user, cell) {
      const target = unitAt(cell);
      await basicAttack(user, target);
      if (!target.dead) {
        target.poison = { damage: 3 + Math.floor(user.stats.power / 2), turns: 3 };
        const body = bodyOf(target);
        Fx.floatText(body.x, body.y - 52, 'POISONED', '#9aff5a');
      }
    },
  },

  /* ---- Ranger ---- */
  kickRoll: {
    name: 'Kick & Roll', cooldown: 3, posDependent: true, movesUser: true,
    summary: 'Kick an adjacent enemy a hex away for half weapon damage, then roll a hex back: room to shoot.',
    description: 'Adjacent enemy: half your weapon damage and it is kicked 1 hex directly away (into a pit = instant kill; into a wall or unit = crush damage). Then you roll 1 hex back, if there is room.',
    canTarget: adjacentEnemy,
    area: (user, cell) => [cell],
    async perform(user, cell) {
      const target = unitAt(cell), dir = Hex.directionTo(user, target);
      await lunge(user, target);
      await dealDamage(target, Math.ceil(user.stats.attack.damage / 2), { label: 'KICK' });
      if (!target.dead) await push(target, dir);
      await recoil(user);
      const back = Hex.neighbor(user, (dir + 3) % 6);
      if (Hex.inBounds(back) && canStandOn(user, back) && tileAt(back) !== TILE.PIT) {
        const from = { x: user.x, y: user.y }, to = Hex.center(back);
        await Fx.tween(160, p => { user.x = lerp(from.x, to.x, p); user.y = lerp(from.y, to.y, p); user.hop = Math.sin(p * Math.PI) * 0.4; });
        user.hop = 0;
        placeUnit(user, back);
      }
    },
  },
  pinningShot: {
    name: 'Pinning Shot', cooldown: 3,
    summary: 'A shot that pins an enemy in place: it can\'t move on its next turn.',
    description: 'An enemy in bow range and line of sight: your weapon damage, and it is Rooted, unable to move on its next turn.',
    canTarget: (user, cell) => canAttack(user, cell),
    area: (user, cell) => [cell],
    async perform(user, cell) {
      const target = unitAt(cell);
      await fireProjectile(user, target, user.stats.attack.projectile || 'arrow');
      await dealDamage(target, user.stats.attack.damage, { label: 'PINNED', color: '#ffd35a' });
      if (!target.dead) target.rootedTurns = Math.max(target.rootedTurns || 0, 1);
    },
  },

  /* ---- Mage ---- */
  frostRay: {
    name: 'Frost Ray', cooldown: 3, posDependent: true,
    summary: 'A beam of cold down a straight line: hurts and Slows; anyone in water freezes solid.',
    description: 'A straight line of 4 hexes (walls stop it): 4 damage (plus skill power) to every enemy in it, and they are Slowed for 2 turns. Enemies standing in water are frozen and Stunned too.',
    canTarget: (user, cell) => !Hex.same(user, cell) && lineDirection(user, cell, 4) >= 0 && rayCells(user, lineDirection(user, cell, 4), 4).some(c => isEnemyOf(user, unitAt(c))),
    area: (user, cell) => rayCells(user, lineDirection(user, cell, 4), 4),
    simCells: user => { const out = []; for (let d = 0; d < 6; d++) { const ray = rayCells(user, d, 4); if (ray.length) out.push(ray[ray.length - 1]); } return out; },
    async perform(user, cell) {
      const ray = this.area(user, cell), from = bodyOf(user), end = Hex.center(ray[ray.length - 1]);
      faceToward(user, end.x);
      user.swing = 0.7;
      Sound.play('bolt', { x: user.x });
      await Fx.effect(320, (g, p) => {
        g.strokeStyle = `rgba(150,220,255,${0.9 * (1 - p * 0.6)})`; g.lineWidth = 7 * (1 - p) + 2;
        g.beginPath(); g.moveTo(from.x, from.y); g.lineTo(lerp(from.x, end.x, Math.min(1, p * 2)), lerp(from.y, end.y - 20, Math.min(1, p * 2))); g.stroke();
      });
      user.swing = 0;
      for (const c of ray) { const p = Hex.center(c); Fx.burst(p.x, p.y - 10, { count: 8, color: '#bfe8ff', speed: 70, life: 0.5, size: 2.5 }); }
      const hit = ray.map(c => unitAt(c)).filter(u => isEnemyOf(user, u));
      for (const enemy of hit) {
        await dealDamage(enemy, 4 + user.stats.power, { label: 'FROST', color: '#9ad8ff' });
        if (enemy.dead) continue;
        addStatus(enemy, 'slow', 2);
        if (tileAt(enemy) === TILE.WATER) addStatus(enemy, 'stun', 1);
      }
    },
  },
  blink: {
    name: 'Blink', cooldown: 3, posDependent: true, movesUser: true,
    summary: 'Teleport up to 3 hexes, leaving a burst that hurts and Slows anyone you left behind.',
    description: 'Teleport to a free hex within 3. The hex you leave bursts: every enemy next to it takes 3 damage (plus skill power) and is Slowed for 2 turns.',
    canTarget: (user, cell) => { const d = Hex.distance(user, cell); return d >= 1 && d <= 3 && canStandOn(user, cell) && tileAt(cell) !== TILE.PIT; },
    area: (user, cell) => [cell, ...Hex.neighbors(user)],
    // Worth trying: hexes out of sword reach of every enemy.
    simCells: user => Hex.all.filter(c => Hex.distance(user, c) <= 3 && livingUnits().every(u => !isEnemyOf(user, u) || Hex.distance(u, c) >= 2)),
    async perform(user, cell) {
      const start = { c: user.c, r: user.r }, near = Hex.neighbors(start).map(c => unitAt(c)).filter(u => isEnemyOf(user, u));
      await teleport(user, cell, '#b38aff');
      const p = Hex.center(start);
      Fx.burst(p.x, p.y - 14, { count: 40, color: '#c08aff', speed: 180, life: 0.6, size: 3.5 });
      Fx.addShake(4);
      for (const enemy of near) {
        await dealDamage(enemy, 3 + user.stats.power, { label: 'ARCANE', color: '#c08aff' });
        if (!enemy.dead) addStatus(enemy, 'slow', 2);
      }
    },
  },

  /* ---- Cleric ---- */
  sanctuary: {
    name: 'Sanctuary', cooldown: 3, posDependent: true, simCells: selfCell,
    summary: 'You and every ally within 2 are Warded against the next few points of damage.',
    description: 'You and every ally within 2 hexes gain a Ward that soaks up the next 6 damage (plus skill power) for 2 turns. Click the Cleric to use it.',
    canTarget: (user, cell) => Hex.same(cell, user) && alliesNear(user, user, 2).some(a => !hasStatus(a, 'ward')),
    area: user => Hex.all.filter(c => Hex.distance(user, c) <= 2),
    async perform(user) {
      const foot = footOf(user);
      user.swing = 0.6;
      await Fx.effect(420, (g, p) => {
        g.strokeStyle = `rgba(138,216,255,${1 - p})`; g.lineWidth = 3;
        g.beginPath(); g.ellipse(foot.x, foot.y - 10, Hex.S * 2.6 * p, Hex.S * 2.6 * p * Hex.K, 0, 0, TAU); g.stroke();
      });
      user.swing = 0;
      for (const ally of alliesNear(user, user, 2)) addStatus(ally, 'ward', 2, 6 + user.stats.power);
    },
  },
  holyLight: {
    name: 'Holy Light', cooldown: 3, posDependent: true, simCells: selfCell,
    summary: 'A flash of radiance burns every enemy within 2. Undead take double and are Stunned.',
    description: 'Every enemy within 2 hexes takes 3 holy damage (plus skill power) that ignores armour. Undead (skeletons, ghosts, zombies, the Lich) take double and are Stunned. Click the Cleric to use it.',
    canTarget: (user, cell) => Hex.same(cell, user) && enemiesNear(user, user, 2).length > 0,
    area: user => Hex.all.filter(c => Hex.distance(user, c) <= 2),
    async perform(user) {
      const body = bodyOf(user);
      user.swing = 0.8;
      Fx.burst(body.x, body.y - 20, { count: 60, color: '#fff2b0', speed: 220, life: 0.7, size: 3.5 });
      Fx.addShake(5);
      await Fx.wait(260);
      user.swing = 0;
      for (const enemy of enemiesNear(user, user, 2)) {
        const undead = isUndead(enemy);
        await dealDamage(enemy, (3 + user.stats.power) * (undead ? 2 : 1), { ignoreArmor: true, label: undead ? 'TURNED' : 'HOLY', color: '#fff2b0' });
        if (undead && !enemy.dead) addStatus(enemy, 'stun', 1);
      }
    },
  },

  /* ---- Paladin ---- */
  guardian: {
    name: 'Guardian', cooldown: 3,
    summary: 'Swear to protect an ally: for 2 turns, blows aimed at them land on you instead.',
    description: 'An ally within 3 hexes is Guarded for 2 turns: while the Paladin stands, attacks and spells that hit them hit the Paladin instead (burning and poison still hurt them).',
    canTarget: (user, cell) => { const t = unitAt(cell); return !!t && t !== user && t.team === user.team && Hex.distance(user, cell) <= 3; },
    area: (user, cell) => [cell],
    simCells: user => livingUnits(user.team).filter(u => u !== user).map(u => ({ c: u.c, r: u.r })),
    async perform(user, cell) {
      const target = unitAt(cell), from = bodyOf(user), to = bodyOf(target);
      faceToward(user, to.x);
      user.swing = 0.6;
      await Fx.effect(300, (g, p) => {
        g.strokeStyle = `rgba(154,184,232,${1 - p})`; g.lineWidth = 4;
        g.beginPath(); g.moveTo(from.x, from.y - 10); g.lineTo(lerp(from.x, to.x, Math.min(1, p * 2)), lerp(from.y - 10, to.y, Math.min(1, p * 2))); g.stroke();
      });
      user.swing = 0;
      target.guardedBy = user.id;
      addStatus(target, 'guarded', 2);
    },
  },
  layOnHands: {
    name: 'Lay on Hands', cooldown: 4,
    summary: 'A strong healing touch on yourself or an adjacent ally, cleansing every ailment.',
    description: 'You or an adjacent ally: heal 10 HP, plus 3 per point of skill power, and cure poison, roots, stuns, slows and weakness.',
    canTarget: (user, cell) => { const t = unitAt(cell); return !!t && t.team === user.team && Hex.distance(user, cell) <= 1 && (t.hp < t.maxHp || hasBadStatus(t)); },
    area: (user, cell) => [cell],
    simCells: user => livingUnits(user.team).map(u => ({ c: u.c, r: u.r })),
    async perform(user, cell) {
      const target = unitAt(cell);
      if (target !== user) faceToward(user, target.x);
      user.swing = 0.6;
      await Fx.wait(160);
      user.swing = 0;
      cleanse(target);
      await healUnit(target, 10 + 3 * user.stats.power, '#ffe08a');
    },
  },

  /* ---- Barbarian ---- */
  leap: {
    name: 'Leap', cooldown: 3, movesUser: true,
    summary: 'Jump up to 3 hexes, over anything, and crash down: every enemy around you is hurt and knocked back a hex.',
    description: 'Jump to a free hex 2 or 3 away, over pits, walls and anyone. Every enemy next to where you land takes half your weapon damage (plus skill power) and is knocked 1 hex away: into a pit = instant kill; into a wall or unit = crush damage.',
    canTarget: (user, cell) => { const d = Hex.distance(user, cell); return d >= 2 && d <= 3 && canStandOn(user, cell) && tileAt(cell) !== TILE.PIT; },
    area: (user, cell) => [cell, ...Hex.neighbors(cell)],
    simCells: user => cellsNearEnemies(user, 1),
    async perform(user, cell) {
      const from = { x: user.x, y: user.y }, to = Hex.center(cell);
      faceToward(user, to.x);
      Sound.play('whoosh', { x: user.x });
      await Fx.tween(360, p => { user.x = lerp(from.x, to.x, p); user.y = lerp(from.y, to.y, p); user.hop = Math.sin(p * Math.PI) * 2.2; });
      user.hop = 0;
      placeUnit(user, cell);
      Fx.burst(to.x, to.y, { count: 40, color: '#b8a080', speed: 180, life: 0.6, size: 4, gravity: 120 });
      Fx.addShake(8);
      const hit = Hex.neighbors(cell).map(c => unitAt(c)).filter(u => isEnemyOf(user, u));
      for (const enemy of hit) {
        await dealDamage(enemy, Math.ceil(user.stats.attack.damage / 2) + user.stats.power, { label: 'QUAKE' });
        if (!enemy.dead) await push(enemy, Hex.directionTo(cell, enemy));
      }
    },
  },
  reckless: {
    name: 'Reckless Swing', cooldown: 2, posDependent: true,
    summary: 'Double weapon damage on an adjacent enemy, but you are Exposed until your next turn.',
    description: 'Adjacent enemy: twice your weapon damage in one wild blow. Until your next turn you are Exposed and take 3 more damage from every hit.',
    canTarget: adjacentEnemy,
    area: (user, cell) => [cell],
    async perform(user, cell) {
      const target = unitAt(cell);
      Sound.play('blade', { x: user.x });
      await lunge(user, target);
      Fx.addShake(6);
      await dealDamage(target, user.stats.attack.damage * 2, { label: 'RECKLESS', color: '#ff8a5a' });
      await recoil(user);
      addStatus(user, 'exposed', 1, 3);
    },
  },

  /* ---- Monk ---- */
  pressurePoint: {
    name: 'Pressure Point', cooldown: 3, posDependent: true,
    summary: 'Strike a nerve: attack an adjacent enemy as usual, and it is Weakened and Slowed for 2 turns.',
    description: 'Adjacent enemy: attack it as usual, striking a nerve: it is Weakened and Slowed for 2 turns.',
    canTarget: adjacentEnemy,
    area: (user, cell) => [cell],
    async perform(user, cell) {
      const target = unitAt(cell);
      await basicAttack(user, target);
      if (!target.dead) { addStatus(target, 'weak', 2); addStatus(target, 'slow', 2); }
    },
  },
  windStep: {
    name: 'Wind Step', cooldown: 2, posDependent: true,
    summary: 'Strike an adjacent enemy, then move your full distance again: hit and run.',
    description: 'Adjacent enemy: attack it as usual, then you may move your full distance again this turn.',
    canTarget: adjacentEnemy,
    area: (user, cell) => [cell],
    async perform(user, cell) {
      await basicAttack(user, unitAt(cell));
      if (battle.active === user && !user.dead) {
        battle.hasMoved = false;
        battle.movesLeft = moveBudget(user);
        const body = bodyOf(user);
        Fx.floatText(body.x, body.y - 52, 'WIND STEP', '#bfe8ff');
      }
    },
  },

  /* ---- Bard ---- */
  mockery: {
    name: 'Vicious Mockery', cooldown: 2,
    summary: 'A cutting insult from up to 4 hexes: weapon damage through armour, and the enemy is Weakened.',
    description: 'Enemy within 4 hexes in line of sight: your weapon damage, ignoring armour, and it is Weakened for 2 turns.',
    canTarget: (user, cell) => { const d = Hex.distance(user, cell); return isEnemyOf(user, unitAt(cell)) && d >= 1 && d <= 4 && hasLineOfSight(user, cell); },
    area: (user, cell) => [cell],
    async perform(user, cell) {
      const target = unitAt(cell), body = bodyOf(target);
      faceToward(user, body.x);
      user.swing = 0.5;
      Fx.floatText(body.x, body.y - 70, pick(['Pathetic!', 'Is that all?', 'Ha!', 'Clumsy oaf!']), '#ff9ad8');
      await Fx.wait(260);
      user.swing = 0;
      await dealDamage(target, user.stats.attack.damage, { ignoreArmor: true, label: 'MOCKED', color: '#ff9ad8' });
      if (!target.dead) addStatus(target, 'weak', 2);
    },
  },
  haste: {
    name: 'Song of Haste', cooldown: 3, posDependent: true, simCells: selfCell,
    summary: 'You and allies within 2 are Hasted for 2 turns: 2 more hexes of movement.',
    description: 'You and every ally within 2 hexes are Hasted for 2 turns: they move 2 more hexes. Click the Bard to sing.',
    canTarget: (user, cell) => Hex.same(cell, user) && alliesNear(user, user, 2).some(a => !hasStatus(a, 'haste')),
    area: user => Hex.all.filter(c => Hex.distance(user, c) <= 2),
    async perform(user) {
      const foot = footOf(user);
      user.swing = 0.5;
      await Fx.effect(420, (g, p) => {
        for (let i = 0; i < 6; i++) {
          const a = i * 1.05 + p * 7, r = 18 + p * 64;
          g.fillStyle = `rgba(150,230,255,${1 - p})`; g.font = font(15, 800); g.textAlign = 'center';
          g.fillText(i % 2 ? '♪' : '»', foot.x + Math.cos(a) * r, foot.y - 26 + Math.sin(a) * r * 0.6);
        }
      });
      user.swing = 0;
      for (const ally of alliesNear(user, user, 2)) addStatus(ally, 'haste', 2);
      if (battle.active === user && !battle.hasMoved) battle.movesLeft += 2;      // the Bard feels it at once
    },
  },

  /* ---- Druid ---- */
  brambles: {
    name: 'Bramble Patch', cooldown: 4,
    summary: 'Thorns burst from a hex and its neighbours for 2 rounds: slow to cross and painful for enemies.',
    description: 'Range 2–4. Thorny brambles cover a hex and its neighbours for 2 rounds. Enemies need 2 movement to enter each one, and take 2 damage (plus skill power) whenever they start a turn in them. They never hurt your party.',
    canTarget: (user, cell) => { const d = Hex.distance(user, cell); return isFloor(cell) && d >= 2 && d <= 4 && hasLineOfSight(user, cell); },
    area: (user, cell) => [cell, ...Hex.neighbors(cell)].filter(isFloor),
    simCells: user => cellsNearEnemies(user, 1),
    async perform(user, cell) {
      const to = Hex.center(cell);
      faceToward(user, to.x);
      user.swing = 0.6;
      Sound.play('thorn', { x: user.x });
      const area = this.area(user, cell);
      for (const c of area) {
        const p = Hex.center(c);
        Fx.burst(p.x, p.y, { count: 9, color: '#6aa84a', speed: 70, life: 0.7, size: 3, gravity: -40 });
        battle.brambles = (battle.brambles || []).filter(b => !Hex.same(b, c));
        battle.brambles.push({ c: c.c, r: c.r, roundsLeft: 2, damage: 2 + user.stats.power, team: user.team });
      }
      await Fx.wait(280);
      user.swing = 0;
    },
  },
  barkskin: {
    name: 'Barkskin', cooldown: 3,
    summary: 'You or an ally within 3 grows bark: +3 armour and Regenerate 2 HP a turn, for 2 turns.',
    description: 'You or an ally within 3 hexes: skin like bark for 2 turns, +3 armour, and Regenerating 2 HP (plus half skill power) at the start of each turn.',
    canTarget: (user, cell) => { const t = unitAt(cell); return !!t && t.team === user.team && Hex.distance(user, cell) <= 3 && !hasStatus(t, 'bark'); },
    area: (user, cell) => [cell],
    simCells: user => livingUnits(user.team).map(u => ({ c: u.c, r: u.r })),
    async perform(user, cell) {
      const target = unitAt(cell), body = bodyOf(target);
      if (target !== user) faceToward(user, body.x);
      user.swing = 0.6;
      Fx.burst(body.x, body.y, { count: 22, color: '#a8784a', speed: 80, life: 0.7, size: 3.5, gravity: -30 });
      await Fx.wait(240);
      user.swing = 0;
      addStatus(target, 'bark', 2);
      addStatus(target, 'regen', 2, 2 + Math.floor(user.stats.power / 2));
    },
  },

  /* ---- Necromancer ---- */
  curse: {
    name: 'Curse', cooldown: 3,
    summary: 'Attack as usual with a curse: for 3 turns the target takes 3 more damage from every hit.',
    description: 'An enemy you could attack: attack it as usual, and it is Cursed for 3 turns, taking 3 more damage (plus half skill power) from every hit, from anyone.',
    canTarget: (user, cell) => canAttack(user, cell) && !hasStatus(unitAt(cell), 'cursed'),
    area: (user, cell) => [cell],
    async perform(user, cell) {
      const target = unitAt(cell), body = bodyOf(target);
      await basicAttack(user, target);
      if (target.dead) return;
      Fx.burst(body.x, body.y - 10, { count: 24, color: '#7a4ab8', speed: 90, life: 0.7, size: 3, gravity: -40 });
      addStatus(target, 'cursed', 3, 3 + Math.floor(user.stats.power / 2));
    },
  },
  corpseBlast: {
    name: 'Corpse Blast', cooldown: 3,
    summary: 'Make a fallen enemy within 4 burst: damage and poison to every enemy around it.',
    description: 'The body of a fallen enemy within 4 hexes bursts: every enemy on or next to it takes 5 damage (plus skill power) and is Poisoned for 2 turns (2 a turn). Each body bursts only once.',
    corpseAt: cell => battle.units.find(u => u.dead && u.team === 'enemy' && !u.blasted && Hex.same(u, cell) && tileAt(u) !== TILE.PIT) || null,
    canTarget: (user, cell) => Hex.distance(user, cell) <= 4 && !!TALENTS.corpseBlast.corpseAt(cell) && enemiesNear(user, cell, 1).length > 0,
    area: (user, cell) => [cell, ...Hex.neighbors(cell)],
    simCells: user => battle.units.filter(u => u.dead && u.team !== user.team).map(u => ({ c: u.c, r: u.r })),
    async perform(user, cell) {
      this.corpseAt(cell).blasted = true;
      const to = Hex.center(cell);
      faceToward(user, to.x);
      user.swing = 0.7;
      Sound.play('burst', { x: to.x });
      Fx.burst(to.x, to.y - 10, { count: 50, color: '#9a6ad8', speed: 210, life: 0.8, size: 4.5, gravity: 80 });
      Fx.burst(to.x, to.y - 10, { count: 20, color: '#b0e05a', speed: 120, life: 0.6, size: 3 });
      Fx.addShake(7);
      await Fx.wait(200);
      user.swing = 0;
      for (const enemy of enemiesNear(user, cell, 1)) {
        await dealDamage(enemy, 5 + user.stats.power, { label: 'BLAST', color: '#c08aff' });
        if (!enemy.dead) enemy.poison = { damage: 2, turns: 2 };
      }
    },
  },
};

/** The two talents each class chooses between at level 5. */
const CLASS_TALENTS = {
  fighter: ['challenge', 'sweep'],
  rogue: ['shadowstep', 'envenom'],
  ranger: ['pinningShot', 'kickRoll'],
  mage: ['frostRay', 'blink'],
  cleric: ['sanctuary', 'holyLight'],
  paladin: ['guardian', 'layOnHands'],
  barbarian: ['leap', 'reckless'],
  monk: ['pressurePoint', 'windStep'],
  bard: ['mockery', 'haste'],
  druid: ['brambles', 'barkskin'],
  necromancer: ['curse', 'corpseBlast'],
};


/**
 * Ultimates: one per class, learned at ULTIMATE_LEVEL, usable once per battle (the U command).
 * Same shape as TALENTS, plus:
 *   simBonus(user, cell) – optional: value the bot can't see on the board right after (an extra turn to come)
 *   free                 – using it doesn't spend the hero's action: they can still attack or use a skill
 */
const ULTIMATE_LEVEL = 8;

/** The free hex nearest to `cell` where `unit` could stand (the cell itself if it is free). */
function nearestFreeCell(unit, cell) {
  let best = null, bestD = Infinity;
  for (const c of Hex.all) {
    if (!canStandOn(unit, c) || tileAt(c) === TILE.PIT) continue;
    const d = Hex.distance(c, cell);
    if (d < bestD) { best = c; bestD = d; }
  }
  return best;
}

/** The direction that takes `unit` furthest from `origin` in one step. */
function awayFrom(origin, unit) {
  let best = -1, bestD = -1;
  for (let dir = 0; dir < 6; dir++) {
    const n = Hex.neighbor(unit, dir), d = Hex.distance(n, origin);
    if (d > bestD) { best = dir; bestD = d; }
  }
  return best;
}

/** A big golden flash: every ultimate starts with one, so the moment reads. */
async function ultimateFlash(user, color) {
  const body = bodyOf(user);
  Fx.floatText(body.x, body.y - 74, 'ULTIMATE', color, true);
  Fx.burst(body.x, body.y - 10, { count: 40, color, speed: 160, life: 0.7, size: 3.5, gravity: -40 });
  Fx.addShake(5);
  user.swing = 0.9;
  await Fx.wait(260);
  user.swing = 0;
}

const ULTIMATES = {
  shieldWall: {
    name: 'Shield Wall', posDependent: true, simCells: selfCell,
    description: 'The Fighter slams the shield into every adjacent enemy (half weapon damage, and Stunned), then for 2 turns gains +3 armour while every ally within 2 hexes gains a Ward that soaks up 10 damage (plus skill power). Enemies within 3 are Taunted. Click the Fighter to use it.',
    canTarget: (user, cell) => Hex.same(cell, user),
    area: user => Hex.all.filter(c => Hex.distance(user, c) <= 3),
    async perform(user) {
      await ultimateFlash(user, '#8ad8ff');
      for (const enemy of enemiesNear(user, user, 1)) {
        await dealDamage(enemy, Math.ceil(user.stats.attack.damage / 2), { label: 'SLAM' });
        if (!enemy.dead) addStatus(enemy, 'stun', 1);
      }
      addStatus(user, 'fortified', 2, 3);
      for (const ally of alliesNear(user, user, 2)) if (ally !== user) addStatus(ally, 'ward', 2, 10 + user.stats.power);
      for (const enemy of enemiesNear(user, user, 3)) { enemy.tauntedBy = user.id; addStatus(enemy, 'taunt', 1); }
    },
  },

  assassinate: {
    name: 'Assassinate', posDependent: true,
    description: 'Adjacent enemy: a killing blow for three times your weapon damage, ignoring armour. Anything but a boss that is at half health or less dies outright.',
    canTarget: adjacentEnemy,
    area: (user, cell) => [cell],
    async perform(user, cell) {
      const target = unitAt(cell);
      await ultimateFlash(user, '#b57bff');
      await lunge(user, target);
      if (!target.def.boss && target.hp <= target.maxHp / 2) {
        const body = bodyOf(target);
        Fx.floatText(body.x, body.y - 50, 'ASSASSINATED', '#ff5a5a', true);
        await dealDamage(target, target.hp, { ignoreArmor: true, label: 'EXECUTE', color: '#ff5a5a' });
      } else await dealDamage(target, user.stats.attack.damage * 3, { ignoreArmor: true, label: 'ASSASSINATE', color: '#ff5a5a' });
      await recoil(user);
    },
  },

  rainOfArrows: {
    name: 'Rain of Arrows',
    description: 'A hex in line of sight up to 1 beyond your bow\'s range: arrows rain on it and every hex within 2 of it. Every enemy there takes your weapon damage. Your party is never hit.',
    canTarget: (user, cell) => { const d = Hex.distance(user, cell); return tileAt(cell) !== TILE.WALL && d >= 2 && d <= user.stats.attack.maxRange + 1 && hasLineOfSight(user, cell); },
    area: (user, cell) => Hex.all.filter(c => Hex.distance(c, cell) <= 2),
    simCells: user => livingUnits().filter(u => isEnemyOf(user, u)).map(u => ({ c: u.c, r: u.r })),
    async perform(user, cell) {
      await ultimateFlash(user, '#9aff7a');
      const area = this.area(user, cell);
      faceToward(user, Hex.center(cell).x);
      Sound.play('bow', { x: user.x });
      await Promise.all(area.map(async (c, i) => {
        const pos = Hex.center(c);
        await Fx.wait((i % 7) * 50);
        await Fx.effect(260, (g, p) => drawArrow(g, lerp(pos.x - 40, pos.x, p), lerp(pos.y - 200, pos.y, p), Math.atan2(200, 40)));
        Fx.burst(pos.x, pos.y, { count: 4, color: '#e8d9a8', speed: 60, life: 0.3, size: 2 });
      }));
      Fx.addShake(6);
      const hit = new Set(area.map(c => unitAt(c)).filter(u => isEnemyOf(user, u)));
      for (const enemy of hit) await dealDamage(enemy, user.stats.attack.damage, { label: 'ARROWS' });
    },
  },

  chainLightning: {
    name: 'Chain Lightning',
    description: 'Enemy within 4 hexes in line of sight: lightning for your weapon damage (plus skill power), then it leaps to the nearest unhit enemy within 2, up to four enemies in all. Anyone standing in water takes double.',
    canTarget: (user, cell) => { const d = Hex.distance(user, cell); return isEnemyOf(user, unitAt(cell)) && d >= 1 && d <= 4 && hasLineOfSight(user, cell); },
    area: (user, cell) => ULTIMATES.chainLightning.chain(user, cell).map(u => ({ c: u.c, r: u.r })),
    chain(user, cell) {
      const hit = [unitAt(cell)];
      while (hit.length < 4) {
        const last = hit[hit.length - 1];
        const next = livingUnits().filter(u => isEnemyOf(user, u) && !hit.includes(u) && Hex.distance(u, last) <= 2)
          .sort((a, b) => Hex.distance(a, last) - Hex.distance(b, last))[0];
        if (!next) break;
        hit.push(next);
      }
      return hit;
    },
    async perform(user, cell) {
      await ultimateFlash(user, '#bfe8ff');
      const chain = this.chain(user, cell);
      let from = bodyOf(user);
      faceToward(user, bodyOf(chain[0]).x);
      for (const enemy of chain) {
        const to = bodyOf(enemy), a = from;
        Sound.play('bolt', { x: to.x });
        await Fx.effect(160, (g, p) => {
          g.strokeStyle = `rgba(200,240,255,${1 - p * 0.5})`; g.lineWidth = 3;
          g.beginPath(); g.moveTo(a.x, a.y);
          for (let i = 1; i <= 6; i++) g.lineTo(lerp(a.x, to.x, i / 6) + (i < 6 ? rand(-9, 9) : 0), lerp(a.y, to.y, i / 6) + (i < 6 ? rand(-9, 9) : 0));
          g.stroke();
        });
        const wet = tileAt(enemy) === TILE.WATER;
        await dealDamage(enemy, (user.stats.attack.damage + user.stats.power) * (wet ? 2 : 1), { label: wet ? 'SHOCK ×2' : 'SHOCK', color: '#bfe8ff' });
        from = to;
      }
    },
  },

  miracle: {
    name: 'Miracle', posDependent: false, simCells: selfCell,
    description: 'Every fallen ally rises again with 40% of their health, and every living ally heals 8 HP (plus 2 per point of skill power) and is cured of every ailment. Click the Cleric to use it.',
    canTarget: (user, cell) => Hex.same(cell, user) && battle.units.some(u => u.team === user.team && (u.dead || u.hp < u.maxHp || hasBadStatus(u))),
    area: user => [{ c: user.c, r: user.r }],
    async perform(user) {
      await ultimateFlash(user, '#fff2b0');
      for (const ally of battle.units.filter(u => u.team === user.team && u.dead)) {
        const spot = nearestFreeCell(ally, ally);
        if (!spot) continue;
        placeUnit(ally, spot);
        Object.assign(ally, { dead: false, alpha: 1, scale: 1, fall: 0, hurt: 0, action: null, swing: 0, hp: Math.max(1, Math.round(ally.maxHp * 0.4)), poison: null, status: {}, rootedTurns: 0, offsetX: 0, offsetY: 0 });
        const body = bodyOf(ally);
        Fx.burst(body.x, body.y, { count: 40, color: '#fff2b0', speed: 120, life: 0.9, size: 3.5, gravity: -80 });
        Fx.floatText(body.x, body.y - 50, 'RISES!', '#fff2b0', true);
        logMessage(`${ally.name} rises again!`);
      }
      for (const ally of livingUnits(user.team)) { cleanse(ally); await healUnit(ally, 8 + 2 * user.stats.power, '#fff2b0'); }
    },
  },

  consecrate: {
    name: 'Consecration', posDependent: true, simCells: selfCell,
    description: 'The ground around the Paladin is made holy for 3 rounds: enemies next to the Paladin take half your weapon damage (plus skill power) at once, and on those 7 hexes enemies take 4 holy damage (plus skill power) at the start of each turn while allies heal 4 (plus skill power). Click the Paladin to use it.',
    canTarget: (user, cell) => Hex.same(cell, user),
    area: user => [{ c: user.c, r: user.r }, ...Hex.neighbors(user)],
    async perform(user) {
      await ultimateFlash(user, '#ffe08a');
      const area = this.area(user).filter(isFloor);
      battle.hallowed = (battle.hallowed || []).filter(h => !area.some(c => Hex.same(c, h)));
      for (const c of area) {
        battle.hallowed.push({ c: c.c, r: c.r, roundsLeft: 3, damage: 4 + user.stats.power, heal: 4 + user.stats.power, team: user.team });
        const p = Hex.center(c);
        Fx.burst(p.x, p.y, { count: 10, color: '#ffe08a', speed: 70, life: 0.7, size: 3, gravity: -60 });
      }
      for (const enemy of enemiesNear(user, user, 1)) await dealDamage(enemy, Math.ceil(user.stats.attack.damage / 2) + user.stats.power, { ignoreArmor: true, label: 'HOLY', color: '#ffe08a' });
    },
  },

  rage: {
    name: 'Rage', posDependent: true,
    description: 'Adjacent enemy: fly into a rage and attack twice (the second blow finds another adjacent enemy if the first falls). Until the end of your next turn you can\'t be stunned or slowed, and on that turn everything you deal hits 50% harder.',
    canTarget: adjacentEnemy,
    area: (user, cell) => [cell],
    async perform(user, cell) {
      await ultimateFlash(user, '#ff5a3a');
      if (user.status) { delete user.status.stun; delete user.status.slow; }
      user.slowNow = false;
      const first = unitAt(cell);
      await basicAttack(user, first);
      const second = !first.dead ? first : Hex.neighbors(user).map(c => unitAt(c)).find(u => isEnemyOf(user, u));
      if (second && !user.dead) { await Fx.wait(120); await basicAttack(user, second); }
      addStatus(user, 'rage', 2);
    },
  },

  quiveringPalm: {
    name: 'Quivering Palm', posDependent: true,
    description: 'Adjacent enemy: attack it as usual, and set a deadly vibration in its body. At the start of its next turn it takes four times your weapon damage, ignoring armour. Bosses too.',
    canTarget: adjacentEnemy,
    area: (user, cell) => [cell],
    async perform(user, cell) {
      const target = unitAt(cell);
      await ultimateFlash(user, '#ffd35a');
      await basicAttack(user, target);
      if (!target.dead) addStatus(target, 'doom', 1, user.stats.attack.damage * 4);
    },
  },

  encore: {
    name: 'Encore', free: true,
    description: 'Doesn\'t use your action. An ally within 4 hexes takes an extra turn straight after this one, with its skill and talent recharged.',
    canTarget: (user, cell) => { const t = unitAt(cell); return !!t && t !== user && t.team === user.team && Hex.distance(user, cell) <= 4; },
    area: (user, cell) => [cell],
    simCells: user => livingUnits(user.team).filter(u => u !== user).map(u => ({ c: u.c, r: u.r })),
    // The extra turn is worth about one good hit and a skill, but only if the ally can reach someone to hit.
    simBonus: (user, cell) => {
      const t = unitAt(cell);
      if (!t) return 0;
      const reach = moveBudget(t) + t.stats.attack.maxRange;
      return livingUnits().some(u => isEnemyOf(t, u) && Hex.distance(u, t) <= reach) ? 24 + t.stats.attack.damage * 3 : 0;
    },
    async perform(user, cell) {
      const target = unitAt(cell), body = bodyOf(target);
      await ultimateFlash(user, '#ff9ad8');
      Fx.floatText(body.x, body.y - 60, 'ENCORE!', '#ff9ad8', true);
      Fx.burst(body.x, body.y, { count: 30, color: '#ff9ad8', speed: 120, life: 0.7, size: 3 });
      battle.turnOrder.splice(battle.turnIndex + 1, 0, target);
      target.cooldown = 0; target.talentCooldown = 0;
      logMessage(`${target.name} takes an encore turn!`);
    },
  },

  earthquake: {
    name: 'Earthquake', posDependent: true, simCells: selfCell,
    description: 'The ground heaves: every enemy within 3 hexes takes half your weapon damage (plus skill power), is knocked a hex away from the Druid (pits kill, walls crush) and is Slowed for 2 turns. Click the Druid to use it.',
    canTarget: (user, cell) => Hex.same(cell, user) && enemiesNear(user, user, 3).length > 0,
    area: user => Hex.all.filter(c => Hex.distance(user, c) <= 3),
    async perform(user) {
      await ultimateFlash(user, '#b8a080');
      Sound.play('burst', { x: user.x });
      Fx.addShake(12);
      for (const c of this.area(user)) { const p = Hex.center(c); Fx.burst(p.x, p.y, { count: 4, color: '#8a7050', speed: 60, life: 0.5, size: 3, gravity: 100 }); }
      const hit = enemiesNear(user, user, 3).sort((a, b) => Hex.distance(b, user) - Hex.distance(a, user));   // the far ones first, so they make room
      for (const enemy of hit) {
        await dealDamage(enemy, Math.ceil(user.stats.attack.damage / 2) + user.stats.power, { label: 'QUAKE', color: '#d8b880' });
        if (enemy.dead) continue;
        await push(enemy, awayFrom(user, enemy));
        if (!enemy.dead) addStatus(enemy, 'slow', 2);
      }
    },
  },

  soulHarvest: {
    name: 'Soul Harvest', posDependent: false, simCells: selfCell,
    description: 'Every enemy on the board takes your weapon damage, ignoring armour: half as much again if it is poisoned, rooted, stunned, slowed, weakened, cursed or taunted. You heal half of all you reap. Click the Necromancer to use it.',
    canTarget: (user, cell) => Hex.same(cell, user),
    area: user => livingUnits().filter(u => isEnemyOf(user, u)).map(u => ({ c: u.c, r: u.r })),
    async perform(user) {
      await ultimateFlash(user, '#9a6ad8');
      let reaped = 0;
      for (const enemy of livingUnits().filter(u => isEnemyOf(user, u))) {
        const before = enemy.hp, from = bodyOf(enemy), to = bodyOf(user), afflicted = hasBadStatus(enemy);
        Fx.effect(380, (g, p) => ball(g, lerp(from.x, to.x, p), lerp(from.y, to.y, p) - Math.sin(p * Math.PI) * 30, 4, `rgba(192,138,255,${1 - p * 0.5})`));
        await dealDamage(enemy, Math.round(user.stats.attack.damage * (afflicted ? 1.5 : 1)), { ignoreArmor: true, label: 'REAPED', color: '#c08aff' });
        reaped += before - Math.max(0, enemy.hp);
      }
      if (reaped > 0) await healUnit(user, Math.ceil(reaped / 2), '#c08aff');
    },
  },
};

/** Each class's ultimate. */
const CLASS_ULTIMATES = {
  fighter: 'shieldWall', rogue: 'assassinate', ranger: 'rainOfArrows', mage: 'chainLightning', cleric: 'miracle',
  paladin: 'consecrate', barbarian: 'rage', monk: 'quiveringPalm', bard: 'encore', druid: 'earthquake', necromancer: 'soulHarvest',
};

/** The ability behind the Skill, Talent or Ultimate command for a unit. */
const abilityFor = (unit, command) => (command === 'talent' ? TALENTS[unit.stats.talent] : command === 'ultimate' ? ULTIMATES[unit.stats.ultimate] : SKILLS[unit.def.skill]);

/** Restore HP with a glow and a green number. */
async function healUnit(target, amount, color = '#7dff9a') {
  const healed = Math.min(amount, target.maxHp - target.hp);
  if (healed <= 0) return 0;
  if (healed >= 3) Sound.play('heal', { x: target.x });
  target.hp += healed;
  const body = bodyOf(target);
  Fx.burst(body.x, body.y, { count: 18, color, speed: 80, life: 0.7, size: 3, gravity: -60 });
  Fx.floatText(body.x, body.y - (target.def.large ? 44 : 32), `+${healed}`, color, true);
  await Fx.wait(220);
  return healed;
}

const SKILLS = {
  shieldBash: {
    name: 'Shield Bash', cooldown: 3,
    description: 'Adjacent enemy: 3 dmg and pushed 1 hex directly away. Into a pit = instant kill. Into a wall or unit = +3 crush damage, and it is Stunned for its next turn.',
    canTarget: (user, cell) => isEnemyOf(user, unitAt(cell)) && Hex.distance(user, cell) === 1,
    area: (user, cell) => [cell],
    async perform(user, cell) {
      const target = unitAt(cell);
      const dir = Hex.directionTo(user, target);
      await lunge(user, target);
      await dealDamage(target, 3 + user.stats.power);
      if (!target.dead && await push(target, dir) === 'crushed' && !target.dead) addStatus(target, 'stun', 1);
      await recoil(user);
    },
  },

  spikeTrap: {
    name: 'Spike Trap', cooldown: 2,
    description: 'Place a trap on an empty hex within 3. The first enemy to step on it takes 6 damage and stops.',
    canTarget: (user, cell) => {
      const d = Hex.distance(user, cell);
      return d >= 1 && d <= 3 && isFloor(cell) && !unitAt(cell) && !battle.traps.some(t => Hex.same(t, cell));
    },
    area: (user, cell) => [cell],
    async perform(user, cell) {
      battle.traps.push({ c: cell.c, r: cell.r, damage: RULES.trapDamage + user.stats.power });
      const pos = Hex.center(cell);
      Fx.burst(pos.x, pos.y, { count: 14, color: '#cfd2e0', speed: 90, life: 0.4, size: 2.5 });
      Fx.floatText(pos.x, pos.y - 24, 'Trap set', '#cfd2e0');
      await Fx.wait(250);
    },
  },

  volley: {
    name: 'Volley', cooldown: 3,
    description: 'Range 5, line of sight. 3 dmg to the target and the hexes directly behind it.',
    canTarget: (user, cell) => {
      const d = Hex.distance(user, cell);
      return isEnemyOf(user, unitAt(cell)) && d >= 2 && d <= 5 && hasLineOfSight(user, cell);
    },
    area: (user, cell) => {
      const d = Hex.distance(user, cell);
      return [cell, ...Hex.neighbors(cell).filter(n => Hex.distance(user, n) > d)];
    },
    async perform(user, cell) {
      const area = this.area(user, cell);
      faceToward(user, Hex.center(cell).x);
      await Promise.all(area.map(async (c, i) => {
        const pos = Hex.center(c);
        await Fx.wait(i * 80);
        await Fx.effect(280, (g, p) =>
          drawArrow(g, lerp(pos.x - 45, pos.x, p), lerp(pos.y - 190, pos.y, p), Math.atan2(190, 45)));
        Fx.burst(pos.x, pos.y, { count: 5, color: '#e8d9a8', speed: 60, life: 0.3, size: 2 });
      }));
      const hit = new Set(area.map(c => unitAt(c)).filter(u => isEnemyOf(user, u)));
      for (const enemy of hit) await dealDamage(enemy, 3 + user.stats.power);
    },
  },

  fireball: {
    name: 'Fireball', cooldown: 3,
    description: 'Range 2–4. 5 dmg to a hex and its six neighbours, and sets the ground on fire for 2 rounds. Hurts your own party too!',
    canTarget: (user, cell) => {
      const d = Hex.distance(user, cell);
      return tileAt(cell) !== TILE.WALL && d >= 2 && d <= 4 && hasLineOfSight(user, cell);
    },
    area: (user, cell) => [cell, ...Hex.neighbors(cell)],
    async perform(user, cell) {
      const from = bodyOf(user), to = Hex.center(cell);
      faceToward(user, to.x);
      await Fx.effect(380, (g, p) => {
        const x = lerp(from.x, to.x, p), y = lerp(from.y, to.y, p) - Math.sin(p * Math.PI) * 34;
        drawGlow(g, x, y, 18, '#ffb347', 'rgba(255,80,20,0)');
        Fx.burst(x, y, { count: 2, color: '#ff8a30', speed: 40, life: 0.5, size: 3.5 });
      });
      Fx.burst(to.x, to.y - 8, { count: 60, color: '#ff9a3c', speed: 230, life: 0.8, size: 5 });
      Fx.burst(to.x, to.y - 8, { count: 30, color: '#ffe08a', speed: 140, life: 0.5, size: 4 });
      Fx.addShake(9);
      Fx.effect(420, (g, p) => {
        g.strokeStyle = `rgba(255,170,60,${1 - p})`;
        g.lineWidth = 6 * (1 - p) + 1;
        g.beginPath(); g.ellipse(to.x, to.y, Hex.S * 2.2 * p, Hex.S * 2.2 * p * Hex.K, 0, 0, TAU); g.stroke();
      });

      const area = this.area(user, cell);
      area.forEach(setFire);
      await Fx.wait(120);
      const hit = new Set(area.map(c => unitAt(c)).filter(Boolean));
      for (const unit of hit) await dealDamage(unit, 5 + user.stats.power, { color: '#ff9a3c' });
    },
  },

  mend: {
    name: 'Mend Wounds', cooldown: 2,
    description: 'Heal yourself or an ally within 3 hexes for 8 HP, plus 2 per point of skill power. Cures poison, stuns, slows and weakness, and leaves a Ward that soaks up the next 4 damage (plus skill power) for 2 turns.',
    canTarget: (user, cell) => {
      const t = unitAt(cell);
      return !!t && t.team === user.team && Hex.distance(user, cell) <= 3 && (t.hp < t.maxHp || hasBadStatus(t) || !hasStatus(t, 'ward'));
    },
    area: (user, cell) => [cell],
    async perform(user, cell) {
      const target = unitAt(cell), from = bodyOf(user), to = bodyOf(target);
      faceToward(user, to.x);
      user.swing = 0.6;
      await Fx.effect(260, (g, p) => {
        g.strokeStyle = `rgba(255,224,138,${1 - p})`; g.lineWidth = 3;
        g.beginPath(); g.moveTo(from.x, from.y - 10); g.lineTo(lerp(from.x, to.x, Math.min(1, p * 2)), lerp(from.y - 10, to.y, Math.min(1, p * 2))); g.stroke();
      });
      user.swing = 0;
      cleanse(target);
      await healUnit(target, 8 + 2 * user.stats.power, '#ffe08a');
      addStatus(target, 'ward', 2, 4 + user.stats.power);
    },
  },

  smite: {
    name: 'Holy Smite', cooldown: 3,
    description: 'Adjacent enemy: 6 holy damage that ignores armour, and it is Weakened for 2 turns. You heal for half the damage dealt.',
    canTarget: (user, cell) => isEnemyOf(user, unitAt(cell)) && Hex.distance(user, cell) === 1,
    area: (user, cell) => [cell],
    async perform(user, cell) {
      const target = unitAt(cell), before = target.hp, body = bodyOf(target);
      await lunge(user, target);
      Fx.burst(body.x, body.y - 20, { count: 30, color: '#ffe08a', speed: 150, life: 0.6, size: 3.5 });
      await dealDamage(target, 6 + user.stats.power, { ignoreArmor: true, label: 'SMITE', color: '#ffe08a' });
      if (!target.dead) addStatus(target, 'weak', 2);
      await recoil(user);
      const dealt = before - Math.max(0, target.hp);
      if (dealt > 0) await healUnit(user, Math.ceil(dealt / 2), '#ffe08a');
    },
  },

  whirlwind: {
    name: 'Whirlwind', cooldown: 3,
    description: 'Spin and strike every adjacent enemy for 4 damage. Click the Barbarian to use it.',
    canTarget: (user, cell) => Hex.same(cell, user) && Hex.neighbors(user).some(n => isEnemyOf(user, unitAt(n))),
    area: user => Hex.neighbors(user),
    async perform(user) {
      const foot = footOf(user);
      await Fx.effect(380, (g, p) => {
        user.facing = Math.sin(p * Math.PI * 6) > 0 ? 1 : -1;
        g.strokeStyle = `rgba(230,230,240,${0.8 * (1 - p)})`; g.lineWidth = 4;
        g.beginPath(); g.ellipse(foot.x, foot.y - 14, Hex.S * (0.6 + p), Hex.S * (0.6 + p) * Hex.K, 0, p * 6, p * 6 + 4); g.stroke();
      });
      const targets = Hex.neighbors(user).map(c => unitAt(c)).filter(u => isEnemyOf(user, u));
      for (const t of targets) await dealDamage(t, 4 + user.stats.power);
    },
  },

  flurry: {
    name: 'Flurry of Blows', cooldown: 2,
    description: 'Adjacent enemy: three quick blows of 3 damage each (armour applies to each). If it is still standing, it is Stunned for its next turn.',
    canTarget: (user, cell) => isEnemyOf(user, unitAt(cell)) && Hex.distance(user, cell) === 1,
    area: (user, cell) => [cell],
    async perform(user, cell) {
      const target = unitAt(cell);
      for (let i = 0; i < 3 && !target.dead; i++) {
        await lunge(user, target);
        await dealDamage(target, 3 + Math.floor(user.stats.power / 2));
        await recoil(user);
      }
      if (!target.dead) addStatus(target, 'stun', 1);
    },
  },

  song: {
    name: 'Rallying Song', cooldown: 3,
    description: 'Heal yourself and every ally within 2 hexes for 4 HP, plus skill power, and they Regenerate 2 HP a turn for 2 turns. Click the Bard to sing.',
    canTarget: (user, cell) => Hex.same(cell, user) && livingUnits(user.team).some(a => Hex.distance(user, a) <= 2 && (a.hp < a.maxHp || !hasStatus(a, 'regen'))),
    area: user => Hex.all.filter(c => Hex.distance(user, c) <= 2),
    async perform(user) {
      const foot = footOf(user);
      user.swing = 0.5;
      await Fx.effect(500, (g, p) => {
        for (let i = 0; i < 5; i++) {
          const a = i * 1.3 + p * 4, r = 20 + p * 60;
          g.fillStyle = `rgba(255,154,216,${1 - p})`;
          g.font = font(16, 800); g.textAlign = 'center';
          g.fillText(i % 2 ? '♪' : '♫', foot.x + Math.cos(a) * r, foot.y - 30 + Math.sin(a) * r * 0.6 - p * 20);
        }
      });
      user.swing = 0;
      const allies = livingUnits(user.team).filter(a => Hex.distance(user, a) <= 2);
      for (const a of allies) { await healUnit(a, 4 + user.stats.power, '#ff9ad8'); addStatus(a, 'regen', 2, 2); }
    },
  },

  entangle: {
    name: 'Entangle', cooldown: 3,
    description: 'Range 2–4. Roots burst from a hex and its neighbours: 3 damage, and enemies there can\'t move on their next turn and are Slowed on the one after.',
    canTarget: (user, cell) => {
      const d = Hex.distance(user, cell);
      return tileAt(cell) !== TILE.WALL && d >= 2 && d <= 4 && hasLineOfSight(user, cell);
    },
    area: (user, cell) => [cell, ...Hex.neighbors(cell)],
    async perform(user, cell) {
      const to = Hex.center(cell);
      faceToward(user, to.x);
      user.swing = 0.6;
      for (const c of this.area(user, cell)) { const p = Hex.center(c); Fx.burst(p.x, p.y, { count: 8, color: '#5aa83a', speed: 70, life: 0.7, size: 3, gravity: -40 }); }
      Fx.addShake(4);
      await Fx.wait(250);
      user.swing = 0;
      const hit = new Set(this.area(user, cell).map(c => unitAt(c)).filter(u => isEnemyOf(user, u)));
      for (const enemy of hit) {
        enemy.rootedTurns = 1;
        await dealDamage(enemy, 3 + user.stats.power, { label: 'ROOTED', color: '#7dff9a' });
        if (!enemy.dead) { enemy.status = enemy.status || {}; enemy.status.slow = { turns: 2, amount: 0 }; }
      }
    },
  },

  drain: {
    name: 'Drain Life', cooldown: 3,
    description: 'Range 1–4, line of sight. 5 damage that ignores armour, you heal as much as you drain, and the target is Weakened for 2 turns.',
    canTarget: (user, cell) => {
      const d = Hex.distance(user, cell);
      return isEnemyOf(user, unitAt(cell)) && d >= 1 && d <= 4 && hasLineOfSight(user, cell);
    },
    area: (user, cell) => [cell],
    async perform(user, cell) {
      const target = unitAt(cell), from = bodyOf(target), to = bodyOf(user), before = target.hp;
      faceToward(user, from.x);
      user.swing = 0.7;
      await Fx.effect(420, (g, p) => {
        for (let i = 0; i < 6; i++) {
          const t = (p + i / 6) % 1;
          ball(g, lerp(from.x, to.x, t) + Math.sin(t * 9 + i) * 6, lerp(from.y, to.y, t) + Math.cos(t * 7 + i) * 6, 3, `rgba(192,138,255,${1 - Math.abs(t - 0.5)})`);
        }
      });
      user.swing = 0;
      await dealDamage(target, 5 + user.stats.power, { ignoreArmor: true, label: 'DRAIN', color: '#c08aff' });
      const dealt = before - Math.max(0, target.hp);
      if (dealt > 0) await healUnit(user, dealt, '#c08aff');
      if (!target.dead) addStatus(target, 'weak', 2);
    },
  },
};
