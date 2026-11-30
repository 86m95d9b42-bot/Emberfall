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
};

const hasStatus = (unit, id) => !!(unit && unit.status && unit.status[id] && unit.status[id].turns > 0);

/** Give a unit a status for `turns` of its own turns. Bosses shrug off stuns (they're slowed instead). */
function addStatus(unit, id, turns, amount = 0) {
  if (!unit || unit.dead) return;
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
/** How far a unit may walk this turn. */
const moveBudget = unit => (slowedNow(unit) ? Math.max(1, unit.stats.move - RULES.slowBy) : unit.stats.move);

/** Count statuses down at the start of a unit's turn. Returns true if it is stunned and loses the turn. */
async function tickStatuses(unit) {
  const st = unit.status || {};
  unit.slowNow = hasStatus(unit, 'slow');
  unit.weakNow = hasStatus(unit, 'weak');
  if (hasStatus(unit, 'regen')) await healUnit(unit, st.regen.amount, STATUS.regen.color);
  let stunned = false;
  if (hasStatus(unit, 'stun')) {
    stunned = true;
    const body = bodyOf(unit);
    Fx.floatText(body.x, body.y - 52, 'STUNNED', STATUS.stun.color);
    logMessage(`${unit.name} is stunned and loses the turn.`);
    await Fx.wait(450);
  }
  for (const id of Object.keys(st)) if (--st[id].turns <= 0) delete st[id];
  return stunned;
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
  await Fx.tween(130, p => {
    attacker.swing = p;
    attacker.offsetX = (b.x - a.x) / len * reachPx * p;
    attacker.offsetY = (b.y - a.y) / len * reachPx * p;
  });
}

async function recoil(attacker) {
  const ox = attacker.offsetX, oy = attacker.offsetY;
  await Fx.tween(140, p => { attacker.offsetX = ox * (1 - p); attacker.offsetY = oy * (1 - p); attacker.swing = 1 - p; });
  attacker.offsetX = attacker.offsetY = 0;
  attacker.swing = 0;
}

const PROJECTILE_SOUNDS = { arrow: 'bow', thorn: 'thorn', shadow: 'shadow', web: 'web', hook: 'whoosh' };
const BLUNT = ['cleric', 'monk', 'ogre', 'bloat'], BITERS = ['spider', 'spiderQueen'];
const meleeSound = unit => (BLUNT.includes(unit.type) ? 'blunt' : BITERS.includes(unit.type) ? 'bite' : unit.type === 'ghost' ? 'chill' : 'blade');

async function fireProjectile(attacker, target, kind) {
  const a = bodyOf(attacker), b = bodyOf(target);
  Sound.play(PROJECTILE_SOUNDS[kind] || 'bolt', { x: a.x });
  faceToward(attacker, b.x);
  attacker.swing = 0.6;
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
}

/**
 * Apply damage with feedback. Armour reduces damage (minimum 1) unless ignoreArmor.
 * Kills the target if it drops to 0.
 */
async function dealDamage(target, amount, { ignoreArmor = false, pierce = 0, label = '', color = null, flanked = false } = {}) {
  const striker = battle.active;                                                   // a weakened attacker hits softer
  if (striker && striker !== target && weakNow(striker) && !['POISON', 'BURN', 'LAVA'].includes(label)) amount = Math.max(1, Math.round(amount * RULES.weakFactor));
  let damage = ignoreArmor ? amount : Math.max(1, amount - Math.max(0, target.stats.armor - pierce));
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
  if (['BURN', 'LAVA', 'FIRE'].includes(label)) target.scorched = true;          // fire stops a Cave Troll regrowing

  const body = bodyOf(target), top = body.y - (target.def.large ? 44 : 32);
  Sound.play(['BURN', 'LAVA', 'FIRE'].includes(label) ? 'burn' : label === 'POISON' ? 'poison' : 'hit',
    { x: body.x, amount: damage, armored: !ignoreArmor && target.stats.armor > 0, flanked });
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
  await Fx.tween(420, p => { unit.alpha = 1 - p; unit.scale = 1 - 0.25 * p; });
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
 * Talents: second skills that heroes can learn at level 5 (see PERKS).
 * Same shape as SKILLS; used with the Talent command (T) on their own cooldown.
 */
const TALENTS = {
  secondWind: {
    name: 'Second Wind', cooldown: 4,
    description: 'Recover 40% of your max HP. Click yourself to use it.',
    canTarget: (user, cell) => Hex.same(cell, user) && user.hp < user.maxHp,
    area: (user, cell) => [cell],
    async perform(user) { await healUnit(user, Math.ceil(user.maxHp * 0.4), '#7dff9a'); },
  },
  shove: {
    name: 'Shove', cooldown: 3,
    description: 'Push an adjacent enemy back two hexes for 2 damage. Pits kill; walls and units crush.',
    canTarget: (user, cell) => isEnemyOf(user, unitAt(cell)) && Hex.distance(user, cell) === 1,
    area: (user, cell) => [cell],
    async perform(user, cell) {
      const target = unitAt(cell), dir = Hex.directionTo(user, target);
      await lunge(user, target);
      await dealDamage(target, 2 + Math.floor(user.stats.power / 2));
      for (let i = 0; i < 2 && !target.dead; i++) await push(target, dir);
      await recoil(user);
    },
  },
  snipe: {
    name: 'Snipe', cooldown: 3,
    description: 'A careful shot with +3 range and +3 damage that ignores armour.',
    canTarget: (user, cell) => {
      const d = Hex.distance(user, cell);
      return isEnemyOf(user, unitAt(cell)) && d >= 1 && d <= user.stats.attack.maxRange + 3 && hasLineOfSight(user, cell);
    },
    area: (user, cell) => [cell],
    async perform(user, cell) {
      const target = unitAt(cell);
      await fireProjectile(user, target, user.stats.attack.projectile || 'arrow');
      await dealDamage(target, user.stats.attack.damage + 3, { ignoreArmor: true, label: 'SNIPE', color: '#ffd35a' });
    },
  },
};

/** The ability behind the Skill or Talent command for a unit. */
const abilityFor = (unit, command) => (command === 'talent' ? TALENTS[unit.stats.talent] : SKILLS[unit.def.skill]);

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
