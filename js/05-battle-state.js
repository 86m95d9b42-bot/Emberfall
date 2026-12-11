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
    skillCooldown: def.skill ? SKILLS[def.skill].cooldown : 0, talent: null, ultimate: null,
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
    facing: def.team === 'hero' ? 1 : -1, walking: false, swing: 0, talentCooldown: 0, ultimateUsed: false,
    // what the figure is doing: 'strike' | 'recover' | 'shoot' | 'cast' (null with swing held also means casting);
    // draw: a bow drawn or a spell gathered, 0..1; hurt: a flinch fading 1 → 0, knocked toward hurtDir; fall: dying, 0..1
    action: null, draw: 0, hurt: 0, hurtDir: 0, fall: 0,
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

/* ---- ambushes: the party starts in the middle of the board with the monsters all around ---- */
const AMBUSH_CENTER = { c: 4, r: 3 };
const AMBUSH_RING = [3, 4, 2];                  // how far out the monsters stand, best first

/** The party's cells when ambushed, in party order: the front-liner in the middle, the rest close round. */
function ambushHeroCells() {
  return [AMBUSH_CENTER, Hex.neighbor(AMBUSH_CENTER, 2), Hex.neighbor(AMBUSH_CENTER, 4), Hex.neighbor(AMBUSH_CENTER, 0)];
}

/** A room with cover scattered around the edge, and the middle kept clear for the party. */
function ambushTiles(encounter) {
  const center = AMBUSH_CENTER, near = cell => Hex.distance(cell, center) <= 1;
  let tiles = null;
  for (let attempt = 0; attempt < 500 && !tiles; attempt++) {
    const t = Array.from({ length: Hex.rows }, () => Array(Hex.cols).fill(TILE.FLOOR));
    const spots = Hex.all.filter(cell => Hex.distance(cell, center) >= 2 && Hex.distance(cell, center) <= 5);
    for (let i = randInt(4, 7); i > 0 && spots.length; i--) {
      const cell = takeRandom(spots), kind = Math.random() < 0.68 ? TILE.WALL : TILE.PIT;
      t[cell.r][cell.c] = kind;
      if (Math.random() < 0.45) {
        const next = Hex.neighbors(cell).filter(n => !near(n) && Hex.distance(n, center) >= 2);
        if (next.length) { const n = pick(next); t[n.r][n.c] = kind; }
      }
    }
    if (floorIsConnected(t, center)) tiles = t;
  }
  tiles = tiles || Array.from({ length: Hex.rows }, () => Array(Hex.cols).fill(TILE.FLOOR));
  const theme = encounter.theme && themeById(encounter.theme);
  if (theme && (theme.hazard === 'water' || theme.hazard === 'lava')) {
    addBattleHazards(tiles, theme, Hex.all.filter(near), center, Hex.cols - 1, 0);
  }
  return tiles;
}

/** Floor cells in a ring round the party, taken evenly all the way round so the monsters come from every side. */
function ambushSpawnCells(tiles, count) {
  const center = AMBUSH_CENTER, mid = Hex.center(center);
  const open = cell => tiles[cell.r][cell.c] === TILE.FLOOR;
  const angle = cell => { const p = Hex.center(cell); return Math.atan2(p.y - mid.y, p.x - mid.x); };
  const cells = [];
  for (const d of AMBUSH_RING) {
    const ring = Hex.all.filter(cell => Hex.distance(cell, center) === d && open(cell) && !cells.some(c => Hex.same(c, cell)))
      .sort((a, b) => angle(a) - angle(b));
    if (!ring.length) continue;
    const need = Math.min(count - cells.length, ring.length), start = Math.random() * ring.length;
    for (let i = 0; i < need; i++) cells.push(ring[Math.floor(start + i * ring.length / need) % ring.length]);
    if (cells.length >= count) break;
  }
  // Anywhere else that's free, should a crowded board run out of ring.
  const rest = Hex.all.filter(cell => open(cell) && Hex.distance(cell, center) >= 2 && !cells.some(c => Hex.same(c, cell)));
  while (cells.length < count && rest.length) cells.push(takeRandom(rest));
  return cells;
}

function createBattle(encounter) {
  Guard.recoveries = 0;
  const ambush = !!encounter.ambush && !encounter.boss && !encounter.elite && !encounter.map;
  battle = {
    encounter,
    context: encounter.context || 'test',
    tiles: encounter.map ? encounter.map.tiles.map(row => [...row]) : ambush ? ambushTiles(encounter) : arenaTiles(encounter),
    ambush,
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
    brambles: [],             // { c, r, roundsLeft, damage, team }: a Druid's thorns, which hurt only that team's enemies
    hallowed: [],             // { c, r, roundsLeft, damage, heal, team }: a Paladin's Consecration
    slamWarning: null,        // cells the boss will hit on its next turn
    reinforced: 0,            // how many times the boss has called for aid
    log: [],
    outcome: null,            // 'win' | 'lose'
    outcomeShownAt: 0,
    hover: null,
    terrainCache: null,
  };

  const heroSlots = ambush ? ambushHeroCells() : HERO_SLOTS;
  if (encounter.party) {
    activeHeroes(encounter.party).forEach((saved, slot) => {
      if (saved.hp <= 0) return;
      const hero = createUnit(saved.cls, encounter.map ? encounter.map.heroCells[slot] : heroSlots[slot]);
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
    lineup.forEach((cls, slot) => battle.units.push(createUnit(cls, heroSlots[slot])));
  }

  const spawnCells = encounter.map ? encounter.map.spawnCells.map(c => ({ ...c })) : ambush ? ambushSpawnCells(battle.tiles, encounter.enemies.length) : Hex.all.filter(cell =>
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
  if (encounter.elite) {                          // a bounty's special monster: a tougher, named version of a local one
    const cell = ambush ? spawnCells.shift() : takeRandom(spawnCells);
    if (cell) {
      const elite = scaleEnemy(createUnit(encounter.elite.type, cell), encounter.depth || 1);
      elite.hp = elite.maxHp = Math.round(elite.maxHp * ELITE.hp);
      elite.stats.attack.damage += ELITE.dmg;
      elite.stats.armor += ELITE.armor;
      elite.name = encounter.elite.name;
      elite.elite = true;
      battle.units.push(elite);
    }
  }
  for (const type of encounter.enemies) {
    const cell = ambush ? spawnCells.shift() : takeRandom(spawnCells);
    if (cell) battle.units.push(scaleEnemy(createUnit(type, cell), encounter.depth || 1));
  }
  if (ambush) {                                   // everyone turns to face the middle
    const mid = Hex.center(AMBUSH_CENTER);
    for (const u of battle.units) if (u.team === 'enemy') u.facing = u.x < mid.x ? 1 : -1;
  }

  return battle;
}

/**
 * Random walls and pits, retried until all floor is connected. Styles:
 *   arena    – open ground with plenty of cover (menu test battles)
 *   room     – a dungeon room: a few pillars and pits
 *   corridor – a long hall: solid walls top and bottom with a few alcoves
 */
function generateTiles(style = 'arena') {
  const start = HERO_SLOTS[0];
  const clusterRange = { arena: [7, 11], room: [4, 7], corridor: [2, 4] }[style] || [7, 11];
  const last = Hex.rows - 1, mid = Math.floor(last / 2);
  const [minR, maxR] = style === 'corridor' ? [1, last - 1] : [0, last];
  for (let attempt = 0; attempt < 500; attempt++) {
    const tiles = Array.from({ length: Hex.rows }, () => Array(Hex.cols).fill(TILE.FLOOR));
    if (style === 'corridor') buildCorridorWalls(tiles);
    const clusters = randInt(...clusterRange);
    for (let i = 0; i < clusters; i++) {
      const cell = { c: randInt(OBSTACLE_ZONE.minC, OBSTACLE_ZONE.maxC), r: style === 'corridor' ? randInt(mid - 1, mid + 1) : randInt(minR, maxR) };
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
  const last = Hex.rows - 1;                      // one solid row top and bottom
  for (let c = 0; c < Hex.cols; c++) tiles[0][c] = tiles[last][c] = TILE.WALL;
  for (let i = 0; i < 4; i++) tiles[pick([0, last])][randInt(2, Hex.cols - 2)] = TILE.FLOOR;    // alcoves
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
