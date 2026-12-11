#!/usr/bin/env node
'use strict';
/*
 * Small, exact tests of individual rules: each sets up a board by hand and checks one mechanic.
 *
 *   node tools/sim/rules-test.js
 */
const { loadGame } = require('./harness');

const tests = [];
const test = (name, body) => tests.push({ name, body });

/* Helpers that run inside the game: a flat arena with the units we ask for. */
const SETUP = `
function arena(units, tiles = {}) {
  createBattle({ label: 'test', enemies: [], boss: null, terrain: 'arena', context: 'test' });
  battle.tiles = battle.tiles.map(row => row.map(() => TILE.FLOOR));
  for (const [key, tile] of Object.entries(tiles)) { const [c, r] = key.split(',').map(Number); battle.tiles[r][c] = tile; }
  battle.units = [];
  const made = units.map(([type, c, r]) => { const u = createUnit(type, { c, r }); battle.units.push(u); return u; });
  battle.round = 1; battle.turnOrder = [...battle.units]; battle.turnIndex = 0;
  return made;
}
`;

test('Giant Rats bite harder in a pack', `
  const [hero, a, b, c] = arena([['fighter', 5, 4], ['rat', 6, 4], ['rat', 4, 4], ['rat', 5, 3]]);
  hero.stats.armor = 0; hero.hp = hero.maxHp = 99;
  battle.active = a; await basicAttack(a, hero);
  const withPack = 99 - hero.hp;
  battle.units = battle.units.filter(u => u === hero || u === a); hero.hp = 99;
  await basicAttack(a, hero);
  const alone = 99 - hero.hp;
  assert(withPack === alone + 2, 'pack bite ' + withPack + ' vs alone ' + alone);
`);

test('Mire Lurkers take half damage and wade freely in water, and mend there', `
  const [lurker, hero] = arena([['lurker', 5, 4], ['fighter', 7, 4]], { '5,4': TILE.WATER, '6,4': TILE.WATER });
  lurker.hp = lurker.maxHp = 50; lurker.stats.armor = 0;
  await dealDamage(lurker, 9);
  assert(lurker.hp === 45, 'in water 9 damage should become 5, hp ' + lurker.hp);
  assert(moveCost(lurker, { c: 6, r: 4 }) === 1 && moveCost(hero, { c: 6, r: 4 }) === 2, 'water costs');
  battle.active = lurker; battle.slamWarning = null;
  const before = lurker.hp; await takeEnemyTurn(lurker);
  assert(lurker.hp >= before + 3 || lurker.hp === lurker.maxHp, 'did not mend in water: ' + before + ' -> ' + lurker.hp);
  placeUnit(lurker, { c: 3, r: 4 }); lurker.hp = 50; await dealDamage(lurker, 9);
  assert(lurker.hp === 41, 'on land damage is full, hp ' + lurker.hp);
`);

test('Fire Imps leave flames behind and do not burn', `
  const [imp] = arena([['imp', 2, 4]]);
  arena([]);
  battle.units.push(imp);
  await moveAlong(imp, [{ c: 3, r: 4 }, { c: 4, r: 4 }]);
  assert(battle.fires.some(f => f.c === 3 && f.r === 4) && battle.fires.some(f => f.c === 4 && f.r === 4), 'no trail: ' + JSON.stringify(battle.fires));
  const [hero] = arena([['fighter', 0, 0], ['imp', 6, 4]]);
  const imp2 = battle.units[1];
  battle.fires.push({ c: 6, r: 4, roundsLeft: 2 });
  const hp = imp2.hp;
  battle.turnOrder = [imp2, hero]; battle.turnIndex = -1; battle.round = 1;
  await advanceTurn();
  assert(imp2.hp === hp, 'imp burned: ' + hp + ' -> ' + imp2.hp);
  assert(!burnsHere(imp2, { c: 6, r: 4 }) && burnsHere(hero, { c: 6, r: 4 }), 'burnsHere');
`);

test('Vampire Bats heal by draining', `
  const [bat, hero] = arena([['bat', 5, 4], ['fighter', 6, 4]]);
  bat.hp = 1; hero.hp = hero.maxHp = 99; battle.active = bat;
  await basicAttack(bat, hero);
  assert(bat.hp === 3, 'bat should heal 2, hp ' + bat.hp);
`);

test('Cave Trolls regrow, except after being burned', `
  const [troll, hero] = arena([['troll', 9, 4], ['fighter', 1, 4]]);
  troll.hp = 10; battle.active = troll; battle.slamWarning = null;
  await takeEnemyTurn(troll);
  assert(troll.hp === 12, 'troll should regrow 2, hp ' + troll.hp);
  await dealDamage(troll, 2, { ignoreArmor: true, label: 'BURN' });
  const hp = troll.hp; battle.active = troll;
  await takeEnemyTurn(troll);
  assert(troll.hp === hp && !troll.scorched, 'burned troll should not regrow: ' + hp + ' -> ' + troll.hp);
`);

test('Magma Golems set fire around them when they break', `
  const [golem] = arena([['golem', 5, 4], ['fighter', 1, 1]]);
  await dealDamage(golem, 99, { ignoreArmor: true });
  assert(golem.dead, 'golem should die');
  for (const cell of [golem, ...Hex.neighbors(golem)]) assert(battle.fires.some(f => Hex.same(f, cell)), 'no fire at ' + cell.c + ',' + cell.r);
`);

test('Zombies Weaken and Sirens Slow', `
  const [zombie, siren, a, b] = arena([['zombie', 5, 4], ['siren', 9, 4], ['fighter', 6, 4], ['mage', 6, 6]]);
  battle.active = zombie; await basicAttack(zombie, a);
  battle.active = siren; await basicAttack(siren, b);
  assert(hasStatus(a, 'weak') && hasStatus(b, 'slow'), JSON.stringify([a.status, b.status]));
`);

test('Gravehooks drag a hero closer, but never into a pit', `
  const [hook, hero] = arena([['gravehook', 9, 4], ['mage', 5, 4]]);
  hook.cooldown = 0; battle.active = hook;
  await hookerBehavior(hook);
  assert(Hex.distance(hook, hero) < 4, 'not dragged: still ' + Hex.distance(hook, hero) + ' away');
  const [hook2, hero2] = arena([['gravehook', 9, 4], ['mage', 6, 4]], { '7,4': TILE.PIT, '8,4': TILE.PIT, '7,3': TILE.PIT, '8,3': TILE.PIT, '7,5': TILE.PIT, '8,5': TILE.PIT });
  hook2.cooldown = 0; battle.active = hook2;
  await hookerBehavior(hook2);
  assert(!hero2.dead && tileAt(hero2) !== TILE.PIT, 'hero dragged into a pit');
`);

test('Goblin Sappers bomb a cluster of heroes, from range', `
  const [sapper, a, b, c] = arena([['sapper', 9, 4], ['fighter', 5, 4], ['cleric', 5, 3], ['mage', 4, 4]]);
  for (const h of [a, b, c]) { h.hp = h.maxHp = 40; h.stats.armor = 0; }
  sapper.cooldown = 0; battle.active = sapper;
  await bomberBehavior(sapper);
  const hurt = [a, b, c].filter(h => h.hp < 40).length;
  assert(hurt >= 2, 'bomb hit only ' + hurt + ' heroes');
  assert(sapper.cooldown === UNIT_TYPES.sapper.bomb.cooldown, 'cooldown not set');
`);

test('The Ember King marks two zones, sets them alight, and calls imps twice', `
  createBattle({ label: 'test', enemies: [], boss: { type: 'emberKing', cell: { c: 7, r: 2 }, hp: 200 }, terrain: 'arena', context: 'test', depth: 10 });
  battle.tiles = battle.tiles.map(row => row.map(() => TILE.FLOOR));
  const king = battle.units.find(u => u.def.boss);
  for (const h of battle.units.filter(u => u.team === 'hero')) h.hp = h.maxHp = 500;
  battle.units.filter(u => u.team === 'hero').forEach((h, i) => placeUnit(h, { c: 1 + (i % 2) * 4, r: 1 + i * 2 }));
  telegraphBossPower(king);
  assert(battle.slamWarning.length >= 10, 'expected two zones, got ' + battle.slamWarning.length + ' hexes');
  const zone = battle.slamWarning.map(c => ({ ...c }));
  battle.round = 1; battle.turnOrder = [king]; battle.turnIndex = 0;
  await resolveBossPower(king);
  assert(zone.every(c => battle.fires.some(f => Hex.same(f, c))), 'zones not burning');
  king.hp = Math.floor(king.maxHp * 0.6); await callReinforcements(king);
  assert(!reinforcementsDue(king), 'second call too early');
  king.hp = Math.floor(king.maxHp * 0.3);
  assert(reinforcementsDue(king), 'second call not due at 30%');
  await callReinforcements(king);
  assert(!reinforcementsDue(king), 'a third call');
  assert(battle.units.filter(u => u.type === 'imp').length === 2 * RULES.reinforcements, 'imps: ' + battle.units.filter(u => u.type === 'imp').length);
`);

test('Other bosses still call for aid once, at half health', `
  createBattle({ label: 'test', enemies: [], boss: { type: 'ogre', cell: { c: 7, r: 2 }, hp: 100 }, terrain: 'arena', context: 'test', depth: 3 });
  const ogre = battle.units.find(u => u.def.boss);
  ogre.hp = 60; assert(!reinforcementsDue(ogre), 'too early');
  ogre.hp = 50; assert(reinforcementsDue(ogre), 'not at half');
  battle.turnIndex = 0; battle.turnOrder = [ogre];
  await callReinforcements(ogre); ogre.hp = 5; assert(!reinforcementsDue(ogre), 'called twice');
`);

test('Depth 10 is the bottom: no stairs, the Ember King, no trapdoors', `
  for (let i = 0; i < 5; i++) {
    const floor = generateFloor(FINAL_DEPTH);
    assert(!floor.entities.some(e => e.kind === 'stairs'), 'stairs on the final floor');
    const king = floor.entities.find(e => e.boss);
    assert(king && king.bossType === 'emberKing' && king.final, 'no Ember King');
    assert(!floor.entities.some(e => e.kind === 'trap' && e.trap === 'trapdoor'), 'trapdoor on the final floor');
    assert(floor.check.ok, floor.check.problems.join('; '));
  }
  const nine = generateFloor(9);
  assert(nine.entities.some(e => e.kind === 'stairs') && nine.entities.find(e => e.boss).bossType !== 'emberKing', 'depth 9');
`);

test('Ascension scales monsters and survives a save', `
  party = createParty();
  const plain = scaleEnemy(createUnit('orc', { c: 9, r: 4 }), 5);
  party.ascension = 2;
  const harder = scaleEnemy(createUnit('orc', { c: 9, r: 4 }), 5);
  assert(harder.maxHp > plain.maxHp && harder.stats.attack.damage === plain.stats.attack.damage + 2 * ASCENSION.dmg, 'scaling ' + plain.maxHp + '/' + harder.maxHp);
  const back = restoreParty(JSON.parse(JSON.stringify({ ...party, victories: 3 })));
  assert(back.ascension === 2 && back.victories === 3, 'lost on save');
  const old = restoreParty(JSON.parse(JSON.stringify({ ...createParty(), deepest: 13 })));
  assert(old.ascension === 0 && old.deepest === FINAL_DEPTH, 'old save: ' + old.ascension + ' ' + old.deepest);
`);

test('Kept floors stay as the party left them, through a save, and are made anew on Ascending', `
  Settings.data.keepFloors = true;
  party = createParty(); generateAllFloors();
  for (let d = 1; d <= FINAL_DEPTH; d++) assert(party.floors[d] && party.floors[d].depth === d, 'floor ' + d + ' not made at the start');
  enterFloor(3);
  const three = dungeon, foes = dungeon.entities.filter(e => e.kind === 'enemies' && !e.boss);
  removeEntity(foes[0]); dungeon.explored[cellKey({ x: 1, y: 1 })] = 1;
  const door = [...dungeon.doors.values()][0];
  if (door) { dungeon.grid[door.y][door.x] = MAP.FLOOR; door.open = 0.86; }
  returnToTown('back');
  enterFloor(3);
  assert(dungeon === three && dungeon.entities.filter(e => e.kind === 'exit').length === 1, 'not the same floor, or not exactly one ladder up');
  assert(dungeon.entities.filter(e => e.kind === 'enemies' && !e.boss).length === foes.length - 1, 'a beaten group came back');
  const saved = packParty(party), back = restoreParty(JSON.parse(JSON.stringify(saved)));
  const f = back.floors[3];
  assert(Object.keys(back.floors).length === FINAL_DEPTH, 'floors lost on save: ' + Object.keys(back.floors));
  assert(f.grid.every((row, y) => row.every((v, x) => v === three.grid[y][x])) && f.explored.every((v, i) => v === three.explored[i]), 'map changed on save');
  assert(f.entities.length === three.entities.length && f.doors.size === three.doors.size && f.doors instanceof Map && f.keys instanceof Set, 'contents changed on save');
  party = back; enterFloor(3);
  assert(dungeon.entities.filter(e => e.kind === 'exit').length === 1, 'restored deep floor should have exactly one ladder up');
  enterFloor(1); enterFloor(1);
  assert(dungeon.entities.filter(e => e.kind === 'exit').length === 1, 'depth 1 should have exactly one ladder');
  returnToTown('back'); ascend();
  assert(party.floors[3] && party.floors[3] !== f && Object.keys(party.floors).length === FINAL_DEPTH, 'not made anew on Ascending');
  Settings.data.keepFloors = false;
  enterFloor(2); const a = dungeon; returnToTown('back'); enterFloor(2);
  assert(dungeon !== a && !Object.keys(party.floors).length, 'floors kept with the setting off');
`);

test('A Scroll of Recall marks the spot; the gate returns the party there once', `
  Settings.data.keepFloors = true;
  party = createParty(); generateAllFloors();
  enterFloor(3);
  assert(onLadder(), 'depth 3 should have a ladder up where the party arrives');
  const spot = dungeon.grid.flatMap((row, y) => row.map((v, x) => ({ x, y }))).find(c => (c.x !== explorer.x || c.y !== explorer.y) && freeCell(c.x, c.y));
  explorer.x = spot.x; explorer.y = spot.y; explorer.dir = 2;
  const scrolls = party.items.recall;
  leaveDungeon();
  assert(screen === 'town' && party.items.recall === scrolls - 1, 'scroll not read');
  assert(party.recallPoint && party.recallPoint.depth === 3 && party.recallPoint.x === spot.x && party.recallPoint.y === spot.y, 'spot not kept');
  const kept = restoreParty(JSON.parse(JSON.stringify(packParty(party))));
  assert(kept.recallPoint && kept.recallPoint.depth === 3 && kept.recallPoint.x === spot.x, 'spot lost on save');
  enterDungeon('recall');
  assert(dungeon.depth === 3 && explorer.x === spot.x && explorer.y === spot.y && explorer.dir === 2, 'not back at the spot');
  assert(party.recallPoint === null, 'spot not used up');
  party.items.recall = 0; leaveDungeon();
  assert(screen === 'explore' && dungeon.depth === 3, 'left depth 3 without a scroll or ladder');
  returnToTown('back'); enterDungeon('recall');
  assert(dungeon.depth === 1 && onLadder(), 'without a spot the gate should give depth 1, at the ladder');
`);

test('The ladder on a deep floor climbs to the floor above, onto its stairs down', `
  Settings.data.keepFloors = true;
  party = createParty(); generateAllFloors();
  enterFloor(2);
  const stairs = dungeon.entities.find(e => e.kind === 'stairs');
  removeEntity(dungeon.entities.find(e => e.kind === 'enemies' && e.boss));
  enterFloor(3);
  party.items.recall = 0;
  assert(onLadder(), 'no ladder where the party arrived on depth 3');
  leaveDungeon();
  assert(screen === 'explore' && dungeon.depth === 2 && explorer.x === stairs.x && explorer.y === stairs.y, 'did not climb to the stairs on depth 2');
  explorer.x = dungeon.start.x; explorer.y = dungeon.start.y; leaveDungeon();
  assert(dungeon.depth === 1, 'did not climb to depth 1');
  explorer.x = dungeon.start.x; explorer.y = dungeon.start.y; leaveDungeon();
  assert(screen === 'town' && party.items.recall === 0, 'the depth 1 ladder should still lead home');
`);

test('Bounties never ask for a depth below the bottom', `
  party = createParty(); party.deepest = FINAL_DEPTH;
  for (let i = 0; i < 40; i++) { party.offers = []; refillOffers(); assert(!party.offers.some(q => q.kind === 'depth' && q.count > FINAL_DEPTH), JSON.stringify(party.offers)); }
`);

test('Stunned units lose their next turn; bosses are slowed instead', `
  const [hero, orc, ogre] = arena([['fighter', 2, 4], ['orc', 9, 4], ['ogre', 9, 1]]);
  addStatus(orc, 'stun', 1); addStatus(ogre, 'stun', 1);
  assert(!hasStatus(ogre, 'stun') && hasStatus(ogre, 'slow'), 'boss should be slowed, not stunned');
  battle.turnOrder = [orc, hero]; battle.turnIndex = -1; battle.round = 1;
  const start = { c: orc.c, r: orc.r };
  await advanceTurn();
  assert(battle.active === hero, 'turn should pass to the hero');
  assert(orc.c === start.c && orc.r === start.r, 'stunned orc moved');
  assert(!hasStatus(orc, 'stun'), 'stun should wear off after one lost turn');
`);

test('Slowed units move two fewer hexes, never below one', `
  const [hero, ghost] = arena([['monk', 2, 4], ['ghost', 9, 4]]);
  assert(moveBudget(hero) === 5, 'monk moves 5');
  addStatus(hero, 'slow', 1);
  assert(moveBudget(hero) === 3, 'slowed monk moves 3, got ' + moveBudget(hero));
  hero.stats.move = 2; assert(moveBudget(hero) === 1, 'never below 1');
  hero.status = {}; hero.stats.move = 5; hero.hp = hero.maxHp = 99;
  battle.active = ghost; await basicAttack(ghost, hero);
  assert(hasStatus(hero, 'slow'), 'the ghost chill touch should slow');
`);

test('Weakened attackers hit softer; wards soak damage first', `
  const [hero, orc] = arena([['fighter', 5, 4], ['orc', 6, 4]]);
  hero.stats.armor = 0; hero.hp = hero.maxHp = 99; orc.stats.attack.damage = 10;
  battle.active = orc; await basicAttack(orc, hero);
  assert(hero.hp === 89, 'full hit 10, hp ' + hero.hp);
  addStatus(orc, 'weak', 2); orc.weakNow = true; hero.hp = 99;
  await basicAttack(orc, hero);
  assert(hero.hp === 99 - Math.round(10 * RULES.weakFactor), 'weakened hit, hp ' + hero.hp);
  orc.weakNow = false; hero.hp = 99;
  addStatus(hero, 'ward', 2, 4);
  await basicAttack(orc, hero);
  assert(hero.hp === 93 && !hasStatus(hero, 'ward'), 'ward should soak 4 of 10, hp ' + hero.hp);
`);

test('Mend cures bad statuses and wards; Rallying Song regenerates', `
  const [cleric, bard, ally] = arena([['cleric', 2, 4], ['bard', 3, 4], ['fighter', 3, 3]]);
  ally.poison = { damage: 2, turns: 2 }; addStatus(ally, 'weak', 2); addStatus(ally, 'slow', 2);
  battle.active = cleric; await SKILLS.mend.perform(cleric, ally);
  assert(!ally.poison && !hasStatus(ally, 'weak') && !hasStatus(ally, 'slow') && hasStatus(ally, 'ward'), JSON.stringify(ally.status));
  ally.hp = ally.maxHp - 6;
  battle.active = bard; await SKILLS.song.perform(bard);
  assert(hasStatus(ally, 'regen'), 'song should regenerate');
  const hp = ally.hp; battle.active = ally; await tickStatuses(ally);
  assert(ally.hp === Math.min(ally.maxHp, hp + 2), 'regen heals 2, ' + hp + ' -> ' + ally.hp);
`);

test('Every class offers two talents at level 5, and each one is a real talent', `
  for (const cls of Object.keys(CLASSES)) {
    const options = perkOptions({ cls }, 5);
    assert(options.length === 2, cls + ' offers ' + options.length);
    for (const id of options) assert(TALENTS[id] && PERKS[id] && PERKS[id].talent === id, cls + ': ' + id);
  }
`);

test('Challenge taunts nearby enemies toward the Fighter', `
  const [fighter, mage, orc] = arena([['fighter', 4, 4], ['mage', 6, 2], ['orc', 5, 3]]);
  fighter.stats.power = 0;
  assert(targetValue(orc, mage) > targetValue(orc, fighter), 'the orc prefers the fragile mage at first');
  orc.hp = orc.maxHp = 99; placeUnit(orc, Hex.neighbors(fighter)[0]); battle.active = fighter; await TALENTS.challenge.perform(fighter, orc);
  assert(hasStatus(orc, 'taunt') && hasStatus(fighter, 'ward'), JSON.stringify(orc.status));
  assert(targetValue(orc, fighter) > targetValue(orc, mage) + 20, 'taunted: the fighter is the target');
`);

test('Guardian moves hits onto the Paladin; burning still hurts the ward', `
  const [paladin, mage, orc] = arena([['paladin', 3, 4], ['mage', 5, 4], ['orc', 6, 4]]);
  battle.active = paladin; await TALENTS.guardian.perform(paladin, mage);
  const pHp = paladin.hp, mHp = mage.hp;
  battle.active = orc; await basicAttack(orc, mage);
  assert(mage.hp === mHp && paladin.hp < pHp, 'paladin took it: ' + paladin.hp + '/' + pHp + ', mage ' + mage.hp);
  await dealDamage(mage, 3, { ignoreArmor: true, label: 'BURN' });
  assert(mage.hp === mHp - 3, 'burning is not redirected');
`);

test('Curse, Exposed and Barkskin change the damage of every hit', `
  const [druid, orc, fighter] = arena([['druid', 2, 4], ['orc', 6, 4], ['fighter', 5, 4]]);
  orc.stats.armor = 0; orc.hp = orc.maxHp = 99; fighter.stats.armor = 0; fighter.hp = fighter.maxHp = 99;
  addStatus(orc, 'cursed', 3, 2); battle.active = fighter;
  await dealDamage(orc, 5);
  assert(orc.hp === 92, 'cursed: 5 + 2, hp ' + orc.hp);
  addStatus(fighter, 'bark', 2); battle.active = orc;
  await dealDamage(fighter, 5);
  assert(fighter.hp === 97, 'bark: 5 - 3, hp ' + fighter.hp);
  delete fighter.status.bark; addStatus(fighter, 'exposed', 1, 3);
  await dealDamage(fighter, 5);
  assert(fighter.hp === 89, 'exposed: 5 + 3, hp ' + fighter.hp);
`);

test('Brambles cost enemies 2 movement and tear them at turn start, but not heroes', `
  const [druid, orc] = arena([['druid', 1, 3], ['orc', 6, 3]]);
  druid.stats.power = 0; battle.active = druid;
  await TALENTS.brambles.perform(druid, { c: 4, r: 3 });
  assert(battle.brambles.length >= 6, 'patch of ' + battle.brambles.length);
  assert(moveCost(orc, { c: 4, r: 3 }) === 2 && moveCost(druid, { c: 4, r: 3 }) === 1, 'enemies wade, heroes do not');
  placeUnit(orc, { c: 4, r: 3 }); const hp = orc.hp;
  battle.turnOrder = [orc]; battle.turnIndex = -1; battle.round = 1;
  battle.units.push(createUnit('fighter', { c: 0, r: 0 }));
  await advanceTurn();
  assert(orc.hp === hp - 2, 'torn by thorns: ' + hp + ' -> ' + orc.hp);
`);

test('Shadowstep lands on a flank and strikes; Corpse Blast needs a body', `
  const [rogue, fighter, goblin, goblin2] = arena([['rogue', 1, 1], ['fighter', 5, 4], ['goblin', 5, 3], ['goblin', 8, 6]]);
  goblin.hp = goblin.maxHp = 99;
  battle.active = rogue;
  const land = TALENTS.shadowstep.landing(rogue, goblin);
  const dir = Hex.directionTo(land, goblin), behind = Hex.neighbor(goblin, dir);
  assert(Hex.distance(land, goblin) === 1 && unitAt(behind) === fighter, 'lands on the flank at ' + Hex.key(land));
  await TALENTS.shadowstep.perform(rogue, goblin);
  assert(goblin.hp < 99 && rogue.c === 1 && rogue.r === 1, 'strikes and returns home');
  const [necro, g1, g2] = arena([['necromancer', 1, 3], ['goblin', 4, 3], ['goblin', 5, 3]]);
  assert(!TALENTS.corpseBlast.canTarget(necro, g1), 'no body yet');
  g1.dead = true;
  assert(TALENTS.corpseBlast.canTarget(necro, g1), 'a body next to a goblin');
  battle.active = necro; await TALENTS.corpseBlast.perform(necro, g1);
  assert(g2.hp < g2.maxHp && g2.poison && !TALENTS.corpseBlast.corpseAt(g1), 'blast hurts and poisons, once');
`);

test('Frost Ray follows a straight line; Wind Step and Song of Haste give back movement', `
  const [mage, a, b, monk, bard] = arena([['mage', 1, 3], ['goblin', 3, 3], ['goblin', 4, 3], ['monk', 7, 1], ['bard', 2, 6]]);
  a.hp = a.maxHp = b.hp = b.maxHp = 99;
  const dir = lineDirection(mage, b, 4);
  battle.active = mage;
  if (dir >= 0) {
    await TALENTS.frostRay.perform(mage, b);
    const hitB = rayCells(mage, dir, 4).some(c => Hex.same(c, b));
    assert(hasStatus(b, 'slow') === hitB, 'slowed when on the line');
  }
  const goblin = createUnit('goblin', Hex.neighbors(monk)[0]); battle.units.push(goblin); goblin.hp = goblin.maxHp = 99;
  battle.active = monk; battle.hasMoved = true; battle.movesLeft = 0;
  await TALENTS.windStep.perform(monk, goblin);
  assert(!battle.hasMoved && battle.movesLeft === moveBudget(monk) && goblin.hp < 99, 'monk may move again');
  battle.active = bard; bard.hasteNow = false; battle.hasMoved = false; battle.movesLeft = moveBudget(bard);
  await TALENTS.haste.perform(bard);
  assert(hasStatus(bard, 'haste') && battle.movesLeft === bard.stats.move + 2, 'the bard is hasted at once: ' + battle.movesLeft);
  battle.active = null;
  assert(moveBudget(bard) === bard.stats.move + 2, 'and on later turns');
`);

test('Every class learns its ultimate at level 8, not before', `
  party = createParty([...CLASS_ORDER].slice(0, 4));
  for (const cls of CLASS_ORDER) {
    assert(ULTIMATES[CLASS_ULTIMATES[cls]], cls + ' has an ultimate');
    const hero = makeHero(party, cls, ULTIMATE_LEVEL - 1);
    assert(heroStats(hero).ultimate === null, cls + ' too early');
    hero.level = ULTIMATE_LEVEL;
    assert(heroStats(hero).ultimate === CLASS_ULTIMATES[cls], cls + ' at level 8');
  }
`);

test('Miracle raises fallen allies; Assassinate executes the wounded', `
  const [cleric, fighter, goblin, orc] = arena([['cleric', 2, 3], ['fighter', 4, 3], ['goblin', 5, 3], ['orc', 4, 2]]);
  await dealDamage(fighter, 999, { ignoreArmor: true });
  assert(fighter.dead, 'fighter fell');
  battle.active = cleric; await ULTIMATES.miracle.perform(cleric);
  assert(!fighter.dead && fighter.hp === Math.min(fighter.maxHp, Math.round(fighter.maxHp * 0.4) + 8 + 2 * cleric.stats.power), 'risen with 40% and healed: ' + fighter.hp);
  const [rogue, ogre, gob] = arena([['rogue', 3, 3], ['goblin', 4, 3], ['goblin', 2, 3]]);
  ogre.hp = ogre.maxHp = 100; ogre.hp = 50; battle.active = rogue;
  await ULTIMATES.assassinate.perform(rogue, ogre);
  assert(ogre.dead, 'half health: executed');
`);

test('Quivering Palm goes off at the start of the target\'s next turn', `
  const [monk, orc] = arena([['monk', 4, 3], ['orc', 5, 3]]);
  orc.hp = orc.maxHp = 200; orc.stats.armor = 5;
  battle.active = monk; await ULTIMATES.quiveringPalm.perform(monk, orc);
  const hp = orc.hp, boom = monk.stats.attack.damage * 4;
  battle.active = orc; await tickStatuses(orc);
  assert(orc.hp === hp - boom, 'took ' + (hp - orc.hp) + ', expected ' + boom);
`);

test('Encore gives an ally the very next turn; Rage hits harder and ignores stuns', `
  const [bard, fighter, orc] = arena([['bard', 2, 3], ['fighter', 4, 3], ['orc', 8, 6]]);
  battle.turnOrder = [bard, orc, fighter]; battle.turnIndex = 0; battle.active = bard;
  await ULTIMATES.encore.perform(bard, fighter);
  assert(battle.turnOrder[1] === fighter, 'fighter goes next');
  const [barb, target] = arena([['barbarian', 4, 3], ['orc', 5, 3]]);
  target.hp = target.maxHp = 999; target.stats.armor = 0; barb.stats.attack.damage = 10; barb.stats.attack.family = null;
  battle.active = barb; await ULTIMATES.rage.perform(barb, target);
  assert(target.hp === 999 - 20, 'two blows of 10, took ' + (999 - target.hp));
  addStatus(barb, 'stun', 1);
  assert(!hasStatus(barb, 'stun') && hasStatus(barb, 'rage'), 'unstoppable');
`);

test('Shield Wall, Earthquake and Chain Lightning', `
  const [fighter, mage, orc] = arena([['fighter', 4, 3], ['mage', 3, 3], ['orc', 5, 3]]);
  const armor = armorOf(fighter);
  battle.active = fighter; await ULTIMATES.shieldWall.perform(fighter);
  assert(armorOf(fighter) === armor + 3 && hasStatus(mage, 'ward') && hasStatus(orc, 'taunt'), 'fortified, ward, taunt');
  const [druid, g1] = arena([['druid', 4, 3], ['orc', 5, 3]]);
  g1.hp = g1.maxHp = 99; battle.active = druid;
  await ULTIMATES.earthquake.perform(druid);
  assert(Hex.distance(druid, g1) === 2 && hasStatus(g1, 'slow'), 'knocked away and slowed');
  const [m, a, b, c, d, far] = arena([['mage', 1, 3], ['orc', 3, 3], ['orc', 4, 3], ['orc', 5, 3], ['orc', 6, 3], ['orc', 9, 0]]);
  for (const u of [a, b, c, d, far]) u.hp = u.maxHp = 99;
  battle.active = m; await ULTIMATES.chainLightning.perform(m, a);
  assert([a, b, c, d].every(u => u.hp < 99) && far.hp === 99, 'four in the chain, not the far one');
`);

/* ---- bounties ---- */

const BOUNTY_SETUP = `
  Settings.data.keepFloors = true;
  party = createParty(['fighter', 'cleric', 'rogue', 'mage']);
  generateAllFloors();
  /** Win a fight against this group on the current floor, as if every enemy fell. */
  function winAgainst(group) {
    createBattle({ label: 'test', enemies: group.enemies, elite: group.elite || null, boss: null, terrain: 'room', context: 'dungeon',
      depth: dungeon.depth, group, party, theme: dungeon.theme });
    for (const u of battle.units) if (u.team === 'enemy') u.dead = true;
    returnFromBattle();
  }
`;

test('The Guild posts bounties for the floors the party knows, always with a hunt', `
  ${BOUNTY_SETUP}
  for (let deepest = 0; deepest <= 6; deepest += 3) {
    party.deepest = deepest; party.offers = []; party.quests = [];
    for (let i = 0; i < 30; i++) {
      party.offers = []; refillOffers();
      assert(party.offers.length === 3, 'three offers');
      assert(party.offers.some(q => q.kind === 'hunt'), 'a hunt on the board');
      for (const q of party.offers) {
        assert(questTitle(q) && Number.isFinite(q.reward) && Number.isFinite(q.xp), 'well formed ' + JSON.stringify(q));
        if (q.depth) assert(q.depth <= Math.max(1, deepest) + (q.kind === 'boss' ? 1 : 0), 'a known floor: ' + JSON.stringify(q));
        if (q.kind === 'hunt') assert(monstersAt(q.depth).has(q.target) && ELITES[q.target], 'a local monster');
      }
    }
  }
`);

test('Kill bounties are only posted while enough of that monster is left alive', `
  ${BOUNTY_SETUP}
  party.deepest = 1;
  for (const floor of Object.values(party.floors))
    for (const e of floor.entities) if (e.kind === 'enemies' && !e.boss) e.enemies = e.enemies.filter(t => t !== 'goblin');
  for (let i = 0; i < 40; i++) { party.offers = []; refillOffers(); }
  for (let i = 0; i < 40; i++) {
    party.offers = []; refillOffers();
    assert(!party.offers.some(q => q.kind === 'kill' && q.target === 'goblin'), 'no goblins left to slay');
  }
`);

test('Bounties already on the board come down once the floor is cleared, but taken ones stay', `
  ${BOUNTY_SETUP}
  party.deepest = 2;
  const clear = { kind: 'clear', depth: 1, count: 6, reward: 80, xp: 64 };
  const boss = { kind: 'boss', depth: 1, target: bossTypeFor(1), count: 1, reward: 150, xp: 120 };
  const reach = { kind: 'depth', count: 2, reward: 120, xp: 96 };
  const hunt = { kind: 'hunt', id: 50, target: 'goblin', depth: 1, name: 'Skarr the Goblin Warchief', escort: [], count: 1, reward: 120, xp: 96 };
  const taken = { kind: 'clear', depth: 1, count: 6, reward: 80, xp: 64, base: 0 };
  party.offers = [clear, boss, hunt]; party.quests = [taken];
  refillOffers();
  assert(party.offers.includes(clear) && party.offers.includes(boss), 'still doable, still posted');
  party.floors[1].entities = party.floors[1].entities.filter(e => e.kind !== 'enemies');
  party.offers = [clear, boss, hunt, reach];
  refillOffers();
  assert(!party.offers.includes(clear), 'nothing left to thin on depth 1');
  assert(!party.offers.includes(boss), 'the boss of depth 1 is dead');
  assert(!party.offers.includes(reach), 'depth 2 already reached');
  assert(party.offers.includes(hunt), 'a hunt brings its own monster');
  assert(party.offers.length === 3, 'the board is filled back up');
  assert(party.quests.includes(taken), 'a taken bounty is left alone');
  Settings.data.keepFloors = false;
  party.offers = [clear, boss];
  refillOffers();
  assert(party.offers.includes(clear) && party.offers.includes(boss), 'floors that are made fresh always have monsters');
`);

test('A hunt puts its named monster on its floor, and dropping it takes it away', `
  ${BOUNTY_SETUP}
  party.deepest = 2;
  party.offers = [{ kind: 'hunt', id: 77, target: 'goblin', depth: 2, name: 'Skarr the Goblin Warchief', escort: ['archer'], count: 1, reward: 150, xp: 120 }];
  acceptQuest(0);
  const floor = party.floors[2];
  let elite = floor.entities.find(e => e.elite);
  assert(elite && elite.elite.quest === 77 && elite.enemies.join() === 'archer', 'placed with its escort');
  const dist = distancesFrom(floor.grid, floor.start, structural);
  assert(dist[cellKey(elite)] >= 8 && roomAt(floor, elite.x, elite.y), 'in a room, away from the ladder');
  assert(floor.entities.filter(e => cellKey(e) === cellKey(elite)).length === 1, 'nothing else on its cell');
  syncHunts(); assert(floor.entities.filter(e => e.elite).length === 1, 'placed once');
  dropQuest(party.quests.findIndex(q => q.id === 77));
  assert(!floor.entities.some(e => e.elite), 'gone when the bounty is dropped');
`);

test('A hunted monster is tougher and named, and slaying it completes the bounty', `
  ${BOUNTY_SETUP}
  party.deepest = 2;
  party.offers = [{ kind: 'hunt', id: 9, target: 'orc', depth: 2, name: 'Brakka the Orc Ravager', escort: ['goblin'], count: 1, reward: 150, xp: 120 }];
  acceptQuest(0);
  enterFloor(2);
  assert(/Brakka the Orc Ravager lurks/.test(explorer.message.text), 'told on arrival');
  const group = dungeon.entities.find(e => e.elite);
  createBattle({ label: 'test', enemies: group.enemies, elite: group.elite, boss: null, terrain: 'room', context: 'dungeon', depth: 2, group, party });
  const boss = battle.units.find(u => u.elite), plain = scaleEnemy(createUnit('orc', { c: 0, r: 0 }), 2);
  assert(boss && boss.name === 'Brakka the Orc Ravager', 'named');
  assert(boss.maxHp === Math.round(plain.maxHp * ELITE.hp) && boss.stats.attack.damage === plain.stats.attack.damage + ELITE.dmg
    && boss.stats.armor === plain.stats.armor + ELITE.armor, 'tougher');
  const stash = party.stash.length, gold = party.gold;
  for (const u of battle.units) if (u.team === 'enemy') u.dead = true;
  returnFromBattle();
  assert(questDone(party.quests[0]), 'bounty done');
  assert(party.stash.length === stash + 1, 'dropped a magic item');
  assert(party.gold > gold + ENEMY_REWARDS.orc.gold * 3, 'rich pickings');
  assert(!dungeon.entities.some(e => e.elite), 'gone from the floor');
  const claimed = claimQuest(0);
  assert(claimed && claimed.id === 9 && !party.quests.length, 'claimed');
`);

test('Thin-the-ranks and boss bounties count only their own floor', `
  ${BOUNTY_SETUP}
  party.deepest = 3;
  party.offers = [{ kind: 'clear', depth: 2, count: 3, reward: 80, xp: 64 }, { kind: 'boss', depth: 2, target: bossTypeFor(2), count: 1, reward: 180, xp: 144 }];
  acceptQuest(0); acceptQuest(0);
  const [clear, boss] = party.quests;
  enterFloor(3);
  winAgainst({ kind: 'enemies', enemies: ['goblin', 'goblin', 'goblin'], x: 0, y: 0 });
  assert(questProgress(clear) === 0, 'not on depth 3');
  enterFloor(2);
  winAgainst({ kind: 'enemies', enemies: ['goblin', 'archer'], x: 0, y: 0 });
  assert(questProgress(clear) === 2, 'two on depth 2: ' + questProgress(clear));
  winAgainst({ kind: 'enemies', enemies: ['goblin'], boss: true, bossType: bossTypeFor(2), x: 0, y: 0 });
  assert(questDone(clear) && questDone(boss), 'both done');
`);

test('Saved bounties survive a reload; broken ones are dropped', `
  ${BOUNTY_SETUP}
  party.quests = [{ kind: 'hunt', id: 4, target: 'goblin', depth: 1, name: 'Old Gnash the Goblin Warchief', escort: [], count: 1, reward: 120, xp: 96, base: 0 },
    { kind: 'clear', depth: 3, count: 7, reward: 100, xp: 80, base: 0 }, { kind: 'hunt', id: 5, target: 'nobody', depth: 1, name: 'x', escort: [], count: 1 }];
  const back = restoreParty(JSON.parse(JSON.stringify({ ...party, floors: packFloors(party.floors) })));
  assert(back.quests.length === 2 && back.quests[0].name === 'Old Gnash the Goblin Warchief', 'kept the good ones');
  assert(back.nextQuestId >= 4 && Array.isArray(back.stats.hunts) && back.stats.depthKills, 'stats ready');
  const old = restoreParty({ ...JSON.parse(JSON.stringify(party)), stats: { kills: {}, bosses: 2 }, quests: [{ kind: 'boss', count: 1, reward: 100, xp: 80, base: 1 }] });
  assert(old.quests.length === 1 && questTitle(old.quests[0]) === 'Defeat a floor boss', 'an older boss bounty still reads');
`);

/* Closing the game and pressing Continue: what the save holds, then a fresh start from it. */
const RESUME_SETUP = `
  function closeAndContinue() {
    const saved = JSON.parse(JSON.stringify({ ...packParty(party), location: currentLocation() }));
    party = null; dungeon = null; explorer = null; screen = 'menu';
    Save.data = saved;
    continueGame();
  }
  function someFreeCell() {
    for (let y = 0; y < DUNGEON.size; y++) for (let x = 0; x < DUNGEON.size; x++)
      if (freeCell(x, y) && (x !== dungeon.start.x || y !== dungeon.start.y)) return { x, y };
  }
`;

test('Continue puts the party back on the dungeon floor, cell and facing where the game closed', `
  ${RESUME_SETUP}
  party = createParty(); generateAllFloors(); enterFloor(3);
  const spot = someFreeCell();
  Object.assign(explorer, { x: spot.x, y: spot.y, dir: 2 });
  const chests = dungeon.entities.filter(e => e.kind === 'chest').length;
  dungeon.entities = dungeon.entities.filter(e => e.kind !== 'chest');     // looted before closing
  closeAndContinue();
  assert(screen === 'explore' && dungeon.depth === 3, 'back on depth 3, not ' + screen);
  assert(explorer.x === spot.x && explorer.y === spot.y && explorer.dir === 2, 'same cell and facing');
  assert(!dungeon.entities.some(e => e.kind === 'chest') || chests === 0, 'the floor as it was left');
  assert(party.location === null, 'the location is used up once continued');
`);

test('Continue with "New each visit" floors brings back the very floor the party was on', `
  ${RESUME_SETUP}
  Settings.data.keepFloors = false;
  party = createParty(); generateAllFloors(); enterFloor(2);
  const spot = someFreeCell(), grid = dungeon.grid.map(r => r.join('')).join('/');
  Object.assign(explorer, { x: spot.x, y: spot.y, dir: 1 });
  closeAndContinue();
  assert(screen === 'explore' && dungeon.depth === 2, 'back on depth 2');
  assert(dungeon.grid.map(r => r.join('')).join('/') === grid, 'the same floor, not a new one');
  assert(explorer.x === spot.x && explorer.y === spot.y && explorer.dir === 1, 'same cell and facing');
`);

test('Continue goes to town when the game closed in town, or the location is nonsense', `
  ${RESUME_SETUP}
  party = createParty(); generateAllFloors(); goToTown();
  closeAndContinue();
  assert(screen === 'town' && !dungeon, 'in town');
  const back = restoreParty({ ...JSON.parse(JSON.stringify(packParty(party))), location: { place: 'dungeon', depth: 99, x: 1, y: 1 } });
  assert(back.location === null, 'a bad location is dropped');
`);

(async () => {
  let failed = 0;
  for (const { name, body } of tests) {
    const game = loadGame({ seed: 5 });
    game.run(SETUP + 'function assert(ok, message) { if (!ok) throw new Error(message); }');
    try { await game.run(`(async () => { ${body} })()`); console.log(`  ok   ${name}`); }
    catch (error) { failed++; console.log(`  FAIL ${name}: ${error && error.message}`); }
  }
  console.log(failed ? `\n${failed} of ${tests.length} rule tests failed` : `\nall ${tests.length} rule tests passed`);
  process.exitCode = failed ? 1 : 0;
})();
