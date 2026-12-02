'use strict';
/* =========================================================================
   9. TURN FLOW & PLAYER COMMANDS
   ========================================================================= */

function startRound() {
  battle.round++;
  battle.turnOrder = livingUnits()
    .map(unit => ({ unit, roll: unit.stats.initiative + Math.random() }))
    .sort((a, b) => b.roll - a.roll)
    .map(entry => entry.unit);
  battle.turnIndex = -1;

  if (battle.round > 1) {
    battle.fires.forEach(f => f.roundsLeft--);
    battle.fires = battle.fires.filter(f => f.roundsLeft > 0);
    (battle.brambles || []).forEach(b => b.roundsLeft--);
    battle.brambles = (battle.brambles || []).filter(b => b.roundsLeft > 0);
    (battle.hallowed || []).forEach(h => h.roundsLeft--);
    battle.hallowed = (battle.hallowed || []).filter(h => h.roundsLeft > 0);
  }
  logMessage(`— Round ${battle.round} —`);
}

/** Sets battle.outcome when one side is wiped out. Returns true if the battle is over. */
function checkOutcome() {
  if (battle.outcome) return true;
  if (!livingUnits('enemy').length) battle.outcome = 'win';
  else if (!livingUnits('hero').length) battle.outcome = 'lose';
  else return false;

  battle.command = 'none';
  battle.outcomeShownAt = performance.now() + (CONFIG.headless ? 0 : paced(900 / fastForward()));
  Sound.play(battle.outcome === 'win' ? 'victory' : 'defeat', { delay: 0.3 });
  clearHighlights();
  return true;
}

function nextLivingUnit() {
  for (;;) {
    battle.turnIndex++;
    if (battle.turnIndex >= battle.turnOrder.length) { startRound(); continue; }
    const unit = battle.turnOrder[battle.turnIndex];
    if (!unit.dead) return unit;
  }
}

/** Run turns until a hero needs input or the battle ends. */
async function advanceTurn() {
  while (!checkOutcome()) {
    const unit = nextLivingUnit();
    battle.active = unit;
    battle.hasMoved = false;
    unit.slowNow = hasStatus(unit, 'slow');      // set again by tickStatuses below; needed for the budget now
    unit.hasteNow = hasStatus(unit, 'haste');
    battle.movesLeft = moveBudget(unit);         // movement can be split: move 1, act, move the rest
    battle.hasActed = false;
    battle.command = 'none';
    battle.busy = true;
    clearHighlights();
    if (unit.cooldown > 0) unit.cooldown--;
    if (unit.talentCooldown > 0) unit.talentCooldown--;
    unit.stuck = (unit.rootedTurns || 0) > 0;                 // Entangle: can't move this turn
    if (unit.stuck) { unit.rootedTurns--; logMessage(`${unit.name} is rooted in place.`); }

    const inLava = tileAt(unit) === TILE.LAVA && !unit.def.phasing;
    if ((battle.fires.some(f => Hex.same(f, unit)) || inLava) && !unit.def.fireproof) {
      logMessage(`${unit.name} burns!`);
      await dealDamage(unit, RULES.burnDamage + (inLava ? 1 : 0), { ignoreArmor: true, label: inLava ? 'LAVA' : 'BURN', color: '#ff8a30' });
      if (checkOutcome()) return;
      if (unit.dead) continue;
    }
    const thorns = !unit.def.phasing && brambleAt(unit, unit);
    if (thorns) {
      logMessage(`${unit.name} is torn by brambles!`);
      await dealDamage(unit, thorns.damage, { ignoreArmor: true, label: 'THORNS', color: '#9aff5a' });
      if (checkOutcome()) return;
      if (unit.dead) continue;
    }
    const holy = (battle.hallowed || []).find(h => Hex.same(h, unit));
    if (holy && holy.team !== unit.team) {
      await dealDamage(unit, holy.damage, { ignoreArmor: true, label: 'HOLY', color: '#ffe08a' });
      if (checkOutcome()) return;
      if (unit.dead) continue;
    } else if (holy) await healUnit(unit, holy.heal, '#ffe08a');
    if (unit.poison) {
      await dealDamage(unit, unit.poison.damage, { ignoreArmor: true, label: 'POISON', color: '#9aff5a' });
      if (unit.poison && --unit.poison.turns <= 0) unit.poison = null;
      if (checkOutcome()) return;
      if (unit.dead) continue;
    }
    if (await tickStatuses(unit)) continue;                  // stunned: the turn is lost (bosses are never stunned)
    if (checkOutcome()) return;
    if (unit.dead) continue;                                 // Quivering Palm

    if (unit.team === 'hero') {
      battle.busy = false;
      battle.command = 'move';
      refreshHighlights();
      Sound.play('turn');
      Tutorial.trigger('battle');
      Tutorial.trigger('move');
      if (battle.round >= 2) Tutorial.trigger('skill');
      return;
    }
    await takeEnemyTurn(unit);
  }
}

const heroInControl = () =>
  !!battle && !battle.busy && !battle.outcome && !!battle.active && battle.active.team === 'hero';

const defaultCommand = () => (!battle.hasMoved ? 'move' : !battle.hasActed ? 'attack' : 'none');

async function endHeroTurn() {
  if (!heroInControl()) return;
  battle.busy = true;
  battle.command = 'none';
  clearHighlights();
  await Fx.wait(120);
  await advanceTurn();
}

/** After a move or action: pick the next sensible command, or end the turn if both are spent. */
async function afterHeroAction() {
  battle.busy = false;
  if (checkOutcome()) return;
  battle.command = defaultCommand();
  refreshHighlights();
  if (battle.hasActed && !battle.hasMoved && !canStillMove()) battle.hasMoved = true;      // nowhere left to go
  const unit = battle.active, freeLeft = unit && unit.stats.ultimate && !unit.ultimateUsed && ULTIMATES[unit.stats.ultimate].free;
  if (battle.hasMoved && battle.hasActed && !freeLeft) {
    await Fx.wait(450);
    await endHeroTurn();
  }
}

function setCommand(command) {
  if (!heroInControl()) return;
  const unit = battle.active;
  if (command === 'move' && battle.hasMoved) return;
  if (command === 'ultimate' && (!unit.stats.ultimate || unit.ultimateUsed)) return;
  const freeUltimate = command === 'ultimate' && ULTIMATES[unit.stats.ultimate].free;
  if (['attack', 'skill', 'item', 'talent', 'ultimate'].includes(command) && battle.hasActed && !freeUltimate) return;
  if (command === 'item' && potionCount() === 0) return;
  if (command === 'skill' && unit.cooldown > 0) return;
  if (command === 'talent' && (!unit.stats.talent || unit.talentCooldown > 0)) return;

  // Pressing an active command again switches back to the default one.
  battle.command = battle.command === command && command !== 'move' ? defaultCommand() : command;
  refreshHighlights();
}

function cancelCommand() {
  if (!heroInControl()) return;
  battle.command = defaultCommand();
  refreshHighlights();
}

function clearHighlights() {
  battle.highlights = { targets: new Set(), range: new Set(), reach: null };
}

/** Work out which hexes to highlight for the current command. */
function refreshHighlights() {
  clearHighlights();
  if (!heroInControl()) return;
  const unit = battle.active, h = battle.highlights;

  if (battle.command === 'move' && !battle.hasMoved) {
    h.reach = reachableFrom(unit, battle.movesLeft ?? moveBudget(unit));
    for (const node of h.reach.values()) {
      if (!Hex.same(node.cell, unit) && canStandOn(unit, node.cell)) h.targets.add(Hex.key(node.cell));
    }
  } else if (battle.command === 'attack' && !battle.hasActed) {
    for (const cell of Hex.all) {
      if (inAttackRange(unit, cell)) h.range.add(Hex.key(cell));
      if (canAttack(unit, cell)) h.targets.add(Hex.key(cell));
    }
  } else if (battle.command === 'skill' && !battle.hasActed) {
    const skill = SKILLS[unit.def.skill];
    for (const cell of Hex.all) if (skill.canTarget(unit, cell)) h.targets.add(Hex.key(cell));
  } else if (battle.command === 'talent' && !battle.hasActed && unit.stats.talent) {
    const talent = TALENTS[unit.stats.talent];
    for (const cell of Hex.all) if (talent.canTarget(unit, cell)) h.targets.add(Hex.key(cell));
  } else if (battle.command === 'ultimate' && unit.stats.ultimate && !unit.ultimateUsed && (!battle.hasActed || ULTIMATES[unit.stats.ultimate].free)) {
    const ultimate = ULTIMATES[unit.stats.ultimate];
    for (const cell of Hex.all) if (ultimate.canTarget(unit, cell)) h.targets.add(Hex.key(cell));
  } else if (battle.command === 'item' && !battle.hasActed) {
    for (const cell of Hex.all) if (canUsePotionOn(unit, cell)) h.targets.add(Hex.key(cell));
  }
}

/* ---- potions: drink one yourself or pour it for an adjacent ally ---- */

const potionCount = () => (battle.context === 'dungeon' && party ? party.items.potion + party.items.greater : 0);

function canUsePotionOn(user, cell) {
  const target = unitAt(cell);
  return potionCount() > 0 && !!target && target.team === 'hero' && target.hp < target.maxHp && Hex.distance(user, cell) <= 1;
}

/** Use a Greater Healing Potion on badly hurt allies when we have one, otherwise a regular one. */
function choosePotion(target) {
  const missing = target.maxHp - target.hp;
  if (party.items.greater > 0 && (missing >= 20 || party.items.potion === 0)) return 'greater';
  return party.items.potion > 0 ? 'potion' : 'greater';
}

async function heroUseItem(cell) {
  const unit = battle.active;
  if (!heroInControl() || battle.hasActed || !canUsePotionOn(unit, cell)) return;
  const target = unitAt(cell), kind = choosePotion(target), potion = CONSUMABLES[kind];
  battle.busy = true;
  clearHighlights();
  party.items[kind]--;
  faceToward(unit, target.x);
  logMessage(`${unit.name} ${target === unit ? 'drinks' : 'gives ' + target.name} a ${potion.name}.`);
  const healed = Math.min(potion.heal, target.maxHp - target.hp);
  target.hp += healed;
  const body = bodyOf(target);
  Fx.burst(body.x, body.y, { count: 22, color: '#7dff9a', speed: 90, life: 0.7, size: 3, gravity: -60 });
  Fx.floatText(body.x, body.y - (target.def.large ? 44 : 32), `+${healed}`, '#7dff9a', true);
  await Fx.wait(350);
  battle.hasActed = true;
  await afterHeroAction();
}

async function heroMove(cell) {
  if (!heroInControl() || battle.hasMoved) return;
  const reach = battle.highlights.reach || reachableFrom(battle.active, battle.movesLeft);
  const node = reach.get(Hex.key(cell));
  if (!node || !canStandOn(battle.active, cell)) return;
  battle.busy = true;
  clearHighlights();
  await moveAlong(battle.active, pathTo(reach, cell));
  // Spend only the steps used; whatever is left can still be walked this turn.
  battle.movesLeft = battle.active.stuck ? 0 : Math.max(0, battle.movesLeft - node.steps);
  battle.hasMoved = battle.movesLeft <= 0;
  await afterHeroAction();
}

/** Can the active hero still step anywhere with the movement left? */
function canStillMove() {
  if (battle.hasMoved || !battle.active) return false;
  const unit = battle.active;
  for (const node of reachableFrom(unit, battle.movesLeft).values()) if (!Hex.same(node.cell, unit) && canStandOn(unit, node.cell)) return true;
  return false;
}

async function heroAttack(cell) {
  if (!heroInControl() || battle.hasActed || !canAttack(battle.active, cell)) return;
  battle.busy = true;
  clearHighlights();
  await basicAttack(battle.active, unitAt(cell));
  battle.hasActed = true;
  await afterHeroAction();
}

async function heroSkill(cell) {
  const unit = battle.active;
  if (!heroInControl() || battle.hasActed || unit.cooldown > 0) return;
  const skill = SKILLS[unit.def.skill];
  if (!skill.canTarget(unit, cell)) return;
  battle.busy = true;
  clearHighlights();
  logMessage(`${unit.name} uses ${skill.name}!`);
  Sound.play(SFX[unit.def.skill] ? unit.def.skill : 'talent', { x: unit.x });
  await skill.perform(unit, cell);
  unit.cooldown = unit.stats.skillCooldown || skill.cooldown;
  battle.hasActed = true;
  await afterHeroAction();
}

async function heroTalent(cell) {
  const unit = battle.active, talent = unit && TALENTS[unit.stats.talent];
  if (!heroInControl() || battle.hasActed || !talent || unit.talentCooldown > 0 || !talent.canTarget(unit, cell)) return;
  battle.busy = true;
  clearHighlights();
  logMessage(`${unit.name} uses ${talent.name}!`);
  Sound.play('talent', { x: unit.x });
  await talent.perform(unit, cell);
  unit.talentCooldown = talent.cooldown;
  battle.hasActed = true;
  await afterHeroAction();
}

async function heroUltimate(cell) {
  const unit = battle.active, ultimate = unit && ULTIMATES[unit.stats.ultimate];
  if (!heroInControl() || !ultimate || (battle.hasActed && !ultimate.free) || unit.ultimateUsed || !ultimate.canTarget(unit, cell)) return;
  battle.busy = true;
  clearHighlights();
  logMessage(`${unit.name} unleashes ${ultimate.name}!`);
  Sound.play('talent', { x: unit.x });
  unit.ultimateUsed = true;
  await ultimate.perform(unit, cell);
  if (!ultimate.free) battle.hasActed = true;
  await afterHeroAction();
}

function handleBoardClick(cell) {
  if (!heroInControl()) return;
  const isTarget = battle.highlights.targets.has(Hex.key(cell));
  switch (battle.command) {
    case 'move':
      if (isTarget) return heroMove(cell);
      // Shortcut: clicking an enemy in range attacks it without pressing Attack first.
      if (!battle.hasActed && canAttack(battle.active, cell)) return heroAttack(cell);
      return;
    case 'attack': if (isTarget) return heroAttack(cell); return;
    case 'skill': if (isTarget) return heroSkill(cell); return;
    case 'item': if (isTarget) return heroUseItem(cell); return;
    case 'talent': if (isTarget) return heroTalent(cell); return;
    case 'ultimate': if (isTarget) return heroUltimate(cell); return;
  }
}
