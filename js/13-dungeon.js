'use strict';
/* =========================================================================
   13. DUNGEON: PARTY, FLOOR GENERATION & EXPLORATION RULES
   A floor is a grid of rooms joined by corridors. The party moves one cell
   at a time; enemy groups wander toward it and start a battle on contact.
   Like sections 4–9, none of this touches the canvas.
   ========================================================================= */

const DUNGEON = {
  size: 33, minRooms: 6, maxRooms: 11, wakeDistance: 6, revealRadius: 4,
  roomEnemyChance: 0.5, chestChance: 0.4,
  twist: 0.88,               // growing-tree bias toward the newest cell: higher = longer corridors
  straight: 0.6,             // chance a corridor carries straight on when it can: higher = fewer bends
  loopChance: 0.04,          // extra openings that make loops and shortcuts
  recoverAfterWin: 0.1,      // living heroes regain this share of max HP after a victory
  reviveAfterWin: 0.1,       // fallen heroes get back up with this share of max HP
};
/** Floor sizes chosen at New Game. Rooms scale with the floor's area so larger floors are as full as small ones. */
const MAP_SIZES = {
  small:  { label: 'Small',  size: 33, minRooms: 6,  maxRooms: 11 },
  medium: { label: 'Medium', size: 45, minRooms: 10, maxRooms: 20 },
  large:  { label: 'Large',  size: 57, minRooms: 16, maxRooms: 32 },
};
const MAP_SIZE_ORDER = ['small', 'medium', 'large'];

/** Size the dungeon for this game (unknown or missing values mean small, the size older saves were made at). */
function applyMapSize(key) {
  const def = MAP_SIZES[key] || MAP_SIZES.small;
  DUNGEON.size = def.size; DUNGEON.minRooms = def.minRooms; DUNGEON.maxRooms = def.maxRooms;
  return MAP_SIZES[key] ? key : 'small';
}

const MAP = Object.freeze({ FLOOR: 0, WALL: 1, MOSSY: 2, DARK: 3, LOCKED: 4, SECRET: 5, DOOR: 6, GATE: 7, PILLAR: 8, STAIRS_DOWN: 9, STAIRS_UP: 10 });
/** The stairs are solid blocks set into the rock, open on one side only: step into that side to take them. */
const isStairsTile = t => t === MAP.STAIRS_DOWN || t === MAP.STAIRS_UP;
const STEP = [[1, 0], [0, 1], [-1, 0], [0, -1]];          // east, south, west, north (y grows downward)
const MOVE_OFFSET = { forward: 0, strafeRight: 1, back: 2, strafeLeft: 3 };

/**
 * Every two floors the dungeon changes character: textures, light, the monsters
 * that live there, and the hazards on its battle maps.
 */
const THEMES = [
  { id: 'cellars', name: 'The Cellars', wall: 'brick', wallColor: [112, 100, 122], floor: 'flagstone', floorColor: [74, 68, 80], ceiling: 'beams',
    light: [1, 0.86, 0.7], moss: 0.1, natives: ['goblin', 'archer', 'rat', 'bat'], pack: ['rat', 'rat', 'rat', 'rat'], hazard: null,
    battle: { floor: [46, 43, 58], wall: [61, 53, 73], wallTop: ['#7d718c', '#5a4f68'] } },
  { id: 'caves', name: 'Goblin Caves', wall: 'rock', wallColor: [118, 96, 74], floor: 'dirt', floorColor: [92, 74, 56], ceiling: 'rock',
    light: [1, 0.84, 0.64], moss: 0.15, natives: ['goblin', 'spider', 'shaman', 'sapper', 'troll'], pack: ['sapper', 'goblin', 'goblin'], hazard: 'rubble',
    battle: { floor: [64, 53, 42], wall: [52, 40, 32], wallTop: ['#4e3e30', '#382c22'] } },
  { id: 'crypt', name: 'The Old Crypt', wall: 'brick', wallColor: [150, 146, 136], floor: 'flagstone', floorColor: [96, 94, 90], ceiling: 'rock',
    light: [0.82, 0.9, 1], moss: -0.06, natives: ['archer', 'ghost', 'gravehook', 'zombie'], pack: ['gravehook', 'archer', 'ghost'], hazard: 'pits',
    battle: { floor: [58, 58, 62], wall: [84, 82, 80], wallTop: ['#a8a49a', '#7c786e'] } },
  { id: 'flooded', name: 'The Drowned Halls', wall: 'brick', wallColor: [78, 108, 106], floor: 'wet', floorColor: [58, 76, 82], ceiling: 'rock',
    light: [0.8, 0.95, 1], moss: 0.5, natives: ['bloat', 'spider', 'ghost', 'lurker', 'siren'], pack: ['lurker', 'lurker', 'spider'], hazard: 'water',
    battle: { floor: [40, 54, 58], wall: [50, 70, 70], wallTop: ['#6a9090', '#4a6a6a'] } },
  { id: 'forge', name: 'The Molten Forge', wall: 'basalt', wallColor: [70, 56, 54], floor: 'ember', floorColor: [58, 46, 44], ceiling: 'rock',
    light: [1, 0.78, 0.6], moss: 0, natives: ['orc', 'shaman', 'bloat', 'imp', 'golem'], pack: ['imp', 'imp', 'imp', 'orc'], hazard: 'lava',
    battle: { floor: [60, 47, 42], wall: [40, 30, 28], wallTop: ['#3e2e2a', '#2a1e1c'] } },
];
const themeFor = depth => THEMES[Math.floor((depth - 1) / 2) % THEMES.length];
const themeById = id => THEMES.find(t => t.id === id) || THEMES[0];

/** Enemy groups get tougher the deeper you go (later entries unlock with depth). */
const ENEMY_GROUPS = [
  ['goblin', 'goblin'],
  ['goblin', 'goblin', 'goblin'],
  ['goblin', 'goblin', 'archer'],
  ['spider', 'spider'],
  ['orc', 'goblin', 'shaman'],
  ['archer', 'archer', 'goblin'],
  ['ghost', 'ghost'],
  ['zombie', 'zombie', 'bat'],
  ['bloat', 'goblin', 'goblin'],
  ['orc', 'goblin', 'goblin', 'archer'],
  ['spider', 'spider', 'shaman'],
  ['orc', 'orc', 'archer'],
  ['ghost', 'bloat', 'archer', 'shaman'],
  ['orc', 'archer', 'archer', 'goblin', 'goblin'],
  ['orc', 'orc', 'shaman', 'spider', 'ghost'],
  ['troll', 'goblin', 'shaman', 'bat', 'bat'],
  ['golem', 'orc', 'siren', 'archer'],
  ['troll', 'zombie', 'ghost', 'shaman', 'archer'],
];

/** Shrine blessings last until the party returns to town; a new one replaces the old. */
const SHRINE_BLESSINGS = {
  might:   { name: 'Blessing of Might',   about: '+1 damage on every attack.', dmg: 1, icon: 'swords' },
  ward:    { name: 'Blessing of Warding', about: '+1 armour for every hero.', armor: 1, icon: 'shield' },
  swift:   { name: 'Blessing of Swiftness', about: '+1 move for every hero.', move: 1, icon: 'boots' },
  vigor:   { name: 'Blessing of Vigour',  about: '+6 max HP, and the party is fully healed now.', hp: 6, heal: true, icon: 'ankh' },
  focus:   { name: 'Blessing of Focus',   about: '+2 skill power for every hero.', power: 2, icon: 'sun' },
  fortune: { name: 'Blessing of Fortune', about: '+50% gold from battles.', gold: 0.5, icon: 'coin' },
};

/** Who can notice hidden traps and secret doors, and how likely they are to on each step. */
const PERCEPTION = { rogue: 0.75, ranger: 0.55, monk: 0.45, bard: 0.4 };

const TRAPS = {
  spikes:   { name: 'Spike trap', min: 1 },
  darts:    { name: 'Dart trap', min: 1 },
  gas:      { name: 'Gas trap', min: 2 },
  alarm:    { name: 'Alarm bell', min: 1 },
  trapdoor: { name: 'Trapdoor', min: 2 },
};

let party = null;      // everything that persists: heroes, gear, gold, quests (see section 16)
let dungeon = null;    // the current floor
let explorer = null;   // the party's position, facing and animation state

const cellKey = ({ x, y }) => y * DUNGEON.size + x;
const inMap = (x, y) => x >= 0 && y >= 0 && x < DUNGEON.size && y < DUNGEON.size;

function rollEnemyGroup(depth) {
  // Sometimes a pack of the floor's own monsters instead of a mixed warband.
  const theme = themeFor(depth);
  if (theme.pack && Math.random() < 0.2) return [...theme.pack];
  const highest = Math.min(ENEMY_GROUPS.length - 1, depth * 2 + 2);
  const lowest = Math.min(highest, Math.max(0, depth * 2 - 5));
  const group = [...ENEMY_GROUPS[randInt(lowest, highest)]];
  // The locals: often one member is swapped for a creature that lives on this kind of floor.
  const natives = theme.natives;
  if (Math.random() < 0.5) group[randInt(0, group.length - 1)] = pick(natives);
  return group;
}

/** Each boss brings its own kind of escort, growing with depth. */
function bossEscort(depth, type = 'ogre') {
  const kin = { ogre: ['goblin', 'archer', 'goblin', 'orc'], lich: ['archer', 'ghost', 'archer', 'shaman'], spiderQueen: ['spider', 'goblin', 'spider', 'bloat'],
    emberKing: ['orc', 'imp', 'shaman', 'imp'] }[type];
  return kin.slice(0, Math.min(kin.length, depth < 2 ? 1 : depth < 3 ? 2 : depth < 4 ? 3 : 4));
}

/** The bottom of the dungeon: the Ember King waits here, and there are no stairs further down. */
const FINAL_DEPTH = 10;
const isFinalDepth = depth => depth >= FINAL_DEPTH;
const bossTypeFor = depth => (isFinalDepth(depth) ? 'emberKing' : BOSS_ROTATION[(depth - 1) % BOSS_ROTATION.length]);
/** The floor boss grows tougher with depth (the menu's test bosses use their base HP). */
const bossHp = (depth, type = 'ogre') => Math.round((SCALING.bossHpBase + depth * SCALING.bossHpPerDepth) * ((UNIT_TYPES[type].bossHpScale || 1)));

function groupName(group) {
  if (group.boss) return `${UNIT_TYPES[group.bossType || 'ogre'].name} and escort`;
  if (group.elite) return group.enemies.length ? `${group.elite.name} and escort` : group.elite.name;
  const counts = {};
  for (const type of group.enemies) counts[type] = (counts[type] || 0) + 1;
  return Object.entries(counts)
    .map(([type, n]) => (n === 1 ? UNIT_TYPES[type].name : `${n} ${UNIT_TYPES[type].name}s`))
    .join(', ');
}

/* ---- floor generation ----
   Rooms sit on odd coordinates; every other odd cell is filled with a twisting
   maze (growing tree), so corridors wind, branch and dead-end all over the floor.
   Regions are then joined with single openings, plus a few extra for loops. */

function generateFloor(depth) {
  const n = DUNGEON.size, theme = themeFor(depth);
  for (let attempt = 1; ; attempt++) {
    const grid = Array.from({ length: n }, () => Array(n).fill(MAP.WALL));
    const rooms = placeRooms(grid);
    if (rooms.length < DUNGEON.minRooms) continue;
    carveMaze(grid, theme.id === 'caves' ? 0.95 : DUNGEON.twist, theme.id === 'caves' ? 0.35 : DUNGEON.straight);
    connectRegions(grid, rooms);
    trimDeadEnds(grid, 0.25);
    const floor = {
      depth, theme: theme.id, grid, rooms, entities: [], explored: new Uint8Array(n * n), keys: new Set(),
      spotted: new Set(), overlay: null, doors: new Map(), pillars: [], lockOrder: [], attempts: attempt,
    };
    if (!placeStairs(floor)) continue;
    placePillars(floor);
    placeDoors(floor);
    decorateWalls(grid, depth, theme);
    if (!populateFloor(floor)) continue;
    floor.check = verifyFloor(floor);
    if (floor.check.ok) return floor;
    if (attempt > 40) { unlockEverything(floor); floor.check = verifyFloor(floor); if (floor.check.ok) return floor; }
  }
}

/** Odd-aligned rooms of 3, 5 or 7 cells a side, never touching. */
function placeRooms(grid) {
  const n = DUNGEON.size, rooms = [];
  for (let tries = 0, most = Math.round(400 * (n / 33) ** 2); tries < most && rooms.length < DUNGEON.maxRooms; tries++) {
    const w = pick([3, 3, 5, 5, 7]), h = pick([3, 3, 5, 5, 7]);
    const x = randInt(0, (n - w - 1) >> 1) * 2 + 1, y = randInt(0, (n - h - 1) >> 1) * 2 + 1;
    if (x + w > n - 1 || y + h > n - 1) continue;
    if (rooms.some(r => x < r.x + r.w + 1 && x + w + 1 > r.x && y < r.y + r.h + 1 && y + h + 1 > r.y)) continue;
    rooms.push({ x, y, w, h });
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) grid[yy][xx] = MAP.FLOOR;
  }
  return rooms;
}

const roomCenter = room => ({ x: room.x + (room.w >> 1), y: room.y + (room.h >> 1) });

/**
 * Fill every unused odd cell with maze corridors (growing tree). `twist` near 1 follows the newest
 * cell, making long halls; `straight` is the chance a corridor keeps going the same way when it can.
 */
function carveMaze(grid, twist, straight) {
  const n = DUNGEON.size;
  for (let sy = 1; sy < n - 1; sy += 2) for (let sx = 1; sx < n - 1; sx += 2) {
    if (grid[sy][sx] !== MAP.WALL) continue;
    grid[sy][sx] = MAP.FLOOR;
    const live = [{ x: sx, y: sy, dir: -1 }];
    while (live.length) {
      const index = Math.random() < twist ? live.length - 1 : randInt(0, live.length - 1);
      const cell = live[index];
      const open = [0, 1, 2, 3].filter(d => {
        const x = cell.x + STEP[d][0] * 2, y = cell.y + STEP[d][1] * 2;
        return x > 0 && y > 0 && x < n - 1 && y < n - 1 && grid[y][x] === MAP.WALL;
      });
      if (!open.length) { live.splice(index, 1); continue; }
      const d = open.includes(cell.dir) && Math.random() < straight ? cell.dir : pick(open);
      grid[cell.y + STEP[d][1]][cell.x + STEP[d][0]] = MAP.FLOOR;
      const next = { x: cell.x + STEP[d][0] * 2, y: cell.y + STEP[d][1] * 2, dir: d };
      grid[next.y][next.x] = MAP.FLOOR;
      live.push(next);
    }
  }
}

/** Label connected floor areas: returns an Int32Array of region ids (-1 = wall). */
function labelRegions(grid) {
  const n = DUNGEON.size, region = new Int32Array(n * n).fill(-1);
  let id = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (grid[y][x] !== MAP.FLOOR || region[y * n + x] >= 0) continue;
    const stack = [[x, y]];
    region[y * n + x] = id;
    while (stack.length) {
      const [cx, cy] = stack.pop();
      for (const [dx, dy] of STEP) {
        const nx = cx + dx, ny = cy + dy;
        if (inMap(nx, ny) && grid[ny][nx] === MAP.FLOOR && region[ny * n + nx] < 0) { region[ny * n + nx] = id; stack.push([nx, ny]); }
      }
    }
    id++;
  }
  return region;
}

/** Open one wall between every pair of separate areas (a spanning tree), plus a few for loops. */
function connectRegions(grid, rooms) {
  const n = DUNGEON.size, region = labelRegions(grid);
  const parent = new Map();
  const find = a => { while (parent.has(a) && parent.get(a) !== a) a = parent.get(a); return a; };
  const connectors = [];
  for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
    if (grid[y][x] !== MAP.WALL) continue;
    for (const [ax, ay, bx, by] of [[x - 1, y, x + 1, y], [x, y - 1, x, y + 1]]) {
      const a = region[ay * n + ax], b = region[by * n + bx];
      if (a >= 0 && b >= 0 && a !== b) connectors.push({ x, y, a, b });
    }
  }
  for (let i = connectors.length - 1; i > 0; i--) { const j = randInt(0, i); [connectors[i], connectors[j]] = [connectors[j], connectors[i]]; }
  for (const c of connectors) {
    const ra = find(c.a), rb = find(c.b);
    if (ra !== rb) { parent.set(ra, rb); grid[c.y][c.x] = MAP.FLOOR; }
    else if (Math.random() < DUNGEON.loopChance) grid[c.y][c.x] = MAP.FLOOR;
  }
}

const floorNeighbors = (grid, x, y) => STEP.filter(([dx, dy]) => inMap(x + dx, y + dy) && grid[y + dy][x + dx] === MAP.FLOOR).length;

/** Shorten some dead ends a little so they aren't all the same length; most survive. */
function trimDeadEnds(grid, share) {
  const n = DUNGEON.size;
  for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
    if (grid[y][x] !== MAP.FLOOR || floorNeighbors(grid, x, y) !== 1 || Math.random() > share) continue;
    let cx = x, cy = y;
    for (let k = 0; k < 2 && grid[cy][cx] === MAP.FLOOR && floorNeighbors(grid, cx, cy) === 1; k++) {
      const [dx, dy] = STEP.find(([dx, dy]) => grid[cy + dy][cx + dx] === MAP.FLOOR);
      grid[cy][cx] = MAP.WALL;
      cx += dx; cy += dy;
    }
  }
}

/**
 * Every place a stairs block can go: a wall square with open floor on one side (its landing) and rock
 * everywhere else around it: to its left and right, behind it, and behind it on both diagonals. Either the end of a hallway (the dead end itself becomes the block) or a
 * niche in a room's wall. `dir` is the way from the block to its landing.
 */
function stairSpots(floor) {
  const { grid, rooms } = floor, n = DUNGEON.size, out = [];
  const rock = (x, y) => !inMap(x, y) || grid[y][x] === MAP.WALL;
  const fits = (x, y, d) => {
    if (!(x > 0 && y > 0 && x < n - 1 && y < n - 1) || ![0, 1, 2, 3].every(k => k === d || rock(x + STEP[k][0], y + STEP[k][1]))) return false;
    const [bx, by] = STEP[(d + 2) % 4];                                         // the corners behind it
    return [1, 3].every(k => rock(x + bx + STEP[(d + k) % 4][0], y + by + STEP[(d + k) % 4][1]));
  };
  for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
    if (grid[y][x] !== MAP.FLOOR || roomAt(floor, x, y) || floorNeighbors(grid, x, y) !== 1) continue;
    const d = STEP.findIndex(([dx, dy]) => grid[y + dy][x + dx] === MAP.FLOOR), landing = { x: x + STEP[d][0], y: y + STEP[d][1] };
    if (fits(x, y, d) && floorNeighbors(grid, landing.x, landing.y) >= 2) out.push({ x, y, dir: d, landing, where: 'hall' });
  }
  for (const room of rooms) {
    const edge = [];
    for (let x = room.x; x < room.x + room.w; x++) edge.push([x, room.y - 1, 1], [x, room.y + room.h, 3]);
    for (let y = room.y; y < room.y + room.h; y++) edge.push([room.x - 1, y, 0], [room.x + room.w, y, 2]);
    for (const [x, y, d] of edge) if (rock(x, y) && fits(x, y, d)) out.push({ x, y, dir: d, landing: { x: x + STEP[d][0], y: y + STEP[d][1] }, where: 'room', room });
  }
  return out;
}

/**
 * Set the stairs up (where the party arrives) and, above the bottom floor, the stairs down far from them.
 * Each may be in a room's wall or at the end of a hallway. Returns false if the floor has no room for them.
 */
function placeStairs(floor) {
  const { grid, depth } = floor, spots = stairSpots(floor);
  if (!spots.length) return false;
  const byPlace = list => { const rooms = list.filter(s => s.where === 'room'), halls = list.filter(s => s.where === 'hall'); return rooms.length && halls.length ? (Math.random() < 0.5 ? rooms : halls) : list; };
  const up = pick(byPlace(spots));
  floor.start = { ...up.landing };
  if (up.room) floor.rooms = [up.room, ...floor.rooms.filter(r => r !== up.room)];   // the room the party arrives in comes first
  grid[up.y][up.x] = MAP.STAIRS_UP;
  floor.entities.push({ kind: 'exit', x: up.x, y: up.y, rx: up.x, ry: up.y, landing: { ...up.landing }, dir: up.dir });
  if (isFinalDepth(depth)) return true;                                       // the bottom floor: no way further down
  const dist = distancesFrom(grid, floor.start);
  const far = stairSpots(floor).filter(s => dist[cellKey(s.landing)] > 0                       // looked for again: never beside the stairs up
    && !(s.landing.x === up.landing.x && s.landing.y === up.landing.y) && !(s.x === up.landing.x && s.y === up.landing.y))
    .sort((a, b) => dist[cellKey(b.landing)] - dist[cellKey(a.landing)]);
  if (!far.length) return false;
  const down = pick(byPlace(far.slice(0, Math.max(3, Math.ceil(far.length / 4)))));
  if (dist[cellKey(down.landing)] < 8) return false;
  grid[down.y][down.x] = MAP.STAIRS_DOWN;
  floor.entities.push({ kind: 'stairs', x: down.x, y: down.y, rx: down.x, ry: down.y, landing: { ...down.landing }, dir: down.dir });
  return true;
}

/** Is a stairs block walled in: rock left, right, behind and on both corners behind, its landing open floor? */
function stairsEnclosed(grid, e) {
  const solid = (x, y) => !inMap(x, y) || isWallTile(grid[y][x]), d = e.dir, [bx, by] = STEP[(d + 2) % 4];
  if (!isStairsTile(grid[e.y][e.x]) || !inMap(e.landing.x, e.landing.y) || isWallTile(grid[e.landing.y][e.landing.x])) return false;
  return [1, 2, 3].every(k => solid(e.x + STEP[(d + k) % 4][0], e.y + STEP[(d + k) % 4][1]))
    && [1, 3].every(k => solid(e.x + bx + STEP[(d + k) % 4][0], e.y + by + STEP[(d + k) % 4][1]));
}

/** Is (x, y) next to a stairs block, side by side or at a corner? (Its walls must stay solid.) */
function besideStairs(grid, x, y) {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && inMap(x + dx, y + dy) && isStairsTile(grid[y + dy][x + dx])) return true;
  return false;
}

/** The stairs entity for a stairs block's landing, or the stairs themselves (`kind` 'stairs' or 'exit'). */
const stairsOf = (floor, kind) => floor.entities.find(e => e.kind === kind) || null;

/**
 * Pillars: four columns in the middle of larger rooms (the room's edge stays free, so they never
 * block a route). Here and there the thin wall between two corridors is opened up instead: a barred
 * window, a heap of rubble where it caved in, or a crumbled arch. You can see through these into the
 * next corridor but not walk through. `axis` is the way you look through the gap (as for doors).
 */
const WALL_GAP_KINDS = ['bars', 'rubble', 'arch'];
function placePillars(floor) {
  const { grid, rooms } = floor;
  for (const room of rooms) {
    if (room.w < 5 || room.h < 5 || Math.random() > 0.6) continue;
    const xs = room.w === 7 ? [room.x + 2, room.x + 4] : [room.x + 1, room.x + 3];
    const ys = room.h === 7 ? [room.y + 2, room.y + 4] : [room.y + 1, room.y + 3];
    for (const x of xs) for (const y of ys) grid[y][x] = MAP.PILLAR;
  }
  const n = DUNGEON.size;
  for (let y = 2; y < n - 2; y++) for (let x = 2; x < n - 2; x++) {
    if (grid[y][x] !== MAP.WALL || Math.random() > 0.08 || besideStairs(grid, x, y)) continue;
    const across = [[x - 1, y, x + 1, y, x, y - 1, x, y + 1], [x, y - 1, x, y + 1, x - 1, y, x + 1, y]].findIndex(([ax, ay, bx, by, cx, cy, dx, dy]) =>
      grid[ay][ax] === MAP.FLOOR && grid[by][bx] === MAP.FLOOR && grid[cy][cx] === MAP.WALL && grid[dy][dx] === MAP.WALL
      && !roomAt(floor, ax, ay) && !roomAt(floor, bx, by));
    const crowded = STEP.some(([dx, dy]) => grid[y + dy * 2] && grid[y + dy * 2][x + dx * 2] === MAP.PILLAR);
    if (across < 0 || crowded) continue;
    grid[y][x] = MAP.PILLAR;
    floor.pillars.push({ kind: pick(WALL_GAP_KINDS), axis: across === 0 ? 'x' : 'y', x, y, rx: x, ry: y });
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (grid[y][x] === MAP.PILLAR && !floor.pillars.some(p => p.x === x && p.y === y)) floor.pillars.push({ kind: 'pillar', x, y, rx: x, ry: y });
  }
}

/** The barred window, rubble or arch in the wall at (x, y) on a floor, if there is one. */
const wallGapCache = new WeakMap();
function wallGapAt(floor, x, y) {
  let byCell = wallGapCache.get(floor.pillars);
  if (!byCell) {
    byCell = new Map(floor.pillars.filter(p => WALL_GAP_KINDS.includes(p.kind) && (p.axis === 'x' || p.axis === 'y')).map(p => [p.y * DUNGEON.size + p.x, p]));
    wallGapCache.set(floor.pillars, byCell);
  }
  return byCell.get(y * DUNGEON.size + x) || null;
}

const WALL_GAP_BUMP = {
  bars: 'Iron bars are set into the wall. You can see the passage beyond, but not squeeze through.',
  rubble: 'The wall has caved in here, but the rubble is piled too high and loose to climb.',
  arch: 'An old arch, bricked up to the waist and crumbling. Too narrow and unsteady to climb through.',
};

/** Solid wall tiles (a door must have one of these on each side). */
const isWallTile = t => t === MAP.WALL || t === MAP.MOSSY || t === MAP.DARK;

/**
 * Which way a door at (x, y) would face. 'x': the passage runs east-west, so the door is a thin wall
 * running north-south through the middle of the square, with solid wall to its north and south.
 * 'y': the passage runs north-south, with solid wall to the east and west. null: no door fits here.
 */
function doorAxis(grid, x, y) {
  if (!inMap(x - 1, y) || !inMap(x + 1, y) || !inMap(x, y - 1) || !inMap(x, y + 1)) return null;
  const open = t => t === MAP.FLOOR || t === MAP.DOOR || t === MAP.LOCKED || t === MAP.GATE;
  if (open(grid[y][x - 1]) && open(grid[y][x + 1]) && isWallTile(grid[y - 1][x]) && isWallTile(grid[y + 1][x])) return 'x';
  if (open(grid[y - 1][x]) && open(grid[y + 1][x]) && isWallTile(grid[y][x - 1]) && isWallTile(grid[y][x + 1])) return 'y';
  return null;
}

/** A door in every room entrance that can take one, and a few in the middle of straight corridors. All start as plain wooden doors. */
function placeDoors(floor) {
  const { grid, rooms } = floor, n = DUNGEON.size;
  const addDoor = (x, y, room) => {
    const axis = doorAxis(grid, x, y);
    if (!axis) return false;
    grid[y][x] = MAP.DOOR;
    floor.doors.set(cellKey({ x, y }), { x, y, kind: 'wood', room, axis, open: 0 });
    return true;
  };
  // No door may touch another, side by side or at a corner; such an entrance stays an open archway.
  const touchesDoor = (x, y) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && floor.doors.has(cellKey({ x: x + dx, y: y + dy }))) return true; return false; };
  for (const room of rooms) for (const o of roomOpenings(grid, room)) if (!floor.doors.has(cellKey(o)) && !touchesDoor(o.x, o.y)) addDoor(o.x, o.y, room);
  const nearDoor = (x, y) => { for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (inMap(x + dx, y + dy) && grid[y + dy][x + dx] === MAP.DOOR) return true; return false; };
  const start = floor.start || roomCenter(rooms[0]);
  const cells = [];
  for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
    if (grid[y][x] !== MAP.FLOOR || roomAt(floor, x, y)) continue;
    if (doorAxis(grid, x, y) && Math.abs(x - start.x) + Math.abs(y - start.y) > 6) cells.push({ x, y });
  }
  const want = Math.min(7, 3 + Math.floor(floor.depth / 2));
  let added = 0;
  for (let i = 0; i < want * 3 && cells.length && added < want; i++) {
    const c = takeRandom(cells);
    if (nearDoor(c.x, c.y) || !doorAxis(grid, c.x, c.y)) continue;
    if (addDoor(c.x, c.y, null)) added++;
  }
}

/** Some walls get moss or darker stone, depending on the floor's theme. */
function decorateWalls(grid, depth, theme) {
  const moss = theme.moss + depth * 0.02;
  for (let y = 0; y < DUNGEON.size; y++) for (let x = 0; x < DUNGEON.size; x++) {
    if (grid[y][x] !== MAP.WALL) continue;
    const r = hash(x, y, depth * 7 + 1);
    grid[y][x] = r < moss ? MAP.MOSSY : r > 0.9 ? MAP.DARK : MAP.WALL;
  }
}

/** Tiles that are part of the maze's layout (doors and secret walls can all be got through somehow). */
const STRUCTURE = new Set([MAP.FLOOR, MAP.DOOR, MAP.LOCKED, MAP.GATE, MAP.SECRET]);
const structural = t => STRUCTURE.has(t);

/** Walking distance from `start` to every cell (-1 = unreachable). `pass(tile, x, y)` says what can be crossed. */
function distancesFrom(grid, start, pass = t => t === MAP.FLOOR) {
  const n = DUNGEON.size, dist = new Int32Array(n * n).fill(-1);
  dist[cellKey(start)] = 0;
  const queue = [{ x: start.x, y: start.y }];
  for (let i = 0; i < queue.length; i++) {
    const cell = queue[i];
    for (const [dx, dy] of STEP) {
      const next = { x: cell.x + dx, y: cell.y + dy };
      if (!inMap(next.x, next.y)) continue;
      if (!pass(grid[next.y][next.x], next.x, next.y) || dist[cellKey(next)] >= 0) continue;
      dist[cellKey(next)] = dist[cellKey(cell)] + 1;
      queue.push(next);
    }
  }
  return dist;
}

function roomAt(floor, x, y) {
  return floor.rooms.find(r => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) || null;
}

/** Cells just outside a room that lead into it (floor, or the door already standing there). */
function roomOpenings(grid, room) {
  const out = [], open = t => t === MAP.FLOOR || t === MAP.DOOR || t === MAP.LOCKED || t === MAP.GATE;
  for (let x = room.x; x < room.x + room.w; x++) for (const y of [room.y - 1, room.y + room.h]) if (inMap(x, y) && open(grid[y][x])) out.push({ x, y });
  for (let y = room.y; y < room.y + room.h; y++) for (const x of [room.x - 1, room.x + room.w]) if (inMap(x, y) && open(grid[y][x])) out.push({ x, y });
  return out;
}

const deadEndsOf = (floor) => {
  const out = [], g = floor.grid, open = (x, y) => inMap(x, y) && structural(g[y][x]);
  for (let y = 1; y < DUNGEON.size - 1; y++) for (let x = 1; x < DUNGEON.size - 1; x++) {
    if (g[y][x] === MAP.FLOOR && STEP.filter(([dx, dy]) => open(x + dx, y + dy)).length === 1 && !roomAt(floor, x, y)) out.push({ x, y });
  }
  return out;
};

const KEY_COLORS = {
  bronze:  { name: 'Bronze', color: '#d08a4a' },
  silver:  { name: 'Silver', color: '#dfe3ee' },
  jade:    { name: 'Jade', color: '#5ad08a' },
  crimson: { name: 'Crimson', color: '#e0414a' },
  azure:   { name: 'Azure', color: '#5aa8ff' },
  gold:    { name: 'Gold vault', color: '#ffd35a' },
};

/**
 * Lay out a floor: the boss on the stairs in the farthest room, a sealed vault, locked doors and
 * portcullis gates (with their keys and levers placed so the floor can always be solved), secret
 * stashes, a shrine, maybe a merchant, then enemies, chests and traps. Returns false to start over.
 */
function populateFloor(floor) {
  const { depth, rooms, grid } = floor;
  const start = floor.start;
  let dist = distancesFrom(grid, start, structural);
  const others = rooms.slice(1).sort((a, b) => dist[cellKey(roomCenter(b))] - dist[cellKey(roomCenter(a))]);

  const taken = new Set([cellKey(start)]);
  for (const e of floor.entities) taken.add(cellKey(e));
  const place = entity => { taken.add(cellKey(entity)); floor.entities.push({ ...entity, rx: entity.x, ry: entity.y }); return entity; };
  const freeCellIn = room => {
    for (let i = 0; i < 40; i++) {
      const cell = { x: randInt(room.x, room.x + room.w - 1), y: randInt(room.y, room.y + room.h - 1) };
      if (grid[cell.y][cell.x] === MAP.FLOOR && !taken.has(cellKey(cell))) return cell;
    }
    return null;
  };

  // The boss stands on the landing in front of the stairs down; on the bottom floor, in the throne room.
  const bossType = bossTypeFor(depth), final = isFinalDepth(depth), down = stairsOf(floor, 'stairs');
  const stairs = final || !down ? roomCenter(others[0]) : { ...down.landing };
  taken.add(cellKey(stairs));
  floor.entities.push({ kind: 'enemies', boss: true, final, bossType, enemies: bossEscort(depth, bossType), ...stairs, rx: stairs.x, ry: stairs.y });

  const vault = makeVault(floor, others.slice(1), start);
  if (vault) place({ kind: 'chest', gold: 40 + depth * 12, magic: 'rare', vault: true, ...roomCenter(vault.room) });

  // Secret stashes first (so a key never ends up sealed away), then the locks and what opens them.
  dist = distancesFrom(grid, start, structural);
  let secrets = 0;
  for (const end of deadEndsOf(floor).filter(e => dist[cellKey(e)] > 6 && !taken.has(cellKey(e)))) {
    if (secrets >= 2 || Math.random() < 0.6) continue;
    const [dx, dy] = STEP.find(([dx, dy]) => structural(grid[end.y + dy][end.x + dx]));
    const seal = { x: end.x + dx, y: end.y + dy };
    if (grid[seal.y][seal.x] !== MAP.FLOOR || floorNeighbors(grid, seal.x, seal.y) !== 2 || roomAt(floor, seal.x, seal.y) || taken.has(cellKey(seal))) continue;
    grid[seal.y][seal.x] = MAP.SECRET;
    place({ kind: 'chest', gold: 25 + depth * 8, magic: Math.random() < 0.6 ? 'magic' : null, ...end });
    secrets++;
  }
  dist = distancesFrom(grid, start, structural);
  for (let tries = 0; tries < 300; tries++) {                                   // a secret shortcut
    const x = randInt(2, DUNGEON.size - 3), y = randInt(2, DUNGEON.size - 3);
    if (![MAP.WALL, MAP.MOSSY, MAP.DARK].includes(grid[y][x])) continue;
    if (STEP.some(([dx, dy]) => floor.doors.has(cellKey({ x: x + dx, y: y + dy }))) || besideStairs(grid, x, y)) continue;   // never a hole in a stairs block's walls
    const pair = [[x - 1, y, x + 1, y], [x, y - 1, x, y + 1]].find(([ax, ay, bx, by]) =>
      grid[ay][ax] === MAP.FLOOR && grid[by][bx] === MAP.FLOOR && !roomAt(floor, ax, ay) && !roomAt(floor, bx, by)
      && dist[cellKey({ x: ax, y: ay })] >= 0 && dist[cellKey({ x: bx, y: by })] >= 0
      && Math.abs(dist[cellKey({ x: ax, y: ay })] - dist[cellKey({ x: bx, y: by })]) > 24);
    if (pair) { grid[y][x] = MAP.SECRET; break; }
  }

  if (!assignLocks(floor, start, taken, place, vault)) return false;

  dist = distancesFrom(grid, start, structural);
  const reachable = c => dist[cellKey(c)] >= 0;

  // Healing fountains, a shrine, and from depth 2 sometimes a merchant (each in its own room's centre).
  const open = others.slice(1).filter(r => !vault || r !== vault.room);
  const fountainRooms = [open[Math.floor(open.length / 2)]];
  if (open.length >= 6) fountainRooms.push(open[1]);
  for (const room of fountainRooms.filter(Boolean)) { const c = freeCellIn(room); if (c) place({ kind: 'fountain', ...c }); }
  const spare = open.filter(r => !fountainRooms.includes(r) && !taken.has(cellKey(roomCenter(r))) && grid[roomCenter(r).y][roomCenter(r).x] === MAP.FLOOR);
  if (spare.length && Math.random() < 0.75) place({ kind: 'shrine', ...roomCenter(spare.shift()) });
  if (depth >= 2 && spare.length && Math.random() < 0.6) place({ kind: 'merchant', stock: merchantStock(depth), ...roomCenter(spare.shift()) });

  for (const room of open) {
    if (Math.random() < DUNGEON.roomEnemyChance) { const c = freeCellIn(room); if (c) place({ kind: 'enemies', enemies: rollEnemyGroup(depth), ...c }); }
    if (Math.random() < DUNGEON.chestChance) { const c = freeCellIn(room); if (c) place({ kind: 'chest', gold: randInt(10, 25) + depth * 5, ...c }); }
  }

  const ends = deadEndsOf(floor).filter(e => reachable(e) && !taken.has(cellKey(e)) && dist[cellKey(e)] > 5);
  for (let i = 0; i < 4 && ends.length; i++) {
    const e = takeRandom(ends);
    if (Math.random() < 0.55) place({ kind: 'chest', gold: randInt(8, 18) + depth * 4, ...e });
  }

  const corridorCells = [];
  for (let y = 0; y < DUNGEON.size; y++) for (let x = 0; x < DUNGEON.size; x++) {
    const cell = { x, y };
    if (grid[y][x] === MAP.FLOOR && !roomAt(floor, x, y) && dist[cellKey(cell)] >= 8 && !taken.has(cellKey(cell))) corridorCells.push(cell);
  }
  for (let i = 0; i < Math.min(7, depth + 2) && corridorCells.length; i++) {
    place({ kind: 'enemies', enemies: rollEnemyGroup(depth), ...takeRandom(corridorCells) });
  }

  // Hidden traps in plain corridor cells (never at junctions, so they can't block a route).
  const trapCells = corridorCells.filter(c => floorNeighbors(grid, c.x, c.y) === 2 && dist[cellKey(c)] >= 5 && !taken.has(cellKey(c)));
  const kinds = Object.keys(TRAPS).filter(k => TRAPS[k].min <= depth && !(k === 'trapdoor' && isFinalDepth(depth)));
  for (let i = 0; i < Math.min(8, 2 + depth) && trapCells.length; i++) {
    place({ kind: 'trap', trap: pick(kinds), hidden: true, ...takeRandom(trapCells) });
  }
  return true;
}

/** Is there a door right beside (x, y), side by side or at a corner? Cells in `ignore` don't count. */
function doorsTouching(floor, x, y, ignore = []) {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dy) continue;
    const k = cellKey({ x: x + dx, y: y + dy });
    if (floor.doors.has(k) && !ignore.some(c => cellKey(c) === k)) return true;
  }
  return false;
}

/** Pick a side room that can be sealed with a single door without cutting anything else off. */
function makeVault(floor, candidates, start) {
  const { grid } = floor;
  const count = pass => { const d = distancesFrom(grid, start, pass); let k = 0; for (const v of d) if (v >= 0) k++; return k; };
  for (const room of candidates.slice().sort(() => Math.random() - 0.5)) {
    const doors = roomOpenings(grid, room);
    if (!doors.length || room.w * room.h > 25) continue;
    const before = count(structural);
    const lonely = doors.filter(d => !doorsTouching(floor, d.x, d.y, doors) && doorAxis(grid, d.x, d.y));
    if (!lonely.length) continue;
    const keep = pick(lonely), closed = doors.filter(d => d !== keep);
    const saved = closed.map(d => grid[d.y][d.x]);
    for (const d of closed) { grid[d.y][d.x] = MAP.WALL; floor.doors.delete(cellKey(d)); }
    const keepKey = cellKey(keep);
    const reached = count((t, x, y) => structural(t) && !(x === keep.x && y === keep.y));
    const roomCells = room.w * room.h - [...Array(room.w * room.h)].filter((_, i) => grid[room.y + Math.floor(i / room.w)][room.x + (i % room.w)] === MAP.PILLAR).length;
    if (reached === before - closed.length - roomCells - 1) {
      floor.doors.delete(keepKey);
      floor.doors.set(keepKey, { x: keep.x, y: keep.y, kind: 'key', color: 'gold', room, vault: true, axis: doorAxis(grid, keep.x, keep.y), open: 0 });
      grid[keep.y][keep.x] = MAP.LOCKED;
      return { room, door: keep };
    }
    closed.forEach((d, i) => { grid[d.y][d.x] = saved[i]; if (saved[i] === MAP.DOOR) floor.doors.set(cellKey(d), { x: d.x, y: d.y, kind: 'wood', room, axis: doorAxis(grid, d.x, d.y), open: 0 }); });
  }
  return null;
}

/**
 * The floor cells cut off from `start` when only the door at (x, y) is shut: everything else, other
 * locks and secret walls included, counts as open. Empty means the door can be walked around.
 */
function cutOffBy(floor, start, door) {
  const { grid } = floor, n = DUNGEON.size;
  const dist = distancesFrom(grid, start, (t, x, y) => structural(t) && !(x === door.x && y === door.y));
  const behind = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (grid[y][x] === MAP.FLOOR && dist[y * n + x] < 0) behind.push(y * n + x);
  return behind;
}

/**
 * When no existing door guards the way to the stairs: a new door in a corridor on that way, at a point
 * the stairs can't be reached around. Returns the new door, or null if there's no such point.
 */
function routeDoor(floor, start, stairs, taken) {
  const { grid } = floor;
  const dist = distancesFrom(grid, start, structural), path = [];
  for (let cell = { x: stairs.x, y: stairs.y }; dist[cellKey(cell)] > 0;) {
    const d = dist[cellKey(cell)];
    cell = STEP.map(([dx, dy]) => ({ x: cell.x + dx, y: cell.y + dy })).find(c => inMap(c.x, c.y) && dist[cellKey(c)] === d - 1);
    if (!cell) break;
    path.push(cell);
  }
  const fits = c => grid[c.y][c.x] === MAP.FLOOR && !roomAt(floor, c.x, c.y) && !taken.has(cellKey(c)) && doorAxis(grid, c.x, c.y)
    && !doorsTouching(floor, c.x, c.y) && Math.abs(c.x - start.x) + Math.abs(c.y - start.y) > 4;
  for (const c of shuffled(path.filter(fits))) {
    if (!cutOffBy(floor, start, c).includes(cellKey(stairs))) continue;
    const door = { x: c.x, y: c.y, kind: 'wood', room: null, axis: doorAxis(grid, c.x, c.y), open: 0 };
    grid[c.y][c.x] = MAP.DOOR;
    floor.doors.set(cellKey(c), door);
    return door;
  }
  return null;
}

/** Smallest area worth putting behind a lock (a lock in front of a short dead end isn't a puzzle). */
const MIN_LOCKED_AREA = 6;

/**
 * Turn some doors into locked doors (each with its own coloured key) and iron gates (each with a lever).
 * Only doors that can't be walked around are used, so every lock really closes off part of the floor,
 * and from depth 2 the stairs are always behind at least one. Then every key and lever is placed in the
 * part of the floor the party can already reach before that lock is opened. Working outward this way
 * means every floor can be solved.
 */
function assignLocks(floor, start, taken, place, vault) {
  const { grid, depth } = floor;
  const colors = Object.keys(KEY_COLORS).filter(c => c !== 'gold');
  let gateId = 0;
  const startRoom = floor.rooms[0];
  const stairs = floor.entities.find(e => e.kind === 'enemies' && e.boss);
  const stairsKey = stairs ? cellKey(stairs) : -1;
  const choke = [];
  for (const door of floor.doors.values()) {
    if (door.vault || door.room === startRoom) continue;
    const behind = cutOffBy(floor, start, door);
    if (behind.length >= MIN_LOCKED_AREA) choke.push({ door, guardsStairs: behind.includes(stairsKey) });
  }
  const lock = door => {
    if (colors.length && (gateId >= 4 || Math.random() < 0.55)) { door.kind = 'key'; door.color = colors.splice(randInt(0, colors.length - 1), 1)[0]; grid[door.y][door.x] = MAP.LOCKED; }
    else if (gateId < 4) { door.kind = 'gate'; door.gate = ++gateId; grid[door.y][door.x] = MAP.GATE; }
  };
  // one lock on the way to the stairs, so the floor has to be solved to go deeper
  const onRoute = choke.filter(c => c.guardsStairs);
  if (depth >= 2 && onRoute.length) lock(takeRandom(onRoute).door);
  else if (depth >= 2 && stairs) { const door = routeDoor(floor, start, stairs, taken); if (door) lock(door); }
  const share = depth === 1 ? 0.35 : 0.55;
  for (const c of choke) if (c.door.kind === 'wood' && Math.random() < share) lock(c.door);

  const opened = new Set();
  const passable = (t, x, y) => {
    if (t === MAP.FLOOR || t === MAP.SECRET || t === MAP.DOOR) return !floor.blocked?.has(cellKey({ x, y }));
    return (t === MAP.LOCKED || t === MAP.GATE) && opened.has(cellKey({ x, y }));
  };
  floor.blocked = new Set();
  const locks = [...floor.doors.values()].filter(d => d.kind !== 'wood');
  while (opened.size < locks.length) {
    const dist = distancesFrom(grid, start, passable);
    const reach = [];
    for (let y = 0; y < DUNGEON.size; y++) for (let x = 0; x < DUNGEON.size; x++) if (dist[y * DUNGEON.size + x] >= 0 && grid[y][x] === MAP.FLOOR) reach.push({ x, y, d: dist[y * DUNGEON.size + x] });
    const frontier = locks.filter(d => !opened.has(cellKey(d)) && STEP.some(([dx, dy]) => inMap(d.x + dx, d.y + dy) && dist[cellKey({ x: d.x + dx, y: d.y + dy })] >= 0));
    if (!frontier.length) return false;
    const door = pick(frontier);
    // where the key or lever goes: dead ends first (exploring them pays), far from the start
    const ok = c => !taken.has(cellKey(c)) && !(c.x === start.x && c.y === start.y);
    const ends = new Set(deadEndsOf(floor).map(cellKey));
    const candidates = reach.filter(ok).sort((a, b) => (ends.has(cellKey(b)) - ends.has(cellKey(a))) || b.d - a.d);
    const lever = door.kind === 'gate';
    // a lever blocks its cell, so it may only stand where it can't cut a route: a dead end
    const spots = lever ? candidates.filter(c => ends.has(cellKey(c))) : candidates;
    if (!spots.length) return false;
    const spot = spots[randInt(0, Math.min(spots.length - 1, 5))];
    if (lever) { place({ kind: 'lever', gate: door.gate, pulled: false, ...spot }); floor.blocked.add(cellKey(spot)); }
    else place({ kind: 'key', color: door.color, ...spot });
    opened.add(cellKey(door));
    floor.lockOrder.push({ door: { x: door.x, y: door.y }, item: { x: spot.x, y: spot.y }, kind: lever ? 'gate' : 'key', color: door.color, gate: door.gate });
  }
  delete floor.blocked;
  return true;
}

/** Fallback for a floor that keeps failing its check: every lock becomes a plain door. */
function unlockEverything(floor) {
  for (const door of floor.doors.values()) { door.kind = 'wood'; delete door.color; delete door.gate; floor.grid[door.y][door.x] = MAP.DOOR; }
  floor.entities = floor.entities.filter(e => e.kind !== 'key' && e.kind !== 'lever');
  floor.lockOrder = [];
}

/**
 * The accessibility test run on every floor: starting from the entrance with nothing in hand, explore,
 * pick up every key that can be reached, pull every lever that can be reached, open what they open,
 * and repeat until nothing changes. The floor passes only if the stairs, every key, lever, chest,
 * shrine, merchant, fountain and monster can be reached, and every door can be opened.
 */
function verifyFloor(floor) {
  const { grid } = floor, n = DUNGEON.size;
  const keys = new Set(), gates = new Set(), problems = [];
  const fixtures = new Set(floor.entities.filter(e => BLOCKING.includes(e.kind)).map(cellKey));
  const doorOpen = (x, y) => {
    const d = floor.doors.get(cellKey({ x, y }));
    return !!d && (d.kind === 'wood' || (d.kind === 'key' && keys.has(d.color)) || (d.kind === 'gate' && gates.has(d.gate)));
  };
  const pass = (t, x, y) => ((t === MAP.FLOOR || t === MAP.SECRET) && !fixtures.has(cellKey({ x, y })))
    || ((t === MAP.DOOR || t === MAP.LOCKED || t === MAP.GATE) && doorOpen(x, y));
  let dist, rounds = 0;
  for (let changed = true; changed && rounds < 50; rounds++) {
    changed = false;
    dist = distancesFrom(grid, floor.start, pass);
    for (const e of floor.entities) {
      const here = dist[cellKey(e)] >= 0;
      const beside = STEP.some(([dx, dy]) => inMap(e.x + dx, e.y + dy) && dist[cellKey({ x: e.x + dx, y: e.y + dy })] >= 0);
      if (e.kind === 'key' && here && !keys.has(e.color)) { keys.add(e.color); changed = true; }
      if (e.kind === 'lever' && beside && !gates.has(e.gate)) { gates.add(e.gate); changed = true; }
    }
  }
  for (const e of floor.entities) {
    const ok = e.landing ? dist[cellKey(e.landing)] >= 0
      : BLOCKING.includes(e.kind)
      ? STEP.some(([dx, dy]) => inMap(e.x + dx, e.y + dy) && dist[cellKey({ x: e.x + dx, y: e.y + dy })] >= 0)
      : dist[cellKey(e)] >= 0;
    if (!ok) problems.push(`${e.kind}${e.color ? ' ' + e.color : ''} at ${e.x},${e.y} can't be reached`);
  }
  for (const d of floor.doors.values()) if (!doorOpen(d.x, d.y) || dist[cellKey(d)] < 0) problems.push(`${d.kind} door at ${d.x},${d.y} can't be opened`);
  for (const e of floor.entities) if (e.landing && !stairsEnclosed(grid, e)) problems.push(`${e.kind === 'exit' ? 'stairs up' : 'stairs down'} at ${e.x},${e.y} aren't walled in`);
  for (const d of floor.doors.values()) if (doorsTouching(floor, d.x, d.y)) problems.push(`door at ${d.x},${d.y} is right next to another door`);
  for (const d of floor.doors.values()) {
    const sides = d.axis === 'x' ? [[0, -1], [0, 1]] : d.axis === 'y' ? [[-1, 0], [1, 0]] : null;
    if (!sides || !sides.every(([dx, dy]) => inMap(d.x + dx, d.y + dy) && isWallTile(grid[d.y + dy][d.x + dx]))) problems.push(`door at ${d.x},${d.y} doesn't have a wall on each side`);
  }
  for (const d of floor.doors.values()) {
    if (d.kind !== 'wood' && cutOffBy(floor, floor.start, d).length === 0) problems.push(`${d.kind} door at ${d.x},${d.y} can be walked around`);
  }
  let floorCells = 0, reached = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (grid[y][x] === MAP.FLOOR) { floorCells++; if (dist[y * n + x] >= 0 || fixtures.has(y * n + x)) reached++; }
  if (reached < floorCells) problems.push(`${floorCells - reached} floor cells can't be reached`);
  return { ok: problems.length === 0, problems, keys: keys.size, gates: gates.size, rounds, reached, floorCells };
}

/** What a merchant carries: supplies at a mark-up and a few magic items. */
function merchantStock(depth) {
  const stock = [
    { kind: 'potion', price: 35 }, { kind: 'greater', price: 80 }, { kind: 'recall', price: 60 },
  ];
  for (let i = 0; i < 3; i++) { const item = rollMagicItem(depth); stock.push({ kind: 'gear', item, price: Math.round(item.price * 1.25) }); }
  return stock;
}

/* ---- doors that open: wooden and locked doors split down the middle and slide into the walls;
   iron gates lift up into the ceiling. A sliver stays visible so you can tell a door was there. ---- */

const DOOR_REST = { wood: 0.86, key: 0.86, gate: 0.8 };          // how far each kind ends up open
const DOOR_TIME = { wood: 650, key: 750, gate: 1200 };

/** Start a door opening. It stays solid until it has finished moving. */
function startDoorOpening(door) {
  if (!door || door.opening || dungeon.grid[door.y][door.x] === MAP.FLOOR) return;
  door.opening = { start: performance.now(), ms: paced((DOOR_TIME[door.kind] || 700) / fastForward()) };
  if (CONFIG.headless) finishDoor(door);
}

function finishDoor(door) {
  door.open = DOOR_REST[door.kind] || 0.86;
  door.opening = null;
  dungeon.grid[door.y][door.x] = MAP.FLOOR;
  revealAround();
}

/** Called every frame while exploring. */
function updateDoors(now) {
  for (const door of dungeon.doors.values()) {
    if (!door.opening) continue;
    const p = clamp((now - door.opening.start) / door.opening.ms, 0, 1);
    const eased = door.kind === 'gate' ? p * p * (3 - 2 * p) : 1 - Math.pow(1 - p, 3);
    door.open = (DOOR_REST[door.kind] || 0.86) * eased;
    if (p >= 1) finishDoor(door);
  }
}

/* ---- exploration ---- */

const isSolid = (x, y) => !inMap(x, y) || dungeon.grid[y][x] !== MAP.FLOOR;
const groupAt = (x, y) => dungeon.entities.find(e => e.kind === 'enemies' && e.x === x && e.y === y) || null;
const removeEntity = entity => { const i = dungeon.entities.indexOf(entity); if (i >= 0) dungeon.entities.splice(i, 1); };
const BLOCKING = ['shrine', 'merchant', 'lever'];          // walk into these to use them; they stay put

/* ---- kept floors ----
   With the "Dungeon floors: Kept" setting, every floor of a game is made when the game starts (and again
   on Ascending) and stays as the party left it: beaten monsters stay beaten, opened chests and doors stay
   open and the map stays drawn. The floors are saved with the party. With it off, each visit is a new floor. */

const keepFloors = () => Settings.data.keepFloors !== false;

/** Make every floor of the dungeon for a new game or a new Ascension (only when floors are kept). */
function generateAllFloors(p = party) {
  p.floors = {};
  if (!keepFloors()) return;
  for (let depth = 1; depth <= FINAL_DEPTH; depth++) p.floors[depth] = generateFloor(depth);
}

/** The floor at this depth: the kept one if there is one, otherwise a new one (kept for next time). */
function floorFor(depth) {
  if (!keepFloors()) { party.floors = {}; return generateFloor(depth); }
  if (!party.floors) party.floors = {};
  return party.floors[depth] || (party.floors[depth] = generateFloor(depth));
}

/** Leaving a floor: finish anything halfway done, so it is tidy when the party comes back. */
function tidyFloor() {
  if (!dungeon) return;
  for (const door of dungeon.doors.values()) if (door.opening) finishDoor(door);
  dungeon.overlay = null;
}

/** A thing on the floor without the picture the explore view keeps on it (a canvas, which does not save). */
const withoutSprite = ({ sprite, ...rest }) => rest;

/** A floor as plain data for the save. */
function packFloor(f) {
  return {
    depth: f.depth, theme: f.theme, grid: f.grid.map(row => row.map(v => String.fromCharCode(48 + v)).join('')), rooms: f.rooms, start: f.start,
    entities: f.entities.map(withoutSprite), explored: Array.from(f.explored).join(''), keys: [...f.keys], spotted: [...f.spotted],
    doors: [...f.doors.values()].map(({ x, y, kind, color, gate, vault, axis, open }) => ({ x, y, kind, color, gate, vault, axis, open })),
    pillars: f.pillars.map(withoutSprite), lockOrder: f.lockOrder, blocked: [...(f.blocked || [])], visited: !!f.visited,
  };
}

/** A saved floor back into a live one, or null if it doesn't fit this version of the game (it is then made anew). */
function unpackFloor(depth, s) {
  const n = DUNGEON.size;
  if (!s || typeof s !== 'object' || s.depth !== depth || s.theme !== themeFor(depth).id) return null;
  if (!Array.isArray(s.grid) || s.grid.length !== n || !Array.isArray(s.doors) || !Array.isArray(s.entities)
    || typeof s.explored !== 'string' || s.explored.length !== n * n || !s.start || !inMap(s.start.x, s.start.y)) return null;
  const grid = s.grid.map(row => Array.from(String(row), c => c.charCodeAt(0) - 48));     // one character a square: '0'–'9', then ':' and ';'
  if (grid.some(row => row.length !== n || row.some(v => !(v >= 0 && v <= MAP.STAIRS_UP)))) return null;
  return {
    depth, theme: s.theme, grid, rooms: Array.isArray(s.rooms) ? s.rooms : [], start: { x: s.start.x, y: s.start.y },
    entities: s.entities.filter(e => e && typeof e === 'object' && typeof e.kind === 'string' && inMap(e.x, e.y)).map(withoutSprite),   // older saves kept it
    explored: Uint8Array.from(s.explored, c => (c === '1' ? 1 : 0)), keys: new Set(s.keys || []), spotted: new Set(s.spotted || []),
    overlay: null, doors: new Map(s.doors.filter(d => d && inMap(d.x, d.y)).map(d => [cellKey(d), { ...d, opening: null }])),
    pillars: Array.isArray(s.pillars) ? s.pillars.filter(p => p && typeof p === 'object').map(withoutSprite) : [], lockOrder: Array.isArray(s.lockOrder) ? s.lockOrder : [],
    blocked: new Set(s.blocked || []), attempts: 0, visited: !!s.visited,
  };
}

const packFloors = floors => Object.fromEntries(Object.entries(floors || {}).map(([depth, f]) => [depth, packFloor(f)]));

function unpackFloors(saved) {
  const floors = {};
  if (!saved || typeof saved !== 'object') return floors;
  for (let depth = 1; depth <= FINAL_DEPTH; depth++) {
    try { const f = unpackFloor(depth, saved[depth]); if (f) floors[depth] = f; } catch (e) { /* made anew when needed */ }
  }
  return floors;
}

/** Can the party stand on (x, y) when arriving? Open floor with nothing in the way. */
const freeCell = (x, y) => inMap(x, y) && !isSolid(x, y)
  && !dungeon.entities.some(e => e.x === x && e.y === y && (e.kind === 'enemies' || BLOCKING.includes(e.kind)));

/**
 * Arrive on a floor: at its start, or at `at` ({ x, y, dir }), the spot where a Scroll of Recall was read
 * (or, with `climbed`, the stairs down the party just came back up; with `resumed`, where it was when the game closed).
 * Every floor has stairs up where the party arrives: on depth 1 they lead home, deeper to the floor above.
 * (Floors saved before the stairs were blocks have a ladder at the start instead.)
 */
function enterFloor(depth, at = null, climbed = false, { floor = null, resumed = false } = {}) {
  if (floor && keepFloors()) (party.floors || (party.floors = {}))[depth] = floor;
  dungeon = floor || floorFor(depth);                                         // floor: a saved "New each visit" floor, when continuing
  dungeon.overlay = null;
  for (const e of dungeon.entities) { e.rx = e.x; e.ry = e.y; }
  const exit = stairsOf(dungeon, 'exit');
  const back = !!dungeon.visited || (!!exit && !exit.landing);                // a kept floor the party has been on before
  dungeon.visited = true;
  if (!exit) { const { x, y } = dungeon.start; dungeon.entities.unshift({ kind: 'exit', x, y, rx: x, ry: y }); }   // an old floor: the ladder home / up
  const recalled = !!at && freeCell(at.x, at.y);
  const { x, y } = recalled ? at : dungeon.start;
  const open = Math.max(0, STEP.findIndex(([dx, dy]) => !isSolid(x + dx, y + dy)));   // face an open side
  const away = exit && exit.landing && exit.landing.x === x && exit.landing.y === y ? exit.dir : open;   // arriving: step off the stairs, facing away
  const dir = recalled && Number.isInteger(at.dir) && at.dir >= 0 && at.dir < 4 ? at.dir : away;
  explorer = { x, y, dir, angle: dir * Math.PI / 2, anim: null, queued: null, transition: null, message: null, bump: 0 };
  syncHuntsOn(dungeon);                                                       // a bounty's special monster waits here
  if (depth > party.deepest) { party.deepest = depth; dropStaleOffers(); }   // a new depth: bounties for the floors above come down
  revealAround();
  screen = 'explore';
  Tutorial.trigger('explore');
  const theme = themeById(dungeon.theme);
  const first = depth === 1 || themeFor(depth - 1).id !== theme.id;
  const hunt = huntHere(depth), huntNote = hunt ? ` ${hunt.name} lurks somewhere on this floor.` : '';
  if (recalled && resumed) showMessage(`Depth ${depth}. The party picks up where it left off.${huntNote}`, hunt ? 5200 : 3800);
  else if (recalled && climbed) showMessage(`The party climbs back up to depth ${depth}, at the top of the stairs down.${huntNote}`, hunt ? 5200 : 3800);
  else if (recalled) showMessage(`Depth ${depth}. The party steps out where the scroll was read.${huntNote}`, hunt ? 5200 : 3800);
  else if (back) showMessage(`Depth ${depth}, just as the party left it. ${upNote(depth)}${huntNote}`, hunt ? 5200 : 3800);
  else showMessage((depth === 1 ? 'The party enters the dungeon. Find the stairs down.'
    : isFinalDepth(depth) ? `Depth ${depth}, the bottom of the dungeon. The Ember King waits in his throne room.`
    : first ? `Depth ${depth}: ${theme.name}.` : `Depth ${depth}.`) + huntNote,
    isFinalDepth(depth) || hunt ? 5200 : 3800);
  Save.request();
}

function showMessage(text, ms = 3200) {
  explorer.message = { text, until: performance.now() + ms };
}

/**
 * Handle one movement command: 'forward' | 'back' | 'left' | 'right' | 'strafeLeft' | 'strafeRight'.
 * Returns the battle promise if the step started a fight (used by tests), otherwise null.
 */
function exploreCommand(command) {
  if (screen !== 'explore' || !explorer || explorer.transition || sheet.open || dungeon.overlay) return null;
  if (explorer.anim) { explorer.queued = command; return null; }

  if (command === 'left' || command === 'right') {
    const turn = command === 'right' ? 1 : -1;
    const fromAngle = explorer.angle;
    explorer.dir = (explorer.dir + turn + 4) % 4;
    explorer.angle += turn * Math.PI / 2;
    Sound.play('turnStep');
    Save.requestSoon();
    return animateExplorer(explorer.x, explorer.y, fromAngle, 150, null);
  }

  if (!(command in MOVE_OFFSET)) return null;
  const [dx, dy] = STEP[(explorer.dir + MOVE_OFFSET[command]) % 4];
  const nx = explorer.x + dx, ny = explorer.y + dy;
  if (isSolid(nx, ny)) {
    const tile = inMap(nx, ny) ? dungeon.grid[ny][nx] : MAP.WALL;
    if (tile === MAP.SECRET) openSecret(nx, ny);
    else if (dungeon.doors.get(cellKey({ x: nx, y: ny }))?.opening) explorer.bump = 0.2;
    else if (tile === MAP.DOOR) openDoor(nx, ny);
    else if (tile === MAP.LOCKED) tryUnlock(nx, ny);
    else if (tile === MAP.GATE) { explorer.bump = 1; Sound.play('bump'); showMessage('An iron portcullis blocks the way. A lever somewhere on this floor raises it.'); Tutorial.trigger('locked'); }
    else if (tile === MAP.PILLAR && wallGapAt(dungeon, nx, ny)) { explorer.bump = 1; Sound.play('bump'); showMessage(WALL_GAP_BUMP[wallGapAt(dungeon, nx, ny).kind]); }
    else if (tile === MAP.STAIRS_DOWN) takeStairsDown();
    else if (tile === MAP.STAIRS_UP) stepOntoStairsUp(nx, ny);
    else { explorer.bump = 1; Sound.play('bump'); }
    return null;
  }

  const group = groupAt(nx, ny);
  if (group) return beginEncounter(group, false);
  const fixture = dungeon.entities.find(e => BLOCKING.includes(e.kind) && e.x === nx && e.y === ny);
  if (fixture && fixture.kind === 'lever') { pullLever(fixture); return null; }
  if (fixture) { explorer.bump = 0.6; Sound.play(fixture.kind === 'merchant' ? 'coins' : 'spot'); openOverlay(fixture); return null; }

  const from = { x: explorer.x, y: explorer.y };
  explorer.x = nx; explorer.y = ny;
  const floorKind = WALL_STYLES[wallStyleFor(dungeon.depth)].floor;
  const surface = dungeon.theme === 'flooded' && Math.random() < 0.5 ? 'splash' : FLOOR_SOUND[floorKind] || 'stone';
  Sound.play('step', { surface }); Sound.play('step', { surface, delay: 0.11, soft: true });
  return animateExplorer(from.x, from.y, explorer.angle, 190, finishStep);
}

/** Down the stairs: the boss on their landing has to be beaten first, so stepping in is enough. */
function takeStairsDown() {
  explorer.bump = 0.4;
  Sound.play('stairs');
  enterFloor(dungeon.depth + 1);
}

/** What the stairs up lead to, for messages. */
const upNote = depth => (depth === 1 ? 'The stairs up lead home.' : `The stairs up lead to depth ${depth - 1}.`);

/**
 * Stepping into the stairs up asks first (they're right behind the party when it arrives, so a step
 * back shouldn't send it home): step in again within a few seconds to climb.
 */
function stepOntoStairsUp(x, y) {
  const now = performance.now(), ask = explorer.stairsAsk;
  if (ask && ask.x === x && ask.y === y && now < ask.until) { explorer.stairsAsk = null; climbStairs(); return; }
  explorer.stairsAsk = { x, y, until: now + 4000 };
  explorer.bump = 0.5; Sound.play('bump');
  showMessage(dungeon.depth === 1 ? 'The stairs up to Emberfall. Step in again to climb home (or press T).'
    : `The stairs up to depth ${dungeon.depth - 1}. Step in again to climb (or press T).`, 4000);
}

/** Up the stairs: home from depth 1, otherwise to the floor above. */
function climbStairs() {
  if (dungeon.depth > 1) climbUp();
  else returnToTown('The party climbs the stairs back into the evening air of Emberfall.');
}

function openSecret(x, y) {
  dungeon.grid[y][x] = MAP.FLOOR;
  dungeon.spotted.delete(cellKey({ x, y }));
  explorer.bump = 0.5;
  revealAround();
  showMessage('A loose stone gives way: a hidden passage!');
  Sound.play('secret');
  Save.request();
}

/** Wooden doors simply swing open when the party walks into them. */
function openDoor(x, y) {
  const door = dungeon.doors.get(cellKey({ x, y }));
  explorer.bump = 0.3;
  if (!door) { dungeon.grid[y][x] = MAP.FLOOR; revealAround(); return; }
  if (door.opening) return;
  startDoorOpening(door);
  Sound.play('slide');
}

function tryUnlock(x, y) {
  explorer.bump = 1;
  const door = dungeon.doors.get(cellKey({ x, y })), color = door && door.color || 'gold', key = KEY_COLORS[color];
  if (dungeon.keys.has(color)) {
    dungeon.keys.delete(color);
    if (door) startDoorOpening(door); else { dungeon.grid[y][x] = MAP.FLOOR; revealAround(); }
    showMessage(color === 'gold' ? 'The gold key turns. The vault door swings open!' : `The ${key.name} key turns and the door opens.`);
    Sound.play('unlock'); Sound.play('slide', { delay: 0.45 });
  } else {
    showMessage(color === 'gold' ? 'The vault door. Its gold key is hidden somewhere on this floor.' : `A door with a ${key.name.toLowerCase()} lock. Its key is somewhere on this floor.`);
    Sound.play('bump'); Tutorial.trigger('locked');
  }
}

/** Pull a lever: every gate wired to it rises. */
function pullLever(lever) {
  explorer.bump = 0.6;
  if (lever.pulled) { showMessage('The lever is already pulled.'); Sound.play('bump'); return; }
  lever.pulled = true; lever.sprite = null;
  let seen = false;
  for (const door of dungeon.doors.values()) {
    if (door.kind !== 'gate' || door.gate !== lever.gate || dungeon.grid[door.y][door.x] !== MAP.GATE) continue;
    startDoorOpening(door);
    seen = seen || !!dungeon.explored[cellKey(door)];
  }
  revealAround();
  Sound.play('lever'); Sound.play('gate', { delay: 0.35 });
  showMessage(seen ? 'Clunk! The iron gate grinds open.' : 'Clunk! Somewhere on this floor, an iron gate grinds open.');
  Save.request();
}

/** Smoothly move/turn the camera; game logic has already been updated. */
function animateExplorer(fromX, fromY, fromAngle, ms, onDone) {
  if (CONFIG.headless) return onDone ? onDone() : null;
  explorer.anim = { start: performance.now(), ms: paced(ms / fastForward()), fromX, fromY, fromAngle, onDone };
  return null;
}

/** The party's sharpest eyes: the best spotter among living active heroes. */
function bestSpotter() {
  let best = null;
  for (const hero of activeHeroes()) {
    const chance = hero.hp > 0 ? PERCEPTION[hero.cls] || 0 : 0;
    if (chance && (!best || chance > best.chance)) best = { hero, chance };
  }
  return best;
}

/** Rogues and friends may notice traps and secret doors close by. */
function searchAround() {
  const spotter = bestSpotter();
  if (!spotter) return null;
  const notes = [];
  for (const e of dungeon.entities) {
    if (e.kind !== 'trap' || !e.hidden) continue;
    if (Math.abs(e.x - explorer.x) + Math.abs(e.y - explorer.y) > 2 || !clearLine(explorer, e) || Math.random() > spotter.chance) continue;
    e.hidden = false;
    notes.push(`${spotter.hero.name} spots a ${TRAPS[e.trap].name.toLowerCase()}!`);
    Sound.play('spot'); Tutorial.trigger('trap');
  }
  for (const [dx, dy] of STEP) {
    const x = explorer.x + dx, y = explorer.y + dy, key = cellKey({ x, y });
    if (!inMap(x, y) || dungeon.grid[y][x] !== MAP.SECRET || dungeon.spotted.has(key) || Math.random() > spotter.chance) continue;
    dungeon.spotted.add(key);
    notes.push(`${spotter.hero.name} feels a draft from a cracked wall. Push it!`);
    Sound.play('spot'); Tutorial.trigger('secret');
  }
  return notes.length ? notes.join(' ') : null;
}

/** Hurt every living active hero outside battle; traps never kill, they leave heroes at 1 HP. */
function hurtParty(amount, heroes = activeHeroes().filter(h => h.hp > 0)) {
  for (const hero of heroes) hero.hp = Math.max(1, hero.hp - amount);
}

/** A hidden trap goes off under the party. Returns a battle promise for alarms (tests), else null. */
function springTrap(trap) {
  removeEntity(trap);
  const depth = dungeon.depth, living = activeHeroes().filter(h => h.hp > 0);
  explorer.bump = 1;
  Sound.play({ spikes: 'spikes', darts: 'dart', gas: 'gas', alarm: 'bell', trapdoor: 'crash' }[trap.trap]);
  Tutorial.trigger('trap');
  switch (trap.trap) {
    case 'spikes': {
      const dmg = 3 + depth;
      hurtParty(dmg);
      showMessage(`Spikes shoot from the floor! Every hero takes ${dmg} damage.`, 3800);
      return null;
    }
    case 'darts': {
      const victim = pick(living), dmg = 5 + Math.round(depth * 1.5);
      hurtParty(dmg, [victim]);
      showMessage(`A poisoned dart hits ${victim.name} for ${dmg} damage!`, 3800);
      return null;
    }
    case 'gas':
      for (const hero of living) hero.hp = Math.max(1, hero.hp - Math.ceil(hero.maxHp * 0.2));
      showMessage('Choking gas fills the corridor! Everyone loses a fifth of their health.', 3800);
      return null;
    case 'alarm': {
      const spots = STEP.map(([dx, dy]) => ({ x: explorer.x + dx, y: explorer.y + dy }))
        .filter(c => !isSolid(c.x, c.y) && !dungeon.entities.some(e => e.x === c.x && e.y === c.y));
      showMessage('A bell clangs! Something comes running...', 3000);
      if (!spots.length) return null;
      const group = { kind: 'enemies', enemies: rollEnemyGroup(depth), ...pick(spots) };
      group.rx = group.x; group.ry = group.y;
      dungeon.entities.push(group);
      return beginEncounter(group, true);
    }
    case 'trapdoor': {
      hurtParty(2 + depth);
      party.stats.trapdoors = (party.stats.trapdoors || 0) + 1;
      enterFloor(depth + 1);
      showMessage(`The floor gives way! The party tumbles down to depth ${depth + 1}.`, 4200);
      return null;
    }
  }
  return null;
}

/** After arriving on a cell: reveal the map, spring or disarm traps, use whatever is here, then let enemies move. */
function finishStep() {
  revealAround();
  Save.requestSoon();                                                          // so closing the game keeps the party's spot
  const notes = [];
  const trap = dungeon.entities.find(e => e.kind === 'trap' && e.x === explorer.x && e.y === explorer.y);
  if (trap) {
    if (trap.hidden) return springTrap(trap);
    removeEntity(trap);
    const spotter = bestSpotter();
    notes.push(`${spotter ? spotter.hero.name : 'The party'} disarms the ${TRAPS[trap.trap].name.toLowerCase()}.`);
    Sound.play('spikeTrap');
  }
  for (const e of dungeon.entities.filter(e => e.x === explorer.x && e.y === explorer.y)) {
    if (e.kind === 'chest') {
      party.gold += e.gold;
      party.stats.chests++;
      removeEntity(e);
      const potion = Math.random() < 0.3 && party.items.potion < MAX_CARRY;
      if (potion) party.items.potion++;
      const roomy = party.stash.length < STASH_LIMIT;
      const gear = !roomy ? null : e.magic ? rollMagicItem(dungeon.depth, e.magic === 'rare' ? 'rare' : null)
        : Math.random() < 0.35 ? rollChestGear(dungeon.depth) : null;
      if (gear) party.stash.push(gear);
      const extras = [potion && 'a Healing Potion', gear && `a ${itemTitle(gear)} (press C to equip)`].filter(Boolean);
      Sound.play('chest');
      notes.push(`${e.vault ? 'The vault chest' : 'The chest'} holds ${e.gold} gold${extras.length ? ' and ' + extras.join(' and ') : ''}!`);
      Save.request();
    } else if (e.kind === 'key') {
      dungeon.keys.add(e.color);
      removeEntity(e);
      notes.push(e.color === 'gold' ? 'You found the gold vault key!' : `You found the ${KEY_COLORS[e.color].name} key! It opens a door with a ${KEY_COLORS[e.color].name.toLowerCase()} lock.`);
      Sound.play('key');
    } else if (e.kind === 'fountain') {
      for (const hero of activeHeroes()) hero.hp = hero.maxHp;
      removeEntity(e);
      notes.push('A healing fountain! The whole party is restored.');
      Sound.play('fountain');
    } else if (e.kind === 'stairs') {
      Sound.play('stairs');
      enterFloor(dungeon.depth + 1);
      return null;
    } else if (e.kind === 'exit') {
      notes.push(dungeon.depth === 1 ? 'The ladder home. Press T to climb back to Emberfall.' : `A ladder up to depth ${dungeon.depth - 1}. Press T to climb.`);   // floors saved before the stairs up
    }
  }
  const seen = searchAround();
  if (seen) notes.push(seen);
  if (notes.length) showMessage(notes.join(' '), notes.join(' ').length > 70 ? 4800 : 3400);
  return moveEnemyGroups();
}

/** Awake groups (close by walking distance) usually step toward the party. */
function moveEnemyGroups() {
  const dist = distancesFrom(dungeon.grid, explorer);
  const groups = dungeon.entities.filter(e => e.kind === 'enemies' && !e.boss && !e.elite);   // bosses and bounty monsters keep to their lairs
  for (const group of groups) {
    const d = dist[cellKey(group)];
    if (d < 0 || d > DUNGEON.wakeDistance || Math.random() < 0.35) continue;
    const options = STEP
      .map(([dx, dy]) => ({ x: group.x + dx, y: group.y + dy }))
      .filter(c => !isSolid(c.x, c.y) && dist[cellKey(c)] === d - 1);
    const reachesParty = options.find(c => c.x === explorer.x && c.y === explorer.y);
    if (reachesParty) return beginEncounter(group, true);
    const next = options.find(c => !dungeon.entities.some(e => e !== group && e.kind !== 'trap' && e.x === c.x && e.y === c.y));
    if (next) { group.x = next.x; group.y = next.y; }
  }
  return null;
}

/* ---- shrines and merchants ---- */

function openOverlay(entity) {
  if (entity.kind === 'shrine' && !entity.offer) entity.offer = shuffled(Object.keys(SHRINE_BLESSINGS)).slice(0, 3);
  dungeon.overlay = entity;
}
const closeOverlay = () => { if (dungeon) dungeon.overlay = null; };

function shuffled(list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = randInt(0, i); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

/** Accept a blessing: it replaces any earlier shrine blessing until the party goes home. */
function acceptBlessing(shrine, id) {
  if (!shrine.offer || !shrine.offer.includes(id)) return false;
  party.buffs.shrine = id;
  refreshAllHeroes();
  if (SHRINE_BLESSINGS[id].heal) for (const hero of activeHeroes()) hero.hp = hero.maxHp;
  removeEntity(shrine);
  closeOverlay();
  showMessage(`${SHRINE_BLESSINGS[id].name}! It lasts until you return to town.`, 3800);
  Sound.play('blessing');
  Save.request();
  return true;
}

/** Buy line `index` of a merchant's stock. Returns a short note or null if not possible. */
function buyFromMerchant(merchant, index) {
  const line = merchant.stock[index];
  if (!line || line.sold || party.gold < line.price) return null;
  if (line.kind === 'gear') {
    if (party.stash.length >= STASH_LIMIT) return null;
    party.stash.push(line.item);
    line.sold = true;
  } else {
    if (party.items[line.kind] >= MAX_CARRY) return null;
    party.items[line.kind]++;
  }
  party.gold -= line.price;
  Save.request();
  Sound.play('coins');
  return line.kind === 'gear' ? `${itemTitle(line.item)} goes to the party inventory.` : `Bought a ${CONSUMABLES[line.kind].name}.`;
}

function beginEncounter(group, ambush) {
  explorer.anim = null;
  explorer.queued = null;
  explorer.transition = { start: performance.now(), ms: paced(800 / fastForward()), group, ambush: !!ambush && !group.boss, text: group.boss ? 'BOSS!' : ambush ? 'AMBUSH!' : 'ENCOUNTER!' };
  Sound.play('encounter');
  return CONFIG.headless ? launchEncounter() : null;
}

/** Build the battle from the group met. Every fight is on an open room layout, wherever in the dungeon it happens. */
function launchEncounter() {
  const { group, ambush } = explorer.transition;
  explorer.transition = null;
  return startBattle({
    label: `Depth ${dungeon.depth} · ${groupName(group)}`,
    enemies: group.enemies,
    boss: group.boss ? { type: group.bossType || 'ogre', cell: BOSS_CELL, hp: bossHp(dungeon.depth, group.bossType || 'ogre') } : null,
    elite: group.elite ? { type: group.elite.type, name: group.elite.name } : null,
    terrain: 'room',                             // open, even when met in a corridor (corridor fights were too cramped)
    map: null,                                   // battles use the open arena layouts (traced maze maps were too cramped)
    theme: dungeon.theme,
    party,
    depth: dungeon.depth,
    context: 'dungeon',
    group,
    ambush: !!ambush,                            // ambushed: the party starts in the middle, surrounded
  });
}

/* ---- battle maps traced from the maze ----
   The hex board looks down the corridor from the party toward the enemies: each
   dungeon cell becomes a patch of about 2 × 2.5 hexes, so a one-cell corridor is a
   three-hex-wide lane and rooms become open halls. */

const BATTLE_SCALE = { forward: 2, side: 2.5 };

function mazeBattleMap(group, enemyCount) {
  let fx = Math.sign(group.x - explorer.x), fy = Math.sign(group.y - explorer.y);
  if (fx && fy) fy = 0;
  if (!fx && !fy) [fx, fy] = STEP[explorer.dir];
  // Look toward the enemies first; if that's too cramped (a short dead end), try the other ways.
  const ahead = STEP.findIndex(([x, y]) => x === fx && y === fy);
  for (const turn of [0, 1, 3, 2]) {
    const map = traceBattleMap(STEP[(ahead + turn) % 4], enemyCount);
    if (map) return map;
  }
  return null;
}

function traceBattleMap([fx, fy], enemyCount) {
  const theme = themeById(dungeon.theme);
  const from = { x: explorer.x, y: explorer.y };
  const sx = -fy, sy = fx;                                   // "down" on the board is the party's right-hand side

  const dungeonCellOf = cell => {
    const u = Math.floor((cell.c - 1) / BATTLE_SCALE.forward + 0.5);
    const v = Math.floor((cell.r + (cell.c & 1) * 0.5 - (Hex.rows - 1) / 2 - 0.25) / BATTLE_SCALE.side + 0.5);
    return { x: from.x + fx * u + sx * v, y: from.y + fy * u + sy * v };
  };
  const tiles = Array.from({ length: Hex.rows }, (_, r) => Array.from({ length: Hex.cols }, (_, c) => {
    const d = dungeonCellOf({ c, r });
    return isSolid(d.x, d.y) ? TILE.WALL : TILE.FLOOR;
  }));

  // Crumble the walls a little: hexes on the edge of the stone often give way to rubble-strewn
  // floor, so battles have room to manoeuvre while still following the shape of the maze.
  const sampled = tiles.map(row => [...row]);
  for (const cell of Hex.all) {
    if (sampled[cell.r][cell.c] !== TILE.WALL) continue;
    const open = Hex.neighbors(cell).filter(n => sampled[n.r][n.c] === TILE.FLOOR).length;
    if (open && Math.random() < 0.3 + open * 0.08) tiles[cell.r][cell.c] = TILE.FLOOR;
  }

  // Keep only floor the party can actually reach; walled-off bits become rock.
  const mid = Math.floor((Hex.rows - 1) / 2);
  const start = [{ c: 1, r: mid }, { c: 0, r: mid }, { c: 1, r: mid - 1 }, { c: 0, r: mid - 1 }].find(c => tiles[c.r][c.c] === TILE.FLOOR);
  if (!start) return null;
  const reach = hexDistances(tiles, start);
  for (const cell of Hex.all) if (tiles[cell.r][cell.c] === TILE.FLOOR && reach.get(Hex.key(cell)) === undefined) tiles[cell.r][cell.c] = TILE.WALL;

  const floor = Hex.all.filter(cell => tiles[cell.r][cell.c] === TILE.FLOOR);
  const heroCells = HERO_SLOTS.filter(s => tiles[s.r][s.c] === TILE.FLOOR);
  for (const cell of floor.slice().sort((a, b) => a.c - b.c || reach.get(Hex.key(a)) - reach.get(Hex.key(b)))) {
    if (heroCells.length >= 4) break;
    if (!heroCells.some(h => Hex.same(h, cell))) heroCells.push(cell);
  }
  const spawnCells = floor.filter(cell => !heroCells.some(h => Hex.same(h, cell)) && reach.get(Hex.key(cell)) >= 4)
    .sort((a, b) => b.c - a.c || reach.get(Hex.key(b)) - reach.get(Hex.key(a)));
  if (heroCells.length < 4 || spawnCells.length < enemyCount + 3) return null;
  const spawn = spawnCells.slice(0, Math.max(enemyCount + 4, Math.ceil(spawnCells.length * 0.45)));

  // The boss takes the most open spot near the far end.
  const openness = cell => Hex.neighbors(cell).filter(n => tiles[n.r][n.c] === TILE.FLOOR).length;
  const bossCell = spawn.slice().sort((a, b) => openness(b) - openness(a) || b.c - a.c)[0];

  addBattleHazards(tiles, theme, [...heroCells, ...spawn], start);
  return { tiles, heroCells: heroCells.slice(0, 4), spawnCells: spawn, bossCell };
}

/** Steps from `start` to every floor hex (walls block). */
function hexDistances(tiles, start) {
  const seen = new Map([[Hex.key(start), 0]]), queue = [start];
  for (let i = 0; i < queue.length; i++) {
    for (const n of Hex.neighbors(queue[i])) {
      if (tiles[n.r][n.c] === TILE.WALL || seen.has(Hex.key(n))) continue;
      seen.set(Hex.key(n), seen.get(Hex.key(queue[i])) + 1);
      queue.push(n);
    }
  }
  return seen;
}

/** Theme hazards: rubble or pits (kept from cutting the map in two), pools of water, lava. */
function addBattleHazards(tiles, theme, reserved, start, maxC = Hex.cols - 3, minC = 2) {
  const free = Hex.all.filter(cell => tiles[cell.r][cell.c] === TILE.FLOOR && cell.c >= minC && cell.c <= maxC && !reserved.some(r => Hex.same(r, cell)));
  const kind = { rubble: TILE.WALL, pits: TILE.PIT, water: TILE.WATER, lava: TILE.LAVA }[theme.hazard];
  const patches = theme.hazard ? randInt(2, 4) : randInt(0, 2);
  for (let i = 0; i < patches && free.length; i++) {
    const seed = takeRandom(free);
    const tile = kind ?? (Math.random() < 0.6 ? TILE.WALL : TILE.PIT);
    const blob = [seed, ...Hex.neighbors(seed).filter(n => free.some(f => Hex.same(f, n)) && Math.random() < (tile === TILE.WATER || tile === TILE.LAVA ? 0.5 : 0.25))];
    for (const cell of blob) {
      const before = tiles[cell.r][cell.c];
      tiles[cell.r][cell.c] = tile;
      // Blocking tiles must never cut anyone off.
      if ((tile === TILE.WALL || tile === TILE.PIT) && !floorIsConnected(tiles, start)) tiles[cell.r][cell.c] = before;
    }
  }
}

/** Gold and XP (per hero) for the enemies in the current battle. */
function battleRewards() {
  const enemies = battle.units.filter(u => u.team === 'enemy');
  return {
    gold: enemies.reduce((sum, u) => sum + ((ENEMY_REWARDS[u.type] || {}).gold || 0) * (u.elite ? ELITE.rewards : 1), 0),
    xp: enemies.reduce((sum, u) => sum + ((ENEMY_REWARDS[u.type] || {}).xp || 0) * (u.elite ? ELITE.rewards : 1), 0),
  };
}

/** After a won battle: save hero HP, collect gold and XP, let the party catch its breath. */
function returnFromBattle() {
  const fought = [];
  for (const unit of battle.units) {
    if (unit.team === 'hero') { const hero = party.heroes[unit.heroId]; hero.hp = unit.dead ? 0 : unit.hp; fought.push(hero); }
    else party.stats.kills[unit.type] = (party.stats.kills[unit.type] || 0) + 1;
  }
  const won = battle.encounter.group, depth = battle.encounter.depth || dungeon.depth, s = party.stats;
  s.depthKills[depth] = (s.depthKills[depth] || 0) + battle.units.filter(u => u.team !== 'hero').length;
  if (won.boss) { s.bosses++; s.bossesAt[depth] = (s.bossesAt[depth] || 0) + 1; }
  if (won.elite && !s.hunts.includes(won.elite.quest)) s.hunts.push(won.elite.quest);
  party.stats.battles++;
  const rewards = battleRewards(), xp = rewards.xp;
  const gold = Math.round(rewards.gold * (1 + ((SHRINE_BLESSINGS[party.buffs.shrine] || {}).gold || 0)) * difficulty().gold);
  party.gold += gold;
  grantXp(xp, fought);
  for (const hero of activeHeroes()) {
    hero.hp = hero.hp > 0
      ? Math.min(hero.maxHp, hero.hp + Math.ceil(hero.maxHp * DUNGEON.recoverAfterWin))
      : Math.ceil(hero.maxHp * DUNGEON.reviveAfterWin);
  }
  const group = battle.encounter.group;
  removeEntity(group);
  if (group.final) { winGame(); return; }
  screen = 'explore';
  let loot = null;
  if ((group.boss || group.elite || Math.random() < 0.15) && party.stash.length < STASH_LIMIT) {
    loot = rollMagicItem(dungeon.depth, group.boss || group.elite ? 'rare' : null);
    party.stash.push(loot);
  }
  const lootNote = loot ? ` Found: ${itemTitle(loot)}!` : '';
  const ready = fought.filter(canTrain).map(h => h.name);
  const levelNote = ready.length ? ` ${ready.join(', ')} can train in town!` : '';
  showMessage(group.boss ? `The ${UNIT_TYPES[group.bossType || 'ogre'].name} falls! +${gold} gold, +${xp} XP.${lootNote} The stairs are clear.${levelNote}`
    : group.elite ? `${group.elite.name} is slain! +${gold} gold, +${xp} XP.${lootNote} Return to the Guild for the bounty.${levelNote}`
    : `Victory! +${gold} gold, +${xp} XP.${lootNote}${levelNote}`, loot || group.elite ? 5600 : 4200);
  Save.request();
}

/** A wiped party is carried home: everyone wakes at 1 HP, half the gold is lost. */
function rescueParty() {
  const lost = Math.floor(party.gold / 2);
  party.gold -= lost;
  for (const hero of activeHeroes()) hero.hp = 1;
  party.stats.battles++;
  party.stats.wipes = (party.stats.wipes || 0) + 1;
  returnToTown(`Rescuers dragged the party home. ${lost} gold was lost on the way.`);
}

/** Is the party at the way up: on the landing of the stairs up (or on an old floor's ladder)? */
const onLadder = () => dungeon.entities.some(e => e.kind === 'exit' && (e.landing ? e.landing.x === explorer.x && e.landing.y === explorer.y : e.x === explorer.x && e.y === explorer.y));

/** Climb up a floor: arrive on the floor above at the top of its stairs down, facing away (or at its start, if the way is blocked). */
function climbUp() {
  tidyFloor();
  const above = floorFor(dungeon.depth - 1);
  const stairs = above.entities.find(e => e.kind === 'stairs');
  Sound.play('stairs');
  enterFloor(above.depth, !stairs ? null : stairs.landing ? { ...stairs.landing, dir: stairs.dir } : { x: stairs.x, y: stairs.y }, true);
}

/** Climb the stairs up if standing at them (home from depth 1, up a floor deeper), otherwise read a Scroll of Recall. */
function leaveDungeon() {
  if (screen !== 'explore' || explorer.transition) return;
  if (onLadder()) climbStairs();
  else if (party.items.recall > 0) {
    party.items.recall--;
    party.recallPoint = { depth: dungeon.depth, x: explorer.x, y: explorer.y, dir: explorer.dir };   // the gate can send the party back here
    returnToTown('The scroll flares, and the party stands in the town square. The gate can return you to where you read it.');
  } else showMessage(dungeon.depth === 1 ? 'No Scroll of Recall. Walk back to the stairs up where you arrived.'
    : 'No Scroll of Recall. Walk back to the stairs up where you arrived to climb a floor.');
}

/** Mark cells within a few steps that are in line of sight. */
function revealAround() {
  const R = DUNGEON.revealRadius;
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const x = explorer.x + dx, y = explorer.y + dy;
    if (x < 0 || y < 0 || x >= DUNGEON.size || y >= DUNGEON.size || dx * dx + dy * dy > R * R + 1) continue;
    if (clearLine(explorer, { x, y })) dungeon.explored[cellKey({ x, y })] = 1;
  }
}

function clearLine(a, b) {
  let x = a.x, y = a.y;
  const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y), sx = Math.sign(b.x - a.x), sy = Math.sign(b.y - a.y);
  let err = dx - dy;
  while (x !== b.x || y !== b.y) {
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
    if ((x !== b.x || y !== b.y) && isSolid(x, y)) return false;
  }
  return true;
}

/** Camera position for this frame (cell centres are at +0.5). */
function viewPose(now) {
  let x = explorer.x, y = explorer.y, a = explorer.angle;
  const anim = explorer.anim;
  if (anim) {
    const p = clamp((now - anim.start) / anim.ms, 0, 1), e = p * p * (3 - 2 * p);
    x = lerp(anim.fromX, explorer.x, e); y = lerp(anim.fromY, explorer.y, e); a = lerp(anim.fromAngle, explorer.angle, e);
  }
  const nudge = Math.sin(explorer.bump * Math.PI) * 0.06;          // bump into a wall
  return { x: x + 0.5 + Math.cos(a) * nudge, y: y + 0.5 + Math.sin(a) * nudge, a };
}

function updateExplorer(now, dt) {
  dt *= fastForward();
  updateDoors(now);
  if (explorer.anim && now >= explorer.anim.start + explorer.anim.ms) {
    const done = explorer.anim.onDone;
    explorer.anim = null;
    if (done) done();
    if (!explorer.anim && explorer.queued && screen === 'explore') {
      const next = explorer.queued;
      explorer.queued = null;
      exploreCommand(next);
    }
  }
  explorer.bump = Math.max(0, explorer.bump - dt * 5);
  for (const e of dungeon.entities) {
    e.rx += (e.x - e.rx) * Math.min(1, dt * 9);
    e.ry += (e.y - e.ry) * Math.min(1, dt * 9);
  }
  if (explorer.transition && now - explorer.transition.start > (explorer.transition.ms || 800)) launchEncounter();
}
