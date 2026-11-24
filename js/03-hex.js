'use strict';
/* =========================================================================
   3. HEX GEOMETRY
   Flat-top hexes in "odd-q" offset layout: odd columns sit half a row lower.
   Cells are plain { c, r } objects; units carry c and r too, so a unit can
   be passed anywhere a cell is expected.
   ========================================================================= */

const Hex = (() => {
  const { cols, rows, hexSize: S, squash: K, originX, originY } = BOARD;
  const rowHeight = Math.sqrt(3) * S * K;

  // Neighbour offsets per column parity. Direction d and (d + 3) % 6 are opposite.
  const OFFSETS = [
    [[1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [0, 1]],  // even columns
    [[1, 1], [1, 0], [0, -1], [-1, 0], [-1, 1], [0, 1]],    // odd columns
  ];

  const inBounds = cell => cell.c >= 0 && cell.r >= 0 && cell.c < cols && cell.r < rows;
  const key = cell => cell.r * cols + cell.c;
  const fromKey = k => ({ c: k % cols, r: Math.floor(k / cols) });
  const same = (a, b) => a.c === b.c && a.r === b.r;

  function neighbor(cell, dir) {
    const [dc, dr] = OFFSETS[cell.c & 1][dir];
    return { c: cell.c + dc, r: cell.r + dr };
  }

  function neighbors(cell) {
    const out = [];
    for (let dir = 0; dir < 6; dir++) {
      const n = neighbor(cell, dir);
      if (inBounds(n)) out.push(n);
    }
    return out;
  }

  function directionTo(from, to) {
    for (let dir = 0; dir < 6; dir++) if (same(neighbor(from, dir), to)) return dir;
    return -1;
  }

  // Cube coordinates make distance and line drawing simple.
  const toCube = ({ c, r }) => {
    const x = c, z = r - ((c - (c & 1)) >> 1);
    return { x, y: -x - z, z };
  };
  const fromCube = ({ x, z }) => ({ c: x, r: z + ((x - (x & 1)) >> 1) });

  function distance(a, b) {
    const p = toCube(a), q = toCube(b);
    return Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y), Math.abs(p.z - q.z));
  }

  /** Every cell on the straight line from a to b, both ends included. */
  function line(a, b) {
    const n = distance(a, b), p = toCube(a), q = toCube(b), cells = [];
    for (let i = 0; i <= n; i++) {
      const t = n === 0 ? 0 : i / n;
      // A tiny nudge stops lines that run exactly along a hex edge from wobbling.
      const fx = lerp(p.x, q.x, t) + 1e-6, fy = lerp(p.y, q.y, t) + 1e-6, fz = lerp(p.z, q.z, t) - 2e-6;
      let x = Math.round(fx), y = Math.round(fy), z = Math.round(fz);
      const dx = Math.abs(x - fx), dy = Math.abs(y - fy), dz = Math.abs(z - fz);
      if (dx > dy && dx > dz) x = -y - z;
      else if (dy > dz) y = -x - z;
      else z = -x - y;
      cells.push(fromCube({ x, z }));
    }
    return cells;
  }

  /** Screen position of a cell's centre. */
  function center(cell) {
    return {
      x: originX + S + 1.5 * S * cell.c,
      y: originY + rowHeight / 2 + rowHeight * (cell.r + (cell.c & 1 ? 0.5 : 0)),
    };
  }

  /** Corner points of a hex drawn at (cx, cy), optionally scaled and lifted. */
  function corners(cx, cy, scale = 1, lift = 0) {
    const pts = [];
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 3 * i;
      pts.push([cx + S * scale * Math.cos(a), cy + lift + S * scale * K * Math.sin(a)]);
    }
    return pts;
  }

  function tracePath(g, cx, cy, scale = 1, lift = 0) {
    const pts = corners(cx, cy, scale, lift);
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < 6; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.closePath();
  }

  function contains(px, py, cx, cy) {
    const dx = Math.abs(px - cx), dy = Math.abs(py - cy) / K;
    return dx <= S && dy <= Math.sqrt(3) / 2 * S && Math.sqrt(3) * dx + dy <= Math.sqrt(3) * S;
  }

  const all = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) all.push(Object.freeze({ c, r }));

  return {
    S, K, rowHeight, cols, rows, all,
    inBounds, key, fromKey, same, neighbor, neighbors, directionTo,
    distance, line, center, corners, tracePath, contains,
  };
})();
