'use strict';
/* =========================================================================
   6. BOARD QUERIES & PATHFINDING
   ========================================================================= */

const tileAt = cell => battle.tiles[cell.r][cell.c];
const isFloor = cell => Hex.inBounds(cell) && walkable(tileAt(cell));
const livingUnits = team => battle.units.filter(u => !u.dead && (!team || u.team === team));
const isEnemyOf = (unit, other) => !!other && other.team !== unit.team;

function unitAt(cell, ignore = null) {
  return battle.units.find(u => !u.dead && u !== ignore && u.c === cell.c && u.r === cell.r) || null;
}

const canStandOn = (unit, cell) => isFloor(cell) && !unitAt(cell, unit);

/** Units may walk through allies but not enemies. */
function canPassThrough(unit, cell) {
  if (unit.def.phasing) return Hex.inBounds(cell);           // ghosts drift through walls, pits and anyone
  if (!isFloor(cell)) return false;
  return !isEnemyOf(unit, unitAt(cell, unit));
}

/** Walls block sight; pits and units do not. */
function hasLineOfSight(from, to) {
  const cells = Hex.line(from, to);
  for (let i = 1; i < cells.length - 1; i++) {
    if (!Hex.inBounds(cells[i]) || tileAt(cells[i]) === TILE.WALL) return false;
  }
  return true;
}

/** A target is flanked when an ally of the attacker stands directly behind it. */
function isFlanked(attacker, target) {
  const dir = Hex.directionTo(attacker, target);
  if (dir < 0) return false;
  const behind = Hex.neighbor(target, dir);
  if (!Hex.inBounds(behind)) return false;
  const ally = unitAt(behind);
  return !!ally && ally !== attacker && ally.team === attacker.team;
}

/** Wading into water costs two steps (ghosts float over it). */
const moveCost = (unit, cell) => (((tileAt(cell) === TILE.WATER && !unit.def.aquatic) || thornyFor(unit, cell)) && !unit.def.phasing ? 2 : 1);
/** A Druid's brambles on this hex that hurt and slow this unit? */
const brambleAt = (unit, cell) => (battle.brambles || []).find(b => b.team !== unit.team && Hex.same(b, cell)) || null;
const thornyFor = (unit, cell) => !!brambleAt(unit, cell);

/** Every cell the unit can reach this turn: Map(key -> { cell, steps, prev }). */
function reachableFrom(unit, budget = moveBudget(unit)) {
  const startNode = { cell: { c: unit.c, r: unit.r }, steps: 0, prev: null };
  const nodes = new Map([[Hex.key(unit), startNode]]);
  const queue = [startNode];
  for (let i = 0; i < queue.length; i++) {
    const node = queue[i];
    if (node.stale || node.steps >= budget || unit.stuck) continue;
    for (const n of Hex.neighbors(node.cell)) {
      if (!canPassThrough(unit, n)) continue;
      const steps = node.steps + moveCost(unit, n), old = nodes.get(Hex.key(n));
      if (steps > budget || (old && old.steps <= steps)) continue;
      if (old) old.stale = true;
      const next = { cell: n, steps, prev: node };
      nodes.set(Hex.key(n), next);
      queue.push(next);
    }
  }
  return nodes;
}

/** Cells to step through to reach `cell`, not including the start. */
function pathTo(reach, cell) {
  const path = [];
  for (let node = reach.get(Hex.key(cell)); node && node.prev; node = node.prev) path.push(node.cell);
  return path.reverse();
}

/** Walking distance from every floor cell to `target`, ignoring units. */
function distanceField(target) {
  const field = Array.from({ length: Hex.rows }, () => Array(Hex.cols).fill(Infinity));
  field[target.r][target.c] = 0;
  const queue = [{ c: target.c, r: target.r }];
  for (let i = 0; i < queue.length; i++) {
    const cell = queue[i];
    for (const n of Hex.neighbors(cell)) {
      if (!walkable(tileAt(n)) || field[n.r][n.c] !== Infinity) continue;
      field[n.r][n.c] = field[cell.r][cell.c] + 1;
      queue.push(n);
    }
  }
  return field;
}

function inAttackRange(attacker, cell) {
  const { minRange, maxRange } = attacker.stats.attack;
  const d = Hex.distance(attacker, cell);
  if (d < minRange || d > maxRange || tileAt(cell) === TILE.WALL) return false;
  return maxRange === 1 || hasLineOfSight(attacker, cell);
}

function canAttack(attacker, cell) {
  return isEnemyOf(attacker, unitAt(cell)) && inAttackRange(attacker, cell);
}
