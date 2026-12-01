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
  assert(dungeon === three && dungeon.entities.filter(e => e.kind === 'exit').length === 1, 'not the same floor, or two ladders');
  assert(dungeon.entities.filter(e => e.kind === 'enemies' && !e.boss).length === foes.length - 1, 'a beaten group came back');
  const saved = packParty(party), back = restoreParty(JSON.parse(JSON.stringify(saved)));
  const f = back.floors[3];
  assert(Object.keys(back.floors).length === FINAL_DEPTH, 'floors lost on save: ' + Object.keys(back.floors));
  assert(f.grid.every((row, y) => row.every((v, x) => v === three.grid[y][x])) && f.explored.every((v, i) => v === three.explored[i]), 'map changed on save');
  assert(f.entities.length === three.entities.length && f.doors.size === three.doors.size && f.doors instanceof Map && f.keys instanceof Set, 'contents changed on save');
  party = back; enterFloor(3);
  assert(dungeon.entities.filter(e => e.kind === 'exit').length === 1, 'restored floor got a second ladder');
  returnToTown('back'); ascend();
  assert(party.floors[3] && party.floors[3] !== f && Object.keys(party.floors).length === FINAL_DEPTH, 'not made anew on Ascending');
  Settings.data.keepFloors = false;
  enterFloor(2); const a = dungeon; returnToTown('back'); enterFloor(2);
  assert(dungeon !== a && !Object.keys(party.floors).length, 'floors kept with the setting off');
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
