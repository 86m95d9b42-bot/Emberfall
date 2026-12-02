'use strict';
/* =========================================================================
   8. ENEMY AI
   Each enemy type names a behaviour in its `ai` field. Every behaviour scores
   the hexes it can reach and the heroes it could hit, so enemies focus
   wounded, fragile and healing heroes, look for flanks and avoid fire.
   ========================================================================= */

const HEALER_CLASSES = ['cleric', 'bard', 'paladin', 'druid'];

async function takeEnemyTurn(unit) {
  await Fx.wait(220);
  if (unit.def.boss) {
    await resolveBossPower(unit);
    if (!unit.dead && reinforcementsDue(unit)) await callReinforcements(unit);
  }
  if (unit.dead || checkOutcome()) return;
  if (unit.def.aquatic && tileAt(unit) === TILE.WATER && unit.hp < unit.maxHp) await healUnit(unit, 3, '#5ac8ff');   // Mire Lurkers mend in the water
  if (unit.def.regen) {                                                           // Cave Trolls regrow, unless fire got to them
    if (unit.scorched) { const b = bodyOf(unit); Fx.floatText(b.x, b.y - 50, 'SEARED', '#ff9a3c'); }
    else if (unit.hp < unit.maxHp) await healUnit(unit, unit.def.regen, '#9aff7a');
    unit.scorched = false;
  }

  await (ENEMY_BEHAVIORS[unit.def.ai] || meleeBehavior)(unit);

  if (unit.def.boss && !unit.dead && !checkOutcome()) telegraphBossPower(unit);
  await Fx.wait(160);
}

/** How much an enemy wants to hit this hero: higher for the wounded, the fragile and healers. */
function targetValue(enemy, hero) {
  let value = 10 - (hero.hp / hero.maxHp) * 6;
  if (hero.hp <= enemy.stats.attack.damage) value += 6;          // can finish them off
  if (armorOf(hero) === 0) value += 2;
  if (HEALER_CLASSES.includes(hero.type)) value += 2.5;
  if (tauntedBy(enemy) === hero.id) value += 40;                // a Fighter's Challenge: come and get me
  return value;
}

/** Walking distance to `target` for this unit; ghosts float straight through walls. */
function fieldFor(unit, target) {
  if (!unit.def.phasing) return distanceField(target);
  return Array.from({ length: Hex.rows }, (_, r) => Array.from({ length: Hex.cols }, (_, c) => Hex.distance({ c, r }, target)));
}

const onFire = cell => battle.fires.some(f => Hex.same(f, cell)) || tileAt(cell) === TILE.LAVA;
/** Would standing here burn this unit? (Fire Imps and the Ember King don't care.) */
const burnsHere = (unit, cell) => !unit.def.fireproof && onFire(cell);

/** Would attacking `target` from `cell` flank it (an ally of ours directly behind it)? */
function flankFrom(unit, cell, target) {
  const dir = Hex.directionTo(cell, target);
  if (dir < 0) return false;
  const behind = Hex.neighbor(target, dir);
  const ally = Hex.inBounds(behind) ? unitAt(behind) : null;
  return !!ally && ally !== unit && ally.team === unit.team;
}

function canShootFrom(unit, from, hero) {
  const { minRange, maxRange } = unit.stats.attack;
  const d = Hex.distance(from, hero);
  return d >= minRange && d <= maxRange && hasLineOfSight(from, hero);
}

/** Close in on the best target (or anyone in reach), preferring flanks; then hit the juiciest neighbour. */
async function meleeBehavior(unit) {
  const heroes = livingUnits('hero');
  if (!heroes.length) return;
  if (unit.def.cowardly && unit.hp <= unit.maxHp * 0.3 && livingUnits('enemy').length > 1) return flee(unit);

  let target = null, field = null, best = -Infinity;
  for (const hero of heroes) {
    const f = fieldFor(unit, hero), d = f[unit.r][unit.c];
    const score = targetValue(unit, hero) - (isFinite(d) ? d : 40) * 1.6;
    if (!target || score > best) { target = hero; field = f; best = score; }
  }

  const reach = reachableFrom(unit);
  let dest = null, destScore = Infinity;
  for (const node of reach.values()) {
    if (!canStandOn(unit, node.cell)) continue;
    const adjacent = Hex.distance(node.cell, target) === 1;
    const walk = field[node.cell.r][node.cell.c];
    let score = adjacent ? 0 : 100 + (isFinite(walk) ? walk : 50) * 2;
    if (adjacent && flankFrom(unit, node.cell, target)) score -= 3;
    if (!adjacent && heroes.some(h => Hex.distance(node.cell, h) === 1)) score -= 40;     // someone to hit, at least
    if (unit.def.explodes) score -= heroes.filter(h => Hex.distance(node.cell, h) === 1).length * 4;   // bloats crowd in
    if (unit.def.aquatic && tileAt(node.cell) === TILE.WATER) score -= 4;                              // lurkers keep to the water
    if (burnsHere(unit, node.cell)) score += 30;
    score += node.steps * 0.1;
    if (score < destScore) { dest = node.cell; destScore = score; }
  }
  if (dest && !Hex.same(dest, unit)) await moveAlong(unit, pathTo(reach, dest));
  if (unit.dead) return;

  const victim = livingUnits('hero').filter(h => Hex.distance(unit, h) === 1).sort((a, b) => targetValue(unit, b) - targetValue(unit, a))[0];
  if (victim) { await Fx.wait(100); await basicAttack(unit, victim); }
}

/** Find a spot with a clear shot at the best target, out of sword reach and out of fire. */
async function rangedBehavior(unit) {
  const heroes = livingUnits('hero');
  if (!heroes.length) return;
  const reach = reachableFrom(unit);
  let dest = null, destScore = -Infinity;
  for (const node of reach.values()) {
    if (!canStandOn(unit, node.cell)) continue;
    const nearest = Math.min(...heroes.map(h => Hex.distance(node.cell, h)));
    const shots = heroes.filter(h => canShootFrom(unit, node.cell, h));
    let score = shots.length ? 100 + Math.max(...shots.map(h => targetValue(unit, h))) : -nearest * 4;
    score += nearest === 1 ? -12 : Math.min(nearest, 4) * 2;
    if (burnsHere(unit, node.cell)) score -= 30;
    score -= node.steps * 0.2;
    if (score > destScore) { dest = node.cell; destScore = score; }
  }
  if (dest && !Hex.same(dest, unit)) await moveAlong(unit, pathTo(reach, dest));
  if (unit.dead) return;

  const victim = livingUnits('hero').filter(h => canShootFrom(unit, unit, h)).sort((a, b) => targetValue(unit, b) - targetValue(unit, a))[0];
  if (victim) { await Fx.wait(100); await basicAttack(unit, victim); }
}

/** Badly hurt cowards run for the far side of the board instead of fighting. */
async function flee(unit) {
  const heroes = livingUnits('hero'), reach = reachableFrom(unit);
  let dest = null, destScore = -Infinity;
  for (const node of reach.values()) {
    if (!canStandOn(unit, node.cell)) continue;
    const score = Math.min(...heroes.map(h => Hex.distance(node.cell, h))) - (burnsHere(unit, node.cell) ? 10 : 0);
    if (score > destScore) { dest = node.cell; destScore = score; }
  }
  const body = bodyOf(unit);
  Fx.floatText(body.x, body.y - 34, 'Flees!', '#ffe08a');
  logMessage(`${unit.name} panics and flees!`);
  if (dest && !Hex.same(dest, unit)) await moveAlong(unit, pathTo(reach, dest));
}

const simpleThreat = u => u.stats.attack.damage + (u.def.boss ? 10 : 0);

/** Shamans heal the most wounded ally in range, or ward one near the heroes; otherwise they fight from a distance. */
async function supportBehavior(unit) {
  if (unit.cooldown <= 0) {
    const patient = livingUnits('enemy')
      .filter(a => a.hp < a.maxHp * 0.75 && Hex.distance(unit, a) <= 3)
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (patient) {
      faceToward(unit, patient.x);
      unit.swing = 0.7;
      logMessage(`${unit.name} chants over ${patient.name}.`);
      await Fx.wait(150);
      unit.swing = 0;
      await healUnit(patient, unit.stats.attack.damage + 4, '#7dff9a');
      unit.cooldown = 2;
      return;
    }
    // Nobody badly hurt: ward an ally that's in the thick of the fight.
    const heroes = livingUnits('hero');
    const guard = livingUnits('enemy')
      .filter(a => a !== unit && !hasStatus(a, 'ward') && Hex.distance(unit, a) <= 3 && heroes.some(h => Hex.distance(h, a) <= 2))
      .sort((a, b) => simpleThreat(b) - simpleThreat(a))[0];
    if (guard) {
      faceToward(unit, guard.x);
      unit.swing = 0.7;
      logMessage(`${unit.name} wards ${guard.name}.`);
      const b = bodyOf(guard);
      Fx.burst(b.x, b.y, { count: 16, color: STATUS.ward.color, speed: 70, life: 0.6, size: 3, gravity: -40 });
      await Fx.wait(150);
      unit.swing = 0;
      addStatus(guard, 'ward', 2, 4);
      unit.cooldown = 3;
      return;
    }
  }
  return rangedBehavior(unit);
}

/** Spiders web a distant hero in place, then close in to bite (their bite poisons). */
async function spiderBehavior(unit) {
  if (unit.cooldown <= 0) {
    const prey = livingUnits('hero')
      .filter(h => !h.rootedTurns && Hex.distance(unit, h) >= 2 && Hex.distance(unit, h) <= 4 && hasLineOfSight(unit, h))
      .sort((a, b) => targetValue(unit, b) - targetValue(unit, a))[0];
    if (prey) {
      logMessage(`${unit.name} spits a web at ${prey.name}!`);
      await fireProjectile(unit, prey, 'web');
      prey.rootedTurns = 1;
      await dealDamage(prey, 1, { ignoreArmor: true, label: 'WEBBED', color: '#e8e8ff' });
      unit.cooldown = 3;
      return;
    }
  }
  return meleeBehavior(unit);
}

/** The bonus damage a monster has picked up from depth and difficulty, so its special attacks scale too. */
const extraDamage = unit => unit.stats.attack.damage - unit.def.attack.damage;

/** Goblin Sappers: stay 2–4 hexes away, and bomb the spot that catches the most heroes (and fewest goblins). */
async function bomberBehavior(unit) {
  const heroes = livingUnits('hero'), bomb = unit.def.bomb;
  if (!heroes.length) return;
  const reach = reachableFrom(unit);
  let dest = null, destScore = -Infinity;
  for (const node of reach.values()) {
    if (!canStandOn(unit, node.cell)) continue;
    const d = Math.min(...heroes.map(h => Hex.distance(node.cell, h)));
    let score = d >= bomb.minRange && d <= bomb.maxRange ? 10 - Math.abs(d - 3) : -Math.abs(d - 3) * 2;
    if (burnsHere(unit, node.cell)) score -= 30;
    score -= node.steps * 0.1;
    if (score > destScore) { dest = node.cell; destScore = score; }
  }
  if (dest && !Hex.same(dest, unit)) await moveAlong(unit, pathTo(reach, dest));
  if (unit.dead) return;

  if (unit.cooldown <= 0) {
    let best = null, bestScore = 0;
    for (const cell of Hex.all) {
      const d = Hex.distance(unit, cell);
      if (d < bomb.minRange || d > bomb.maxRange || tileAt(cell) === TILE.WALL) continue;
      const caught = [cell, ...Hex.neighbors(cell)].map(c => unitAt(c)).filter(Boolean);
      const score = caught.filter(u => u.team === 'hero').reduce((s, h) => s + targetValue(unit, h), 0)
        - caught.filter(u => u.team === 'enemy').length * 12;
      if (score > bestScore) { best = cell; bestScore = score; }
    }
    if (best) {
      logMessage(`${unit.name} lobs a bomb!`);
      await lobBomb(unit, best, bomb.damage + extraDamage(unit));
      unit.cooldown = bomb.cooldown;
      return;
    }
  }
  const victim = livingUnits('hero').filter(h => Hex.distance(unit, h) === 1).sort((a, b) => targetValue(unit, b) - targetValue(unit, a))[0];
  if (victim) { await Fx.wait(100); await basicAttack(unit, victim); }
}

async function lobBomb(unit, cell, damage) {
  const from = bodyOf(unit), to = Hex.center(cell);
  faceToward(unit, to.x);
  unit.swing = 0.7;
  Sound.play('whoosh', { x: from.x });
  await Fx.effect(420, (g, p) => {
    const x = lerp(from.x, to.x, p), y = lerp(from.y, to.y, p) - Math.sin(p * Math.PI) * 60;
    ball(g, x, y, 4, '#2a2a2a'); Fx.burst(x, y - 4, { count: 1, color: '#ffd35a', speed: 30, life: 0.3, size: 2 });
  });
  unit.swing = 0;
  Sound.play('burst', { x: to.x });
  Fx.burst(to.x, to.y - 8, { count: 40, color: '#ffb347', speed: 200, life: 0.6, size: 4 });
  Fx.addShake(7);
  const caught = new Set([cell, ...Hex.neighbors(cell)].map(c => unitAt(c)).filter(Boolean));
  for (const u of caught) if (!u.dead) await dealDamage(u, damage, { label: 'BOMB', color: '#ffb347' });
}

/** Gravehooks: hook a hero from 2–4 hexes and drag them closer, then fight like any brute. */
async function hookerBehavior(unit) {
  const hook = unit.def.hook;
  if (unit.cooldown <= 0) {
    const prey = livingUnits('hero')
      .filter(h => { const d = Hex.distance(unit, h); return d >= hook.minRange && d <= hook.maxRange && hasLineOfSight(unit, h); })
      .sort((a, b) => targetValue(unit, b) - targetValue(unit, a))[0];
    if (prey) {
      logMessage(`${unit.name} hurls its hook at ${prey.name}!`);
      await fireProjectile(unit, prey, 'hook');
      await dealDamage(prey, 1 + Math.floor(extraDamage(unit) / 2), { ignoreArmor: true, label: 'HOOKED', color: '#d8d4c0' });
      if (!prey.dead) await dragToward(prey, unit, hook.pull);
      unit.cooldown = hook.cooldown;
      if (!prey.dead && Hex.distance(unit, prey) === 1) { await Fx.wait(100); await basicAttack(unit, prey); }
      return;
    }
  }
  return meleeBehavior(unit);
}

/** Pull `target` up to `steps` hexes along the line toward `puller`; stops at walls, pits and anyone in the way. */
async function dragToward(target, puller, steps) {
  for (let i = 0; i < steps; i++) {
    const line = Hex.line(target, puller);
    const next = line[1];
    if (!next || Hex.same(next, puller) || !isFloor(next) || tileAt(next) === TILE.PIT || unitAt(next)) break;
    const from = { x: target.x, y: target.y }, to = Hex.center(next);
    await Fx.tween(150, p => { target.x = lerp(from.x, to.x, p); target.y = lerp(from.y, to.y, p); });
    placeUnit(target, next);
  }
}

const ENEMY_BEHAVIORS = { melee: meleeBehavior, ranged: rangedBehavior, support: supportBehavior, spider: spiderBehavior, bomber: bomberBehavior, hooker: hookerBehavior };

/* ---- bosses: each marks a danger zone that lands on its next turn ---- */

/** Bosses call for aid when their health drops past each threshold in bossPower.phases (default: once, at half). */
function reinforcementsDue(boss) {
  const phases = boss.def.bossPower.phases || [0.5], done = battle.reinforced || 0;
  return done < phases.length && boss.hp <= boss.maxHp * phases[done];
}

function telegraphBossPower(boss) {
  const heroes = livingUnits('hero');
  if (!heroes.length) return;
  // Aim at the most valuable target, with a little unpredictability; some bosses mark more than one zone.
  const ranked = heroes.sort((a, b) => targetValue(boss, b) - targetValue(boss, a));
  const first = ranked[Math.random() < 0.7 ? 0 : Math.min(1, ranked.length - 1)];
  const targets = [first, ...ranked.filter(h => h !== first)].slice(0, boss.def.bossPower.zones || 1);
  const cells = [];
  for (const t of targets) for (const c of [{ c: t.c, r: t.r }, ...Hex.neighbors(t)]) if (tileAt(c) !== TILE.WALL && !cells.some(o => Hex.same(o, c))) cells.push(c);
  battle.slamWarning = cells;
  logMessage(`${boss.name} ${boss.def.bossPower.verb}: danger zone marked!`);
  Sound.play('warn');
  Tutorial.trigger('bossWarning');
}

async function resolveBossPower(boss) {
  const cells = battle.slamWarning, power = boss.def.bossPower;
  if (!cells) return;
  battle.slamWarning = null;
  logMessage(`${boss.name} unleashes ${power.name}!`);
  Sound.play('slam');
  Fx.addShake(12);
  const points = cells.map(Hex.center);
  await Fx.effect(300, (g, p) => {
    for (const pt of points) { Hex.tracePath(g, pt.x, pt.y); g.fillStyle = power.color + Math.round(140 * (1 - p)).toString(16).padStart(2, '0'); g.fill(); }
  });
  for (const pt of points) Fx.burst(pt.x, pt.y, { count: 6, color: power.color, speed: 110, life: 0.6, size: 4, gravity: 100 });

  const bonus = Math.max(-2, depthDamage(battle.encounter.depth) + difficulty().dmg);
  const victims = new Set(cells.map(c => unitAt(c)).filter(u => u && u.team === 'hero'));
  for (const hero of victims) {
    await dealDamage(hero, power.damage + bonus, { label: power.label, color: power.color });
    if (!hero.dead && power.poison) hero.poison = { ...power.poison };
    if (!hero.dead && power.status) addStatus(hero, power.status.id, power.status.turns, power.status.amount);
  }
  if (power.ignite) cells.forEach(setFire);                // the Ember King's meteors leave the ground burning
  await Fx.wait(150);
}

async function callReinforcements(boss) {
  battle.reinforced = (battle.reinforced || 0) + 1;
  const type = boss.def.bossPower.reinforce;
  logMessage(`${boss.name} calls for aid: ${UNIT_TYPES[type].name}s answer!`);
  Sound.play('roar');
  Fx.addShake(10);
  const body = bodyOf(boss);
  Fx.floatText(body.x, body.y - 70, 'ROAR!', '#ff7a50', true);
  await Fx.wait(350);

  const spots = Hex.all.filter(c => c.c >= ENEMY_ZONE.minC - 1 && tileAt(c) === TILE.FLOOR && !unitAt(c));
  for (let i = 0; i < RULES.reinforcements && spots.length; i++) {
    const helper = scaleEnemy(createUnit(type, takeRandom(spots)), battle.encounter.depth || 1);
    helper.alpha = 0;
    battle.units.push(helper);
    battle.turnOrder.splice(battle.turnIndex + 1, 0, helper);   // acts right after the boss
    Fx.burst(helper.x, helper.y, { count: 20, color: UNIT_TYPES[type].color, speed: 100, life: 0.6 });
    await Fx.tween(250, p => { helper.alpha = p; });
  }
}
