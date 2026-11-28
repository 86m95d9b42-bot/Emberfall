'use strict';
/* =========================================================================
   5. BATTLE STATE & MAP GENERATION
   ========================================================================= */

let battle = null;
let nextUnitId = 1;

/** Combat numbers a unit actually uses. Heroes get theirs from level and gear; enemies from depth. */
function baseStats(def) {
  return {
    move: def.move, armor: def.armor, initiative: def.initiative, power: 0, attack: { ...def.attack },
    skillCooldown: def.skill ? SKILLS[def.skill].cooldown : 0, talent: null,
  };
}

/** Deeper floors breed tougher monsters (see SCALING in section 1). */
function scaleEnemy(unit, depth) {
  const diff = difficulty(), deeper = Math.max(0, depth - 1);
  unit.hp = unit.maxHp = Math.max(1, Math.round(unit.def.hp * (1 + SCALING.enemyHp * deeper) * diff.hp));
  unit.stats.attack.damage = Math.max(1, unit.stats.attack.damage + depthDamage(depth) + diff.dmg);
  return unit;
}

function createUnit(type, cell) {
  const def = UNIT_TYPES[type];
  const pos = Hex.center(cell);
  return {
    id: nextUnitId++, type, def,
    name: def.name, team: def.team,
    c: cell.c, r: cell.r,
    hp: def.hp, maxHp: def.hp,
    stats: baseStats(def),
    cooldown: 0, dead: false,
    // presentation only
    x: pos.x, y: pos.y, offsetX: 0, offsetY: 0, hop: 0, alpha: 1, scale: 1, flash: 0,
    facing: def.team === 'hero' ? 1 : -1, walking: false, swing: 0, talentCooldown: 0,
  };
}

/**
 * encounter: { label, enemies, boss?, terrain?, party?, depth?, context?, group? }
 *   terrain – 'arena' | 'room' | 'corridor' (shape of the battle map)
 *   party   – the saved party: hero HP, level and gear; fallen heroes stay out of the fight
 *   depth   – dungeon depth; scales enemy toughness
 *   context – 'test' (menu battles) or 'dungeon'
 */
/**
 * The open battlefield, plus the floor's hazard: pools of shallow water in the Drowned Halls and
 * lava in the Molten Forge. Neither blocks movement, and both stay clear of where each side starts.
 */
function arenaTiles(encounter) {
  const tiles = generateTiles(encounter.terrain || 'arena');
  const theme = encounter.theme && themeById(encounter.theme);
  if (theme && (theme.hazard === 'water' || theme.hazard === 'lava')) addBattleHazards(tiles, theme, HERO_SLOTS, HERO_SLOTS[0], ENEMY_ZONE.minC - 1, 3);
  return tiles;
}

function createBattle(encounter) {
  Guard.recoveries = 0;
  battle = {
    encounter,
    context: encounter.context || 'test',
    tiles: encounter.map ? encounter.map.tiles.map(row => [...row]) : arenaTiles(encounter),
    units: [],
    round: 0,
    turnOrder: [],
    turnIndex: -1,
    active: null,
    hasMoved: false,
    hasActed: false,
    command: 'none',          // 'move' | 'attack' | 'skill' | 'item' | 'none'
    busy: false,              // true while anything is animating or enemies act
    highlights: { targets: new Set(), range: new Set(), reach: null },
    fires: [],                // { c, r, roundsLeft }
    traps: [],                // { c, r }
    slamWarning: null,        // cells the boss will hit on its next turn
    reinforced: 0,            // how many times the boss has called for aid
    log: [],
    outcome: null,            // 'win' | 'lose'
    outcomeShownAt: 0,
    hover: null,
    terrainCache: null,
  };

  if (encounter.party) {
    activeHeroes(encounter.party).forEach((saved, slot) => {
      if (saved.hp <= 0) return;
      const hero = createUnit(saved.cls, encounter.map ? encounter.map.heroCells[slot] : HERO_SLOTS[slot]);
      const stats = heroStats(saved, encounter.party);
      hero.stats = stats;
      hero.hp = saved.hp;
      hero.maxHp = stats.maxHp;
      hero.name = saved.name;
      hero.heroId = saved.id;
      battle.units.push(hero);
    });
  } else {
    // Test battles: the current party's classes at full strength, or the classic four.
    const lineup = party ? activeHeroes().map(h => h.cls) : CLASSIC_LINEUP;
    lineup.forEach((cls, slot) => battle.units.push(createUnit(cls, HERO_SLOTS[slot])));
  }

  const spawnCells = encounter.map ? encounter.map.spawnCells.map(c => ({ ...c })) : Hex.all.filter(cell =>
    cell.c >= ENEMY_ZONE.minC && cell.c <= ENEMY_ZONE.maxC && tileAt(cell) === TILE.FLOOR);

  if (encounter.boss) {
    const { type, hp } = encounter.boss, cell = encounter.map ? encounter.map.bossCell : encounter.boss.cell;
    const boss = createUnit(type, cell);
    boss.hp = boss.maxHp = Math.round((hp || boss.maxHp) * difficulty().hp);
    boss.stats.attack.damage = Math.max(1, boss.stats.attack.damage + depthDamage(encounter.depth) + difficulty().dmg);
    battle.units.push(boss);
    const taken = spawnCells.findIndex(s => Hex.same(s, cell));
    if (taken >= 0) spawnCells.splice(taken, 1);
  }
  for (const type of encounter.enemies) battle.units.push(scaleEnemy(createUnit(type, takeRandom(spawnCells)), encounter.depth || 1));

  return battle;
}

/**
 * Random walls and pits, retried until all floor is connected. Styles:
 *   arena    – open ground with plenty of cover (menu test battles)
 *   room     – a dungeon room: a few pillars and pits
 *   corridor – a long hall: solid walls top and bottom with a few alcoves
 */
function generateTiles(style = 'arena') {
  const start = { c: 1, r: 4 };
  const clusterRange = { arena: [7, 11], room: [4, 7], corridor: [2, 4] }[style] || [7, 11];
  const [minR, maxR] = style === 'corridor' ? [2, 6] : [0, Hex.rows - 1];
  for (let attempt = 0; attempt < 500; attempt++) {
    const tiles = Array.from({ length: Hex.rows }, () => Array(Hex.cols).fill(TILE.FLOOR));
    if (style === 'corridor') buildCorridorWalls(tiles);
    const clusters = randInt(...clusterRange);
    for (let i = 0; i < clusters; i++) {
      const cell = { c: randInt(OBSTACLE_ZONE.minC, OBSTACLE_ZONE.maxC), r: randInt(Math.max(minR, style === 'corridor' ? 3 : 0), Math.min(maxR, style === 'corridor' ? 5 : maxR)) };
      const kind = Math.random() < (style === 'corridor' ? 0.5 : 0.68) ? TILE.WALL : TILE.PIT;
      tiles[cell.r][cell.c] = kind;
      if (Math.random() < 0.45) {
        const options = Hex.neighbors(cell).filter(n =>
          n.c >= OBSTACLE_ZONE.minC && n.c <= OBSTACLE_ZONE.maxC && n.r >= minR && n.r <= maxR);
        if (options.length) { const n = pick(options); tiles[n.r][n.c] = kind; }
      }
    }
    if (floorIsConnected(tiles, start)) return tiles;
  }
  return Array.from({ length: Hex.rows }, () => Array(Hex.cols).fill(TILE.FLOOR));
}

function buildCorridorWalls(tiles) {
  for (let c = 0; c < Hex.cols; c++) tiles[0][c] = tiles[1][c] = tiles[7][c] = tiles[8][c] = TILE.WALL;
  for (let i = 0; i < 4; i++) tiles[pick([1, 7])][randInt(2, Hex.cols - 2)] = TILE.FLOOR;    // alcoves
}

function floorIsConnected(tiles, start) {
  const floorCount = Hex.all.filter(cell => walkable(tiles[cell.r][cell.c])).length;
  const seen = new Set([Hex.key(start)]), queue = [start];
  for (let i = 0; i < queue.length; i++) {
    for (const n of Hex.neighbors(queue[i])) {
      if (walkable(tiles[n.r][n.c]) && !seen.has(Hex.key(n))) { seen.add(Hex.key(n)); queue.push(n); }
    }
  }
  return seen.size === floorCount;
}

function logMessage(text) {
  battle.log.push(text);
  if (battle.log.length > 40) battle.log.shift();
}
