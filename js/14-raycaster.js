'use strict';
/* =========================================================================
   14. RAYCASTER
   Classic grid raycasting at low resolution: textured walls (DDA), floor and
   ceiling casting, torch light falloff, and billboard sprites clipped against
   a depth buffer. Enemy sprites are drawn with the same figures as combat.
   ========================================================================= */

const Ray = { w: 352, h: 264, fov: 0.66, ready: false };
const SPRITE_PX_PER_CELL = 140;

const torchLight = d => Math.max(0.035, Math.min(1.15, 1.55 / (1 + 0.1 * d * d)));

function makeTexture(paint) {
  const tex = new Uint8Array(64 * 64 * 3);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const [r, g, b] = paint(x, y), i = (y * 64 + x) * 3;
    tex[i] = clamp(r, 0, 255); tex[i + 1] = clamp(g, 0, 255); tex[i + 2] = clamp(b, 0, 255);
  }
  return tex;
}

/** Smooth noise that tiles every 64 px. */
function valueNoise(x, y, cell, seed) {
  const L = 64 / cell, gx = x / cell, gy = y / cell;
  const x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
  const h = (i, j) => hash(((x0 + i) % L + L) % L, ((y0 + j) % L + L) % L, seed);
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  return lerp(lerp(h(0, 0), h(1, 0), sx), lerp(h(0, 1), h(1, 1), sx), sy);
}

function flagstoneTexture(base = [74, 68, 80]) {
  return makeTexture((x, y) => {
    const fx = x & 31, fy = y & 31, id = (x >> 5) + (y >> 5) * 2;
    const grain = hash(x, y, 77) * 0.14 - 0.07;
    if (fx < 2 || fy < 2) return [22, 19, 26];
    let v = 0.82 + hash(id, 3, 78) * 0.25 + grain + (valueNoise(x, y, 16, 79) - 0.5) * 0.2;
    if (hash(x >> 2, y >> 2, 80 + id) > 0.97) v *= 0.6;                         // chips
    return base.map(c => c * v);
  });
}

/** A floor of earth, wet stone or cracked basalt, depending on the theme. */
function themedFloorTexture(kind, base) {
  if (kind === 'flagstone') return flagstoneTexture(base);
  return makeTexture((x, y) => {
    const n = valueNoise(x, y, 8, 61) * 0.5 + valueNoise(x, y, 16, 62) * 0.4 + hash(x, y, 63) * 0.15;
    if (kind === 'dirt') {
      const pebble = hash(x >> 1, y >> 1, 64) > 0.97;
      return base.map(c => c * (pebble ? 1.35 : 0.6 + n * 0.55));
    }
    if (kind === 'wet') {
      const fx = x & 31, fy = y & 31;
      if (fx < 2 || fy < 2) return [16, 26, 30];
      const puddle = valueNoise(x, y, 16, 65) > 0.62;
      return puddle ? [40 + n * 30, 70 + n * 40, 90 + n * 40] : base.map(c => c * (0.7 + n * 0.45));
    }
    // ember: dark basalt with thin glowing cracks
    if (Math.abs(valueNoise(x, y, 16, 66) - valueNoise(x, y, 16, 67)) < 0.012) return [200, 80, 24];
    return base.map(c => c * (0.55 + n * 0.5));
  });
}

function rockCeilingTexture(base) {
  return makeTexture((x, y) => {
    const v = 0.5 + valueNoise(x, y, 16, 93) * 0.4 + hash(x, y, 94) * 0.15;
    return base.map(c => c * 0.55 * v);
  });
}

/** An iron-bound wooden door with a big lock. */
/** A plain wooden door with a ring handle (it just swings open). */
function woodDoorTexture() {
  return makeTexture((x, y) => {
    if (x < 4 || x > 59 || y < 3) return [60, 56, 62];
    const plank = (x - 4) % 11 < 1;
    let col = [112, 74, 40].map(c => c * (0.75 + hash(x >> 3, y, 81) * 0.15 + valueNoise(x, y, 8, 82) * 0.2));
    if (plank) col = col.map(c => c * 0.55);
    if ((y > 10 && y < 14) || (y > 50 && y < 54)) col = col.map(c => c * 0.7);                    // cross braces
    const ring = Math.hypot(x - 46, y - 34);
    if (ring > 3.2 && ring < 5) col = [150, 140, 120];                                            // ring handle
    return col;
  });
}

/** An iron-bound door with a lock plate in its key's colour. */
function doorTexture(plate = [190, 150, 60]) {
  return makeTexture((x, y) => {
    if (x < 4 || x > 59 || y < 3) return [60, 56, 62];                                 // stone frame
    const plank = (x - 4) % 11 < 1;
    let col = [104, 66, 34].map(c => c * (0.75 + hash(x >> 3, y, 71) * 0.15 + valueNoise(x, y, 8, 72) * 0.2));
    if (plank) col = col.map(c => c * 0.5);
    const band = (y > 12 && y < 17) || (y > 46 && y < 51);
    if (band) col = plate.map(c => c * 0.45 * (0.9 + hash(x, y, 73) * 0.2));                        // bands tinted like the key
    if (band && (x & 7) === 3) col = [170, 170, 180];                                                // rivets
    if (x > 24 && x < 40 && y > 24 && y < 42) col = plate.map(c => c * (0.85 + hash(x, y, 74) * 0.2)); // lock plate
    if (x > 30 && x < 34 && y > 28 && y < 37) col = [20, 14, 8];                                     // keyhole
    return col;
  });
}

/** An iron portcullis in a stone arch, with darkness behind the bars. */
function gateTexture() {
  return makeTexture((x, y) => {
    if (x < 4 || x > 59 || y < 4) return [70, 66, 74].map(c => c * (0.85 + hash(x, y, 91) * 0.2));
    const bar = (x - 4) % 9 < 3, cross = (y - 4) % 14 < 3;
    if (bar || cross) { const k = 0.7 + ((x - 4) % 9) * 0.12; return [96, 98, 110].map(c => c * k); }
    if (y > 56 && (x - 4) % 9 === 4) return [110, 110, 120];                                        // spikes at the foot
    return [10, 8, 14];
  });
}

const hexRgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

/** The texture for a locked door, by its key colour (built once per colour and theme). */
function lockTexture(textures, x, y) {
  const door = dungeon.doors.get(y * DUNGEON.size + x), color = door && door.color || 'gold';
  textures.locks = textures.locks || {};
  return textures.locks[color] || (textures.locks[color] = doorTexture(hexRgb(KEY_COLORS[color].color)));
}


/** The theme's normal wall, with a faint crack and a slightly odd block: a secret door. */
function secretTexture(base) {
  return makeTexture((x, y) => {
    const t = base[(y * 64 + x) * 3] !== undefined ? [base[(y * 64 + x) * 3], base[(y * 64 + x) * 3 + 1], base[(y * 64 + x) * 3 + 2]] : [0, 0, 0];
    const crack = Math.abs(x - 32 - Math.sin(y / 5) * 6) < 0.9 && y > 10 && y < 54;
    return crack ? t.map(c => c * 0.35) : t.map(c => c * 1.04);
  });
}

/** Transparent pixels in a texture use this exact colour (only the gate uses them). */
const CLEAR = [255, 0, 255];
const isClear = (tex, i) => tex[i] === 255 && tex[i + 1] === 0 && tex[i + 2] === 255;

/** A thin wooden double door: two leaves meeting in the middle, each with a ring handle. */
function splitDoorTexture() {
  return makeTexture((x, y) => {
    let col = [112, 74, 40].map(c => c * (0.75 + hash(x >> 3, y, 81) * 0.15 + valueNoise(x, y, 8, 82) * 0.2));
    if (x % 8 === 0) col = col.map(c => c * 0.55);                                                  // planks
    if ((y > 8 && y < 13) || (y > 51 && y < 56)) col = col.map(c => c * 0.68);                         // braces
    if (x === 31 || x === 32) col = [40, 26, 14];                                                     // the seam
    if (x < 2 || x > 61) col = col.map(c => c * 0.6);                                                 // leaf edges
    for (const hx of [26, 37]) { const r = Math.hypot(x - hx, y - 34); if (r > 2.6 && r < 4.2) col = [150, 140, 120]; }
    return col;
  });
}

/** A thin iron-bound double door with a lock plate (in the key's colour) across the seam. */
function splitLockedTexture(plate) {
  return makeTexture((x, y) => {
    let col = [100, 64, 34].map(c => c * (0.75 + hash(x >> 3, y, 71) * 0.15 + valueNoise(x, y, 8, 72) * 0.2));
    if (x % 8 === 0) col = col.map(c => c * 0.5);
    const band = (y > 10 && y < 16) || (y > 47 && y < 53);
    if (band) col = plate.map(c => c * 0.45 * (0.9 + hash(x, y, 73) * 0.2));
    if (band && (x & 7) === 4) col = [170, 170, 180];
    if (x > 24 && x < 40 && y > 25 && y < 41) col = plate.map(c => c * (0.85 + hash(x, y, 74) * 0.2));
    if ((x === 31 || x === 32) && !(y > 25 && y < 41)) col = [34, 22, 12];
    if (x > 30 && x < 34 && y > 29 && y < 37) col = [20, 14, 8];                                     // keyhole
    return col;
  });
}

/** A portcullis: iron bars with gaps you can see through, and spikes along the bottom. */
function thinGateTexture() {
  return makeTexture((x, y) => {
    const bar = x % 9 < 3, cross = y % 14 < 3 && y < 58;
    if (bar || cross) { const k = 0.65 + (x % 9) * 0.14; return [96, 98, 110].map(c => c * k); }
    if (y >= 58 && x % 9 === 4) return [120, 120, 130];                                              // spike tips
    return CLEAR;
  });
}

/** The stone beside a door, with the groove the door slides in. */
function jambTexture(wall) {
  return makeTexture((x, y) => {
    const i = (y * 64 + x) * 3;
    if (x >= 29 && x <= 34) return x === 29 || x === 34 ? [30, 26, 34] : [52, 48, 58].map(c => c * (0.9 + hash(x, y, 77) * 0.2));
    return [wall[i] * 0.92, wall[i + 1] * 0.92, wall[i + 2] * 0.92];
  });
}

/** Door textures for the current theme. */
function doorTextures(textures) {
  if (!textures.split) {
    textures.split = splitDoorTexture();
    textures.gate = thinGateTexture();
    textures.jamb = jambTexture(textures[MAP.WALL]);
    textures.splitLocks = {};
  }
  return textures;
}

/**
 * Where a ray crosses the door's thin wall in the middle of square (mx, my), if it does.
 * Returns { t, frac } (t = distance along the ray, frac = 0..1 position along the door) or null.
 */
function doorCrossing(door, px, py, rdx, rdy, mx, my) {
  if (door.axis === 'x') {
    if (Math.abs(rdx) < 1e-9) return null;
    const t = (mx + 0.5 - px) / rdx, frac = py + t * rdy - my;
    return t > 0 && frac >= 0 && frac < 1 ? { t, frac } : null;
  }
  if (Math.abs(rdy) < 1e-9) return null;
  const t = (my + 0.5 - py) / rdy, frac = px + t * rdx - mx;
  return t > 0 && frac >= 0 && frac < 1 ? { t, frac } : null;
}

/* ---- gaps in the wall between two corridors: a barred window, caved-in rubble, a crumbled arch ----
   Each is a see-through panel through the middle of its square (like a gate), built from the floor's
   own wall texture so it matches the stone around it. CLEAR pixels show what lies beyond. */

const texel = (tex, x, y) => { const i = (y * 64 + x) * 3; return [tex[i], tex[i + 1], tex[i + 2]]; };
const averageRgb = tex => { const s = [0, 0, 0]; for (let i = 0; i < tex.length; i += 3) { s[0] += tex[i]; s[1] += tex[i + 1]; s[2] += tex[i + 2]; } return s.map(v => v / (tex.length / 3)); };

/** A small arched window in the wall, framed in dressed stone, with iron bars across it. */
function barredWindowTexture(wall) {
  return makeTexture((x, y) => {
    const stone = texel(wall, x, y);
    if (inArch(x, y, 32, 18, 12, 44)) {
      const bx = (x - 14) % 8;
      if (bx >= 0 && bx < 2 && x > 14 && x < 50) return scaleRgb(IRON, 0.85 + bx * 0.35);                 // upright bars
      if (y === 28 || y === 29) return scaleRgb(IRON, y === 28 ? 1.15 : 0.75);                             // crossbar
      return CLEAR;
    }
    if (inArch(x, y, 32, 23, 7, 49)) {                                                                       // the stone frame and sill
      const edge = archDepth(x, y, 32, 23, 7, 49) < 1.2 || inArch(x, y, 32, 19, 11, 45);
      return scaleRgb(mixRgb(stone, [150, 144, 150], 0.25), edge ? 0.55 : y > 44 ? 0.95 : 1.12);
    }
    return stone;
  });
}

/** Where the wall caved in: a ragged lip of stone still hanging above, a heap of broken blocks below. */
function rubbleTexture(wall) {
  // Broken blocks, greyed a little toward plain stone, heaped highest in the middle of the gap.
  const avg = mixRgb(averageRgb(wall), [118, 112, 116], 0.35), heapAt = x => 8 + 20 * Math.max(0, 1 - ((x - 32) / 44) ** 2);
  const coreTop = x => 64 - heapAt(x) * 0.6;
  const rocks = Array.from({ length: 34 }, (_, i) => {
    const x = hash(i, 1, 501) * 72 - 4, r = 3 + hash(i, 2, 502) * 4.5;
    // every block rests on the packed heap, never floating above it
    const y = lerp(64 - r * 0.6, coreTop(x) - r * 0.2, hash(i, 3, 503));
    return { x, y, r, a: hash(i, 5, 509) * Math.PI, stretch: 0.7 + hash(i, 6, 510) * 0.6, tone: 0.65 + hash(i, 4, 504) * 0.5 };
  }).sort((a, b) => a.y - b.y);                                                    // lower blocks sit in front
  // How far (x, y) is inside a block, 0 at its middle and 1 on its edge: a rounded, tilted square.
  const blockDist = (k, x, y) => {
    const dx = x - k.x, dy = y - k.y, c = Math.cos(k.a), s = Math.sin(k.a);
    const u = Math.abs(dx * c + dy * s) / (k.r * k.stretch), v = Math.abs(-dx * s + dy * c) / (k.r / k.stretch);
    return Math.cbrt(u * u * u + v * v * v);
  };
  return makeTexture((x, y) => {
    const lip = 6 + valueNoise(x, 0, 8, 505) * 9 + (hash(x >> 2, 0, 506) - 0.5) * 4;
    if (y < lip) return scaleRgb(texel(wall, x, y), y > lip - 2 ? 0.5 : 1);         // broken edge of the wall above
    let rock = null, d = 1;
    for (const k of rocks) { const kd = blockDist(k, x, y); if (kd < 1) { rock = k; d = kd; } }
    const core = y > coreTop(x) + (hash(x >> 1, 0, 507) - 0.5) * 3;
    if (!rock && !core) return CLEAR;
    const grain = 0.9 + hash(x, y, 508) * 0.2;
    if (!rock) return scaleRgb(avg, (0.38 + 0.12 * hash(x >> 1, y >> 1, 511)) * grain);   // grit and chips between the blocks
    const top = (rock.y - y) / rock.r;                                              // lit from above: the top face is brighter
    return scaleRgb(avg, rock.tone * grain * (d > 0.8 ? 0.5 : 0.85 + Math.max(0, top) * 0.35));
  });
}

/** An old archway, bricked up to waist height, the infill crumbling away at the top. */
function crumbledArchTexture(wall) {
  return makeTexture((x, y) => {
    const stone = texel(wall, x, y);
    if (inArch(x, y, 32, 20, 6, 64)) {
      const top = 38 + valueNoise(x, 0, 8, 511) * 12 + (hash(x >> 1, 0, 512) - 0.5) * 4;
      if (y < top) return CLEAR;
      const course = Math.floor((y - 40) / 6), joint = (y - 40) % 6 === 0 || (x + (course & 1) * 5) % 10 === 0;
      return scaleRgb(stone, y < top + 1.5 ? 1.2 : joint ? 0.55 : 0.88);              // rough infill blocks
    }
    if (inArch(x, y, 32, 25, 1, 64)) {                                                // the arch ring: big dressed stones
      const cy = 1 + 25, round = y < cy;
      const joint = round ? (Math.atan2(y - cy, x - 32) * 180 / Math.PI + 360) % 18 < 1.6 : y % 9 === 0;
      const edge = archDepth(x, y, 32, 25, 1, 64) < 1.2;
      return scaleRgb(mixRgb(stone, [150, 144, 150], 0.2), joint || edge ? 0.5 : 1.08);
    }
    return stone;
  });
}

function wallGapTextures(textures) {
  const wall = textures[MAP.WALL];
  return textures.gaps || (textures.gaps = { bars: barredWindowTexture(wall), rubble: rubbleTexture(wall), arch: crumbledArchTexture(wall) });
}

/* ---- the seven wall styles (each floor uses one: see WALL_STYLE_BY_DEPTH) ---- */

/**
 * Irregular stones that tile every 64 px: for a pixel, the nearest of some jittered points (its stone's id),
 * how far it is from that point (d1) and how close it is to the seam with the next stone (edge).
 */
function stoneCells(cells, seed, squash = 1) {
  const size = 64 / cells, points = [];
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
    points.push({ x: (i + 0.15 + hash(i, j, seed) * 0.7) * size, y: (j + 0.15 + hash(i, j, seed + 1) * 0.7) * size, id: j * cells + i });
  }
  return (x, y) => {
    let d1 = Infinity, d2 = Infinity, id = 0;
    for (const p of points) for (let oy = -64; oy <= 64; oy += 64) for (let ox = -64; ox <= 64; ox += 64) {
      const d = Math.hypot(x - p.x - ox, (y - p.y - oy) * squash);
      if (d < d1) { d2 = d1; d1 = d; id = p.id; } else if (d < d2) d2 = d;
    }
    return { d1, edge: d2 - d1, id, size };
  };
}

/** Large irregular blocks with chisel marks and cracks. */
function roughStoneTexture(base, seed, lava = false) {
  const cell = stoneCells(4, seed, 1.25);
  return makeTexture((x, y) => {
    const { edge, id } = cell(x, y);                                            // edge is 0 on the seam between two blocks
    const n = valueNoise(x, y, 8, seed + 2) * 0.5 + valueNoise(x, y, 4, seed + 3) * 0.3 + hash(x, y, seed) * 0.2;
    if (lava && edge < 1.1 && valueNoise(x, y, 16, seed + 9) > 0.45) return [200 + n * 50, 70 + n * 60, 16];   // lava in some of the seams
    if (edge < 1.6) return base.map(c => c * (0.22 + n * 0.12));
    let v = 0.62 + hash(id, 9, seed) * 0.3 + (n - 0.5) * 0.45;
    if (edge < 3.2) v *= 0.72;                                                  // the block's worn rim
    if (((x * 2 + y + id * 7) % 9) === 0 && hash(x >> 2, y >> 2, seed + id) > 0.55) v *= 0.8;   // chisel marks
    if (Math.abs(valueNoise(x, y, 16, seed + 5 + id) - 0.5) < 0.012) v *= 0.5;                   // hairline cracks
    return base.map(c => c * v);
  });
}

/** Running-bond red brick with pale mortar. */
function redBrickTexture(base, seed) {
  const mortar = [96, 88, 80];
  return makeTexture((x, y) => {
    const row = y >> 3, offset = row & 1 ? 8 : 0;
    const bx = (x + offset) & 15, by = y & 7, id = ((x + offset) >> 4) + row * 5;
    const grain = hash(x, y, seed) * 0.18 - 0.09;
    if (by === 0 || bx === 0) return mortar.map(c => c * (0.8 + grain));
    let v = 0.74 + hash(id, row, seed) * 0.36 + grain + (valueNoise(x, y, 8, seed + 1) - 0.5) * 0.15;
    if (by === 1) v *= 1.1;
    if (by === 7 || bx === 15) v *= 0.78;
    const tone = hash(id, row, seed + 3);                                       // some bricks browner, some redder
    return [base[0] * v, base[1] * v * (0.9 + tone * 0.25), base[2] * v * (0.9 + tone * 0.2)];
  });
}

/** Smooth pale slabs with soft grey veins and a polished sheen. */
function marbleTexture(base, seed) {
  return makeTexture((x, y) => {
    const slab = (x >> 5) + (y >> 5) * 2;
    if ((x & 31) === 0 || (y & 31) === 0) return base.map(c => c * 0.62);     // fine joints between slabs
    const warp = valueNoise(x, y, 16, seed + slab) * 22 + valueNoise(x, y, 8, seed + 7) * 6;
    const vein = Math.pow(Math.abs(Math.sin((x * 0.7 + y * 0.45 + warp) / 4.2)), 0.18);
    const fine = Math.abs(Math.sin((x * 0.3 - y * 0.8 + warp * 1.6) / 2.6)) < 0.06 ? 0.86 : 1;
    const sheen = 1 + 0.08 * Math.cos(((x & 31) - (y & 31)) / 9);
    const v = (0.72 + vein * 0.26) * fine * sheen + hash(x, y, seed) * 0.03;
    return [base[0] * v, base[1] * v, base[2] * (v * 0.98 + 0.02)];
  });
}

/** Vertical planks with grain, knots and gaps, between a top rail and a skirting board. */
function woodPanelTexture(base, seed) {
  return makeTexture((x, y) => {
    const plank = x >> 3, px = x & 7;
    const grainNoise = valueNoise(x, y, 8, seed + plank) * 10;
    if (y < 5 || y >= 58) {                                                     // horizontal rails
      const edge = y === 4 || y === 58 ? 0.55 : y === 0 || y === 63 ? 0.7 : 1;
      const g = 0.8 + Math.sin((x + grainNoise) / 2.2) * 0.07;
      return base.map(c => c * 0.86 * g * edge);
    }
    if (px === 0) return base.map(c => c * 0.3);                                // gap between planks
    let v = 0.72 + hash(plank, 1, seed) * 0.24;
    v *= 0.9 + Math.sin((y * 0.5 + grainNoise + px * 0.8 + plank * 13) / 1.6) * 0.08;   // grain lines
    if (px === 1) v *= 1.12; else if (px === 7) v *= 0.82;
    const kx = 4 + plank * 8, ky = 12 + hash(plank, 2, seed) * 40;            // the odd knot
    if (hash(plank, 3, seed) > 0.6) { const d = Math.hypot(x - kx, (y - ky) * 0.6); if (d < 2.6) v *= 0.55 + d * 0.12; }
    return base.map(c => c * v);
  });
}

/** Neatly cut grey blocks in courses, with thin mortar and a bevelled edge. */
function masonryTexture(base, seed) {
  return makeTexture((x, y) => {
    const row = y >> 4, offset = row & 1 ? 16 : 0;
    const bx = (x + offset) & 31, by = y & 15, id = ((x + offset) >> 5) + row * 3;
    const grain = hash(x, y, seed) * 0.12 - 0.06;
    if (by === 0 || bx === 0) return base.map(c => c * 0.42);
    let v = 0.84 + hash(id, row, seed) * 0.16 + grain + (valueNoise(x, y, 4, seed + id) - 0.5) * 0.12;
    if (by === 1 || bx === 1) v *= 1.14;                                       // bevel catches the light
    if (by === 15 || bx === 31) v *= 0.72;
    if (hash(x >> 1, y >> 1, seed + 40 + id) > 0.985) v *= 0.7;               // pits in the stone
    return base.map(c => c * v);
  });
}

/** Smooth mottled plaster with a few hairline cracks and a painted dado band. */
function stuccoTexture(base, seed) {
  return makeTexture((x, y) => {
    const n = valueNoise(x, y, 16, seed) * 0.5 + valueNoise(x, y, 8, seed + 1) * 0.3 + valueNoise(x, y, 4, seed + 2) * 0.2;
    let v = 0.82 + (n - 0.5) * 0.22 + hash(x, y, seed) * 0.04;
    const wander = valueNoise(x, y, 8, seed + 6) * 0.25;
    if (Math.abs(valueNoise(x, y, 16, seed + 3) + wander - 0.62) < 0.007 && valueNoise(x, y, 16, seed + 4) > 0.5) v *= 0.6;   // a few hairline cracks
    if (y >= 50) {                                                              // the dado: a darker painted band
      if (y === 50 || y === 51) return base.map(c => c * 0.55);
      return [base[0] * v * 0.62, base[1] * v * 0.52, base[2] * v * 0.44];
    }
    if (valueNoise(x, y, 16, seed + 5) > 0.74) v *= 0.9;                       // damp patches
    return base.map(c => c * v);
  });
}

/** Dark riveted metal panels, brushed, with seams and a vent grille. */
function metalTexture(base, seed) {
  return makeTexture((x, y) => {
    const panel = (x >> 5) + (y >> 5) * 2, px = x & 31, py = y & 31;
    if (px === 0 || py === 0) return [14, 15, 18];
    if (px === 1 || py === 1) return base.map(c => c * 1.3);                   // lit edge
    if (px === 31 || py === 31) return base.map(c => c * 0.5);
    const rivet = [[4, 4], [27, 4], [4, 27], [27, 27]].some(([rx, ry]) => Math.hypot(px - rx, py - ry) < 1.8);
    if (rivet) return base.map(c => c * (px < 16 ? 1.6 : 1.35));
    if (panel === 1 && px > 8 && px < 24 && py > 9 && py < 23 && (py & 3) < 2) return [10, 11, 13];   // vent slots
    let v = 0.85 + valueNoise(x, y * 8, 8, seed + panel) * 0.12 + hash(x, y, seed) * 0.06;            // brushed streaks
    v += (hash(panel, 1, seed) - 0.5) * 0.12;
    return base.map(c => c * v);
  });
}

/* ---- floors to go with each wall style ---- */

/** Rounded cobbles, domed in the middle, set in dark gaps. */
function cobblestoneTexture(base, seed) {
  const cell = stoneCells(6, seed, 1);
  return makeTexture((x, y) => {
    const { d1, edge, id, size } = cell(x, y);
    if (edge < 1.4) return [26, 23, 22];
    const dome = 1 - Math.min(1, d1 / (size * 0.75)) ** 2 * 0.45;               // lit on top, darker towards the gaps
    const v = (0.62 + hash(id, 4, seed) * 0.3) * dome + hash(x, y, seed) * 0.08 + (d1 < size * 0.25 && (x + y) % 5 === 0 ? 0.08 : 0);
    const tone = hash(id, 5, seed);
    return [base[0] * v * (0.92 + tone * 0.16), base[1] * v, base[2] * v * (1.08 - tone * 0.16)];
  });
}

/** Irregular fitted slabs, cracked, with slime in some of the seams. */
function irregularFlagstoneTexture(base, seed) {
  const cell = stoneCells(3, seed, 1);
  return makeTexture((x, y) => {
    const { edge, id } = cell(x, y);
    if (edge < 1.3) return valueNoise(x, y, 8, seed + 3) > 0.6 ? [34, 52, 26] : [22, 20, 24];   // seams, some mossy
    let v = 0.76 + hash(id, 6, seed) * 0.22 + (valueNoise(x, y, 8, seed + id) - 0.5) * 0.18 + hash(x, y, seed) * 0.06;
    if (edge < 2.6) v *= 0.82;                                                  // worn, slightly sunken edges
    if (Math.abs(valueNoise(x, y, 16, seed + 7 + id) - 0.5) < 0.01) v *= 0.55;   // cracks
    return base.map(c => c * v);
  });
}

/** Floorboards laid lengthways, staggered, with nail heads. */
function woodFloorTexture(base, seed) {
  return makeTexture((x, y) => {
    const board = y >> 3, by = y & 7, shift = (hash(board, 1, seed) * 64) | 0, bx = (x + shift) & 63, plank = board * 2 + (bx >> 5);
    if (by === 0 || (bx & 31) === 0) return base.map(c => c * 0.28);
    const grain = valueNoise(x, y * 4, 8, seed + plank) * 8;
    let v = 0.7 + hash(plank, 2, seed) * 0.26;
    v *= 0.9 + Math.sin((x * 0.25 + grain + plank * 11) / 1.4) * 0.07;
    if (by === 1) v *= 1.1; else if (by === 7) v *= 0.8;
    if (((bx & 31) === 3 || (bx & 31) === 28) && (by === 2 || by === 5)) v *= 0.45;   // nails
    return base.map(c => c * v);
  });
}

/** Polished slabs in a two-tone checker. */
function marbleFloorTexture(base, seed) {
  const light = marbleTexture(base, seed), dark = marbleTexture([112, 118, 116], seed + 31);
  return makeTexture((x, y) => {
    const tex = ((x >> 5) + (y >> 5)) & 1 ? dark : light, i = (y * 64 + x) * 3;
    return [tex[i], tex[i + 1], tex[i + 2]];
  });
}

/** Glazed square tiles in a pattern, with a small diamond inlay where four meet. */
function tileFloorTexture(base, seed) {
  const accent = [150, 72, 50];
  return makeTexture((x, y) => {
    const tx = x & 15, ty = y & 15, tile = (x >> 4) + (y >> 4) * 4;
    if (tx === 0 || ty === 0) return [60, 54, 48];                              // grout
    const cx = Math.min(tx, 16 - tx), cy = Math.min(ty, 16 - ty);
    if (cx + cy < 5) return accent.map(c => c * 0.85);                         // the corner diamonds
    const col = ((x >> 4) + (y >> 4)) & 1 ? base : base.map((c, k) => c * 0.55 + accent[k] * 0.45);
    let v = 0.86 + hash(tile, 3, seed) * 0.1 + hash(x, y, seed) * 0.04;
    if (tx === 1 || ty === 1) v *= 1.1; else if (tx === 15 || ty === 15) v *= 0.85;
    if (Math.abs(tx - ty) < 0.8 && tx > 3 && tx < 9) v *= 1.12;                // a glint of glaze
    return col.map(c => c * v);
  });
}

/** A steel grate: crossed bars over a dark drop, in a solid frame. */
function grateFloorTexture(base, seed) {
  return makeTexture((x, y) => {
    const px = x & 31, py = y & 31;
    if (px < 2 || py < 2) return base.map(c => c * (px === 0 || py === 0 ? 0.5 : 1.15));   // frame
    const gx = px & 5, gy = py & 5;
    if (gx > 1 && gy > 1) return [9 + hash(x, y, seed) * 6, 9, 11];          // the dark beneath
    const v = 0.85 + (gx === 0 || gy === 0 ? 0.25 : 0) + hash(x, y, seed) * 0.1;
    return base.map(c => c * v);
  });
}

/**
 * Molten lava with dark crusts drifting on it, in `frames` frames that loop. Returns the colour frames and,
 * for each, how much every pixel glows (0–255) so it shines through the dark.
 */
function lavaFloorFrames(seed, frames = 6) {
  const out = { colour: [], glow: [] };
  for (let f = 0; f < frames; f++) {
    const glow = new Uint8Array(64 * 64), phase = (f / frames) * Math.PI * 2;
    out.colour.push(makeTexture((x, y) => {
      // Two noise fields cross-fade around a loop, so the flow repeats without a jump.
      const a = valueNoise(x, y, 16, seed) * 0.6 + valueNoise(x, y, 8, seed + 1) * 0.4;
      const b = valueNoise(x, y, 16, seed + 2) * 0.6 + valueNoise(x, y, 8, seed + 3) * 0.4;
      const n = a * (0.5 + 0.5 * Math.cos(phase)) + b * (0.5 - 0.5 * Math.cos(phase));
      const heat = clamp((0.56 - n) * 5, 0, 1);                                  // low ground is molten
      glow[y * 64 + x] = Math.round(heat * 230);
      if (heat <= 0) { const v = 0.5 + hash(x, y, seed) * 0.2 + n * 0.3; return [58 * v, 44 * v, 40 * v]; }   // cooled crust
      return [lerp(90, 255, heat), lerp(30, 150 + 60 * Math.sin(phase + x / 9), heat), lerp(20, 30, heat)];
    }));
    out.glow.push(glow);
  }
  return out;
}

/* ---- ceilings to go with each wall style ---- */

/** Planks overhead, crossed by heavy beams. */
function woodCeilingTexture(base, seed) {
  return makeTexture((x, y) => {
    if ((y & 31) < 7) { const v = 0.55 + Math.sin((x + valueNoise(x, y, 8, seed) * 8) / 2) * 0.05 - ((y & 31) === 6 ? 0.2 : 0); return base.map(c => c * v); }
    if ((x & 7) === 0) return base.map(c => c * 0.22);
    const v = 0.5 + hash(x >> 3, 1, seed) * 0.15 + Math.sin((y * 0.4 + valueNoise(x, y, 8, seed + 1) * 9) / 1.5) * 0.04;
    return base.map(c => c * v);
  });
}

/** Sunken square panels with raised marble frames. */
function cofferedCeilingTexture(base, seed) {
  const stone = marbleTexture(base, seed);
  return makeTexture((x, y) => {
    const px = x & 31, py = y & 31, i = (y * 64 + x) * 3, t = [stone[i], stone[i + 1], stone[i + 2]];
    const rim = Math.min(px, py, 31 - px, 31 - py);
    if (rim < 4) return t.map(c => c * (rim === 0 ? 0.5 : 0.82));             // the frame
    if (rim < 6) return t.map(c => c * (px < 16 && py < 16 ? 0.5 : 0.62));    // the step down into the panel
    return t.map(c => c * 0.68);
  });
}

/** Smooth plaster between dark timber beams. */
function plasterCeilingTexture(base, seed) {
  return makeTexture((x, y) => {
    if ((x & 31) < 6) { const v = 0.32 + Math.sin((y + valueNoise(x, y, 8, seed) * 6) / 2) * 0.04 + ((x & 31) === 0 ? -0.1 : 0); return [96 * v, 64 * v, 40 * v].map(c => c * 2); }
    const v = 0.7 + (valueNoise(x, y, 16, seed) - 0.5) * 0.16 + hash(x, y, seed) * 0.03;
    return base.map(c => c * v);
  });
}

/** Metal panels overhead with a pipe running across. */
function metalCeilingTexture(base, seed) {
  const panels = metalTexture(base.map(c => c * 0.8), seed);
  return makeTexture((x, y) => {
    if (y >= 26 && y <= 35) {
      const d = Math.abs(y - 30.5) / 5;
      const v = 0.55 + (1 - d * d) * 0.6 - ((x & 15) < 2 ? 0.25 : 0);          // round pipe, with joints
      return [104 * v, 98 * v, 90 * v];
    }
    const i = (y * 64 + x) * 3;
    return [panels[i], panels[i + 1], panels[i + 2]];
  });
}

/** Rock overhead lit red from the lava below. */
function emberCeilingTexture(base, seed) {
  return makeTexture((x, y) => {
    const n = valueNoise(x, y, 16, seed) * 0.6 + valueNoise(x, y, 8, seed + 1) * 0.3 + hash(x, y, seed) * 0.1;
    const v = 0.45 + n * 0.5, red = valueNoise(x, y, 16, seed + 4) * 0.5;
    return [base[0] * v + 70 * red, base[1] * v + 18 * red, base[2] * v];
  });
}

/** Footstep sounds for each floor. */
const FLOOR_SOUND = { wood: 'wood', grate: 'metal', dirt: 'dirt' };

/**
 * The wall style of every floor, by depth: each look from the seven, matched to its theme
 * (red brick in the cellars and the drowned sewers, marble and plaster in the crypt, and so on).
 * Each style brings its own floor and ceiling.
 */
const WALL_STYLE_BY_DEPTH = [null, 'redBrick', 'wood', 'rough', 'masonry', 'marble', 'stucco', 'redBrick', 'masonry', 'metal', 'roughLava'];
const WALL_STYLES = {
  redBrick:  { color: [150, 72, 54],   make: redBrickTexture,
               floor: 'cobble', floorColor: [118, 110, 104], ceiling: (c, s) => redBrickTexture(c.map(v => v * 0.55), s + 50) },
  wood:      { color: [126, 84, 50],   make: woodPanelTexture,
               floor: 'wood', floorColor: [132, 92, 56], ceiling: woodCeilingTexture },
  rough:     { color: [112, 98, 84],   make: (c, s) => roughStoneTexture(c, s),
               floor: 'dirt', floorColor: [100, 82, 62], ceiling: c => rockCeilingTexture(c) },
  masonry:   { color: [146, 146, 150], make: masonryTexture,
               floor: 'flagstone', floorColor: [112, 110, 112], ceiling: (c, s) => masonryTexture(c.map(v => v * 0.55), s + 50) },
  marble:    { color: [224, 218, 206], make: marbleTexture,
               floor: 'marble', floorColor: [214, 208, 196], ceiling: (c, s) => cofferedCeilingTexture(c.map(v => v * 0.8), s + 50) },
  stucco:    { color: [196, 180, 150], make: stuccoTexture,
               floor: 'tile', floorColor: [204, 190, 160], ceiling: (c, s) => plasterCeilingTexture(c.map(v => v * 0.8), s + 50) },
  metal:     { color: [76, 82, 92],    make: metalTexture, stain: [118, 64, 34],   // rust where other walls grow moss
               floor: 'grate', floorColor: [92, 96, 104], ceiling: metalCeilingTexture },
  roughLava: { color: [74, 60, 56],    make: (c, s) => roughStoneTexture(c, s, true),
               floor: 'lava', floorColor: [58, 44, 40], ceiling: emberCeilingTexture },
};

/** A floor texture of the given kind; on a flooded level, with puddles of standing water. */
function floorTextureFor(kind, base, seed, wet) {
  const tex = kind === 'cobble' ? cobblestoneTexture(base, seed) : kind === 'wood' ? woodFloorTexture(base, seed)
    : kind === 'flagstone' ? irregularFlagstoneTexture(base, seed) : kind === 'marble' ? marbleFloorTexture(base, seed)
    : kind === 'tile' ? tileFloorTexture(base, seed) : kind === 'grate' ? grateFloorTexture(base, seed)
    : themedFloorTexture('dirt', base);
  if (!wet) return tex;
  return makeTexture((x, y) => {
    const i = (y * 64 + x) * 3, t = [tex[i], tex[i + 1], tex[i + 2]];
    const p = valueNoise(x, y, 16, seed + 90);
    if (p > 0.64) { const s = 0.5 + (p - 0.64) * 1.5; return [t[0] * 0.35 + 30 * s, t[1] * 0.4 + 58 * s, t[2] * 0.45 + 72 * s]; }
    return t.map((c, k) => c * (k === 2 ? 0.95 : 0.88));                       // everything a little damp
  });
}
const wallStyleFor = depth => WALL_STYLE_BY_DEPTH[((depth - 1) % 10) + 1] || 'masonry';

/** A copy of a texture with blotches of moss (or rust) creeping down from the top, or simply darker. */
function stainedTexture(tex, seed, stain = [40, 70, 30]) {
  return makeTexture((x, y) => {
    const i = (y * 64 + x) * 3, t = [tex[i], tex[i + 1], tex[i + 2]];
    if (valueNoise(x, y, 8, seed) + (1 - y / 64) * 0.3 > 0.82) return t.map((c, k) => c * 0.45 + stain[k] * 0.6);
    return t.map(c => c * 0.94);
  });
}
const darkerTexture = (tex, k) => makeTexture((x, y) => { const i = (y * 64 + x) * 3; return [tex[i] * k, tex[i + 1] * k, tex[i + 2] * k]; });

/** Wall, floor and ceiling textures for a floor (its theme and depth), built the first time they are seen. */
function texturesFor(theme, depth = 1) {
  Ray.themeTextures = Ray.themeTextures || {};
  const styleId = wallStyleFor(depth), key = `${theme.id}:${styleId}`;
  if (Ray.themeTextures[key]) return Ray.themeTextures[key];
  const style = WALL_STYLES[styleId], c = style.color, seed = theme.id.length * 13 + styleId.length * 7;
  const wall = style.make(c, seed);
  const set = {
    [MAP.WALL]: wall,
    [MAP.MOSSY]: stainedTexture(wall, seed + 12, style.stain),
    [MAP.DARK]: darkerTexture(style.make(c, seed + 26), 0.68),
    [MAP.LOCKED]: doorTexture(),
    [MAP.DOOR]: woodDoorTexture(),
    [MAP.GATE]: gateTexture(),
    [MAP.SECRET]: secretTexture(wall),
    ceiling: style.ceiling(c, seed),
  };
  if (style.floor === 'lava') {
    const lava = lavaFloorFrames(seed + 60);
    set.floorFrames = lava.colour;
    set.floorGlow = lava.glow;
    set.floor = lava.colour[0];
  } else set.floor = floorTextureFor(style.floor, style.floorColor, seed + 60, theme.floor === 'wet');
  set.styleId = styleId;
  return (Ray.themeTextures[key] = set);
}

/* ---- wall decorations: sconces, banners, niches, chains and the like, on single wall faces ---- */

/** Distance from (x, y) to the segment (ax, ay)–(bx, by). */
function segDist(x, y, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay, t = clamp(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy || 1), 0, 1);
  return Math.hypot(x - ax - vx * t, y - ay - vy * t);
}
const mixRgb = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const scaleRgb = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const IRON = [78, 78, 88];
const HERALDRY = [[150, 28, 34], [34, 56, 140], [36, 96, 48], [104, 38, 120], [26, 24, 30]];

/** Inside an arched niche: a rectangle with a round top. */
const inArch = (x, y, cx, half, top, bottom) => Math.abs(x - cx) <= half && y <= bottom && (y >= top + half || Math.hypot(x - cx, y - top - half) <= half);

/** How far (x, y) is inside the arch (0 on its edge), for rims. */
function archDepth(x, y, cx, half, top, bottom) {
  const side = half - Math.abs(x - cx), base = bottom - y;
  const round = y < top + half ? half - Math.hypot(x - cx, y - top - half) : Infinity;
  return Math.min(side, base, round);
}

/** The burning part of a wall torch (flame, iron cup, wooden handle) at one pixel of the wall, or null. */
function torchSconce(x, y, f) {
  const sway = [0, 1, -1][f], tall = [0, 2, 1][f], top = 5 - tall, base = 27;
  if (y >= top && y < base) {
    const t = (y - top) / (base - top), cx = 32 + sway * (1 - t) * 1.6;
    const half = Math.sin(Math.min(1, t * 1.2) * Math.PI / 2) * 5.6 * (t > 0.85 ? 1 - (t - 0.85) * 3 : 1);
    const d = Math.abs(x - cx) / Math.max(0.01, half);
    if (d < 1) return [...(d < 0.4 && t > 0.35 ? [255, 246, 205] : d < 0.75 ? [255, 186, 66] : [228, 96, 28]), 1];
  }
  if (y >= 27 && y <= 31 && Math.abs(x - 32) <= 6 - (y - 27) * 0.7) return y === 27 ? [140, 130, 120] : scaleRgb(IRON, 1.1 - Math.abs(x - 32) * 0.08);
  if (y > 31 && y <= 44 && Math.abs(x - 32) <= 1.2) return x < 32 ? [104, 70, 40] : [76, 50, 28];          // the handle
  return null;
}

/** Where a torch sprite is cut from the 64 × 64 wall painting, and how far it stands out from the wall. */
const TORCH_BOX = { x: 24, y: 2, w: 17, h: 43 }, TORCH_STANDOFF = 0.1;

/**
 * The torch sprite, one per flame frame. The flame always shows at full strength; the cup and handle
 * dim with distance, but never below what the flame's own light gives them.
 */
function torchSprites() {
  if (Ray.torchSprites) return Ray.torchSprites;
  const { x: bx, y: by, w, h } = TORCH_BOX;
  Ray.torchSprites = [0, 1, 2].map(f => {
    const levels = [];
    for (let k = 0; k <= 8; k++) {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const g = c.getContext('2d'), img = g.createImageData(w, h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const px = torchSconce(bx + x, by + y, f);
        if (!px) continue;
        const b = px[3] ? 1 : Math.max(k / 8, 0.55), i = (y * w + x) * 4;
        img.data[i] = px[0] * b; img.data[i + 1] = px[1] * b; img.data[i + 2] = px[2] * b; img.data[i + 3] = 255;
      }
      g.putImageData(img, 0, 0);
      levels.push(c);
    }
    return { levels, aspect: w / h, height: h / 64, mount: by / 64 };
  });
  return Ray.torchSprites;
}

/**
 * Each painter gets a pixel (x, y, with y = 0 at the top of the wall), the wall's own colour there,
 * a variant, an animation frame and the wall's average colour. It returns the colour to show, and
 * optionally a fourth value, 0–1: how brightly that pixel shines by its own light.
 */
const WALL_DECOR = {
  /** A burning torch in an iron sconce, with soot above it and its glow on the stone around. */
  // In the explore view the flame, cup and handle stand out from the wall as a sprite (see torchSprites),
  // so the wall is painted bare there; the battle walls paint the whole torch flat.
  torch: { room: 4, hall: 2, frames: 3, paint(x, y, w, v, f, avg, bare) {
    const s = !bare && torchSconce(x, y, f);
    if (s) return s;
    if (y >= 39 && y <= 47 && Math.abs(x - 32) <= 4) return scaleRgb(IRON, y === 39 || Math.abs(x - 32) === 4 ? 0.7 : 0.95);   // wall plate
    if ((y === 43) && Math.abs(x - 32) <= 4) return [150, 150, 160];
    let c = w;
    if (y < 10 && Math.abs(x - 32) < 7 - y * 0.3) c = scaleRgb(c, 0.35 + y * 0.05);                         // soot
    const d = Math.hypot(x - 32, (y - 18) * 0.9);
    if (d < 27) { const g = 0.62 * (1 - d / 27) ** 1.5; return [...mixRgb(c, [c[0] * 1.25 + 20, c[1] * 1.0 + 6, c[2] * 0.7], g), g]; }
    return c;
  } },

  /** A hanging banner in a heraldic colour, with a gold device and trim. */
  banner: { room: 2.2, hall: 0.4, paint(x, y, w, v) {
    const cloth = HERALDRY[v % HERALDRY.length], gold = [206, 164, 64];
    if (y >= 3 && y <= 5 && x >= 15 && x <= 49) return scaleRgb([110, 74, 42], y === 3 ? 1.2 : 0.9);       // the rod
    if (Math.hypot(x - 15, y - 4) < 2.4 || Math.hypot(x - 49, y - 4) < 2.4) return gold;
    const bottom = 46 + (12 - Math.abs(x - 32)) * 0.6;
    if (x >= 20 && x <= 44 && y > 5 && y <= bottom) {
      const fold = 0.82 + 0.18 * Math.sin((x - 20) / 2.3);
      if (x <= 21 || x >= 43 || y >= bottom - 1.6) return scaleRgb(gold, fold);
      const dx = Math.abs(x - 32), cy = 25, r = Math.hypot(x - 32, y - cy);
      const device = v % 3 === 0 ? r > 5 && r < 7.5
        : v % 3 === 1 ? (dx < 1.6 && y > 13 && y < 38) || (Math.abs(y - 22) < 1.6 && dx < 8)
        : Math.abs(y - (31 - dx * 0.9)) < 1.8 && dx < 9 || Math.abs(y - (39 - dx * 0.9)) < 1.8 && dx < 9;
      return scaleRgb(device ? gold : cloth, fold * (1 - (y - 6) / 220));
    }
    if (x >= 45 && x <= 46 && y > 6 && y < bottom) return scaleRgb(w, 0.5);                             // its shadow
    return w;
  } },

  /** A painted shield over two crossed swords. */
  shield: { room: 1.2, hall: 0.2, paint(x, y, w, v) {
    const dx = Math.abs(x - 32), halfW = y < 32 ? 12 : 12 * Math.sqrt(Math.max(0, 1 - ((y - 32) / 17) ** 2));
    if (y >= 15 && y <= 49 && dx < halfW) {
      const light = 1.12 - (x - 20) / 24 * 0.35;
      if (y <= 16.5 || dx > halfW - 1.8) return scaleRgb([196, 160, 70], light);
      const a = HERALDRY[v % HERALDRY.length], b = v & 1 ? [214, 206, 186] : [200, 160, 64];
      if (Math.abs(y - (36 - dx * 0.8)) < 2) return scaleRgb(b, light);                                    // chevron
      return scaleRgb(x < 32 ? a : mixRgb(a, b, 0.75), light);
    }
    for (const [ax, ay, bx, by] of [[13, 10, 51, 55], [51, 10, 13, 55]]) {
      const ux = Math.sign(bx - ax);
      if (segDist(x, y, ax + ux * 5, ay + 6, bx, by) < 1.4) return segDist(x, y, ax + ux * 5, ay + 6, bx, by) < 0.6 ? [212, 214, 226] : [140, 142, 156];
      if (segDist(x, y, ax, ay, ax + ux * 5, ay + 6) < 1.3) return [92, 56, 30];                            // grip
      if (segDist(x, y, ax + ux * 5 - 3, ay + 6 + 3 * ux, ax + ux * 5 + 3, ay + 6 - 3 * ux) < 1.1) return [200, 164, 70];   // crossguard
      if (Math.hypot(x - ax, y - ay) < 1.8) return [200, 164, 70];                                         // pommel
    }
    if (y >= 17 && y <= 50 && Math.abs(x - 33.5) < (y < 33 ? 12 : 12 * Math.sqrt(Math.max(0, 1 - ((y - 33) / 17) ** 2)))) return scaleRgb(w, 0.5);
    return w;
  } },

  /** A face carved in relief from the wall's own stone; some hold an iron ring in their mouths. */
  mask: { room: 1, hall: 0.5, paint(x, y, w, v, f, avg) {
    const dx = (x - 32) / 11, dy = (y - 28) / 13, d = dx * dx + dy * dy;
    if (v & 1) { const r = Math.hypot(x - 32, y - 44); if (r > 3.8 && r < 5.4) return scaleRgb(IRON, x < 32 ? 1.4 : 0.9); }
    if (d < 1) {
      const nz = Math.sqrt(1 - d), s = 0.78 + (-dx * 0.35 - dy * 0.45 + nz * 0.55) * 0.6;
      if (Math.hypot(x - 27.5, (y - 25) * 1.6) < 2.3 || Math.hypot(x - 36.5, (y - 25) * 1.6) < 2.3) return [16, 12, 12];
      if (Math.hypot(x - 32, (y - 36) * 1.4) < 3.4) return [14, 10, 10];                                   // open mouth
      if (y >= 21 && y <= 22 && Math.abs(x - 32) < 8) return scaleRgb(avg, 1.35);                          // brow
      if (Math.abs(x - 32) < 1.6 && y >= 25 && y <= 31) return scaleRgb(avg, x > 32 ? 0.8 : 1.3);          // nose
      return scaleRgb(avg, d > 0.82 ? s * 0.6 : s);
    }
    if (d < 1.25 && x > 30 && y > 26) return scaleRgb(w, 0.5);
    return w;
  } },

  /** A small arched niche with three lit candles. */
  candles: { room: 1.1, hall: 0.6, paint(x, y, w, v, f, avg) {
    const cx = 32, half = 10, top = 18, bottom = 44;
    if (y >= 44 && y <= 46 && Math.abs(x - cx) <= 12) return scaleRgb(avg, y === 46 ? 0.6 : 1.25);       // sill
    if (!inArch(x, y, cx, half, top, bottom)) return w;
    if (archDepth(x, y, cx, half, top, bottom) < 1.5) return scaleRgb(avg, 0.55);
    for (const [px, tip] of [[26, 37], [32, 34], [38, 39]]) {
      const fd = Math.hypot(x - px, (y - tip + 4) * 0.5);
      if (fd < 2.2) return fd < 1 ? [255, 248, 210, 1] : [255, 170, 60, 1];
      if (Math.abs(x - px + 0.5) <= 1 && y >= tip && y < 44) return [x < px ? 236 : 196, x < px ? 226 : 184, x < px ? 200 : 156, 0.45];
    }
    const g = 0.55 * Math.max(0, 1 - Math.hypot(x - 32, y - 33) / 15);
    return [...mixRgb(scaleRgb(avg, 0.22), [120, 70, 30], g), g];
  } },

  /** A bone-lined niche with a skull on its ledge. */
  skull: { room: 0.8, hall: 1.2, paint(x, y, w, v, f, avg) {
    const cx = 32, half = 12, top = 14, bottom = 44;
    if (y >= 44 && y <= 47 && Math.abs(x - cx) <= 14) return scaleRgb(avg, y === 47 ? 0.5 : 1.2);
    if (!inArch(x, y, cx, half, top, bottom)) return w;
    const rim = archDepth(x, y, cx, half, top, bottom);
    if (rim < 2) return scaleRgb(avg, rim < 1 ? 0.5 : 1.25);
    const bone = scaleRgb([198, 188, 160], 1.1 - (x - 25) / 14 * 0.35);
    if (Math.hypot(x - 29.5, y - 36) < 1.9 || Math.hypot(x - 34.5, y - 36) < 1.9) return [22, 16, 14];
    if (Math.abs(x - 32) < 0.8 && y >= 38 && y <= 39) return [22, 16, 14];
    if (Math.hypot(x - 32, (y - 35) * 1.05) < 7 && y <= 40) return bone;
    if (Math.abs(x - 32) <= 4 && y > 40 && y <= 43) return y === 42 && (x & 1) ? [30, 24, 20] : bone;
    if (v & 1 && Math.abs(y - 42.5) < 1 && Math.abs(x - 32) > 6 && Math.abs(x - 32) < 10) return scaleRgb(bone, 0.85);   // a bone beside it
    return scaleRgb(avg, 0.16 + (y - top) / (bottom - top) * 0.14);
  } },

  /** Two chains with shackles hanging from rings. */
  chains: { room: 0.8, hall: 1.4, paint(x, y, w, v) {
    const iron = (x, y) => {
      for (const cx of v & 1 ? [32] : [22, 42]) {
        const r = Math.hypot(x - cx, y - 10);
        if (r > 1.5 && r < 3.2) return 1;
        if (y > 12 && y < 34) {
          const link = ((y - 13) >> 2) & 1, ly = (y - 13) & 3;
          if (link ? x === cx : Math.abs(x - cx) === 1 || (Math.abs(x - cx) < 1 && (ly === 0 || ly === 3))) return link ? 0.8 : 1.15;
        }
        const c = Math.hypot(x - cx, y - 37.5);
        if (y >= 34 && c > 2.4 && c < 4.2) return 1.3;
      }
      return 0;
    };
    const k = iron(x, y);
    if (k) return scaleRgb(IRON, k);
    if (iron(x - 1, y - 1)) return scaleRgb(w, 0.45);
    return w;
  } },

  /** An iron drain grate low on the wall, with a damp stain trickling down to it. */
  grate: { room: 0.4, hall: 1.2, paint(x, y, w, v) {
    if (x >= 16 && x <= 48 && y >= 38 && y <= 61) {
      const arch = y < 44 && Math.hypot(x - 32, (y - 44) * 2.6) > 16;
      if (arch) return w;
      if (x <= 18 || x >= 46 || y >= 59 || Math.hypot(x - 32, (y - 44) * 2.6) > 13.5 && y < 44) return scaleRgb(IRON, x <= 18 || y < 44 ? 1.25 : 0.8);
      if ((x - 19) % 5 < 2) return scaleRgb(IRON, (x - 19) % 5 ? 0.7 : 1.2);
      if ((y - 45) % 7 === 0) return scaleRgb(IRON, 0.9);
      return [8 + hash(x, y, 5) * 6, 9, 11];
    }
    if (y > 61 && Math.abs(x - 32 - Math.sin(x) * 0.5) < 6) return mixRgb(scaleRgb(w, 0.5), [40, 64, 30], 0.45);   // slime spilling out
    const drip = Math.abs(x - 32 - Math.sin(y / 4) * 1.2) < 1.2 + (38 - y) * 0.03;
    if (y > 14 && y < 38 && drip) return mixRgb(scaleRgb(w, 0.75), [40, 60, 32], 0.2);
    return w;
  } },

  /** A cobweb strung across the top corner. */
  cobweb: { room: 0.8, hall: 2, paint(x, y, w, v) {
    const cx = v & 1 ? 63 - x : x, r = Math.hypot(cx, y), a = Math.atan2(y, cx);
    if (r > 34) return w;
    const strand = [0.1, 0.45, 0.8, 1.15, 1.47].some(s => Math.abs(a - s) * r < 0.75);
    const ring = [6, 11, 17, 23, 29].some(R => Math.abs(r - R - 1.6 * Math.abs(Math.sin(a * 5.6))) < 0.65);
    if (strand || ring) return mixRgb(w, [215, 215, 225], r < 5 ? 0.85 : 0.68);
    return r < 30 ? mixRgb(w, [150, 150, 160], 0.08) : w;                                                // a dusty haze
  } },

  /** A long crack running down the wall, with a couple of branches. */
  crack: { room: 0.8, hall: 1.6, paint(x, y, w, v) {
    const px = yy => 30 + 6 * Math.sin(yy / 7 + v * 1.7) + 2.5 * Math.sin(yy / 3.1 + v);
    const main = y > 2 && y < 56 && Math.abs(x - px(y)) < 0.9;
    const branch = segDist(x, y, px(22), 22, px(22) - 12, 33) < 0.7 || segDist(x, y, px(38), 38, px(38) + 10, 48) < 0.7;
    if (main || branch) return scaleRgb(w, 0.25);
    if (y > 2 && y < 56 && Math.abs(x - px(y) - 1.5) < 0.6) return scaleRgb(w, 1.15);
    return w;
  } },

  /** A rune circle cut into the stone, glowing faintly. */
  rune: { room: 0.4, hall: 0.4, paint(x, y, w, v) {
    const col = [[170, 120, 255], [90, 230, 200], [255, 96, 70]][v % 3], cx = 32, cy = 28, r = Math.hypot(x - cx, y - cy);
    const glyph = r > 11 && r < 12.6
      || (v % 3 === 0 ? [[32, 19, 40, 34], [40, 34, 24, 34], [24, 34, 32, 19]]
        : v % 3 === 1 ? [[32, 19, 32, 38], [32, 26, 25, 19], [32, 26, 39, 19]]
        : [[24, 28, 32, 22], [32, 22, 40, 28], [40, 28, 32, 34], [32, 34, 24, 28]]).some(s => segDist(x, y, ...s) < 0.85);
    if (glyph) return [...col, 0.95];
    if (v % 3 === 2 && r < 2.2) return [...col, 0.95];
    if (r < 20) { const g = 0.2 * (1 - r / 20); return [...mixRgb(w, col, g), g]; }
    return w;
  } },
};

/** How much more (or less) often each decoration shows up with each wall style. */
const STYLE_DECOR = {
  marble:    { banner: 2, shield: 2, mask: 2, cobweb: 0.4, crack: 0.4, grate: 0.3 },
  stucco:    { banner: 1.6, shield: 1.5, mask: 1.5, grate: 0.5 },
  wood:      { shield: 1.8, banner: 1.4, grate: 0.3, mask: 0.4 },
  redBrick:  { grate: 1.6, cobweb: 1.3 },
  rough:     { skull: 2, chains: 1.8, banner: 0.3, shield: 0.3, mask: 0.5 },
  roughLava: { skull: 2, chains: 1.5, rune: 2.5, banner: 0.2, shield: 0.2, cobweb: 0.3, candles: 0.5 },
  metal:     { grate: 3, chains: 1.6, banner: 0.2, mask: 0.1, shield: 0.4, cobweb: 0.6, candles: 0.3, skull: 0.5 },
};

/** The face of a wall square, by which neighbour it looks onto: north, east, south, west. */
const FACE_STEP = [[0, -1], [1, 0], [0, 1], [-1, 0]];

/**
 * Which wall faces of a floor carry a decoration, worked out once per floor. Only faces that look
 * onto open floor get one (more in rooms than in corridors), torches are spaced apart, and the same
 * decoration is not put twice in a row along a wall.
 */
function wallDecorMap(floor, styleId) {
  Ray.decorMaps = Ray.decorMaps || new WeakMap();
  const cached = Ray.decorMaps.get(floor.grid);
  if (cached) return cached;
  const grid = floor.grid, n = DUNGEON.size, map = new Map(), salt = floor.depth * 977 + 13;
  const ids = Object.keys(WALL_DECOR), tilt = STYLE_DECOR[styleId] || {}, torches = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (!isWallTile(grid[y][x])) continue;
    for (let face = 0; face < 4; face++) {
      const [dx, dy] = FACE_STEP[face], fx = x + dx, fy = y + dy;
      if (!inMap(fx, fy) || grid[fy][fx] !== MAP.FLOOR) continue;
      const room = !!roomAt(floor, fx, fy), h = (k) => hash(x * 4 + face, y, salt + k);
      if (h(0) > (room ? 0.34 : 0.2)) continue;
      const along = [map.get(((y - dx) * n + (x + dy)) * 4 + face), map.get(((y + dx) * n + (x - dy)) * 4 + face)];
      const nearTorch = torches.some(t => Math.max(Math.abs(t.x - fx), Math.abs(t.y - fy)) <= 2);
      const weights = ids.map(id => (nearTorch && id === 'torch') || along.some(d => d && d.id === id) ? 0
        : WALL_DECOR[id][room ? 'room' : 'hall'] * (tilt[id] ?? 1));
      let roll = h(1) * weights.reduce((a, b) => a + b, 0), pick = 0;
      while (pick < ids.length - 1 && roll >= weights[pick]) roll -= weights[pick++];
      if (!weights[pick]) continue;
      const id = ids[pick];
      if (id === 'torch') torches.push({ x: fx, y: fy, wx: x + 0.5 + dx * (0.5 + TORCH_STANDOFF), wy: y + 0.5 + dy * (0.5 + TORCH_STANDOFF), phase: Math.floor(h(3) * 3) });
      map.set((y * n + x) * 4 + face, { id, v: Math.floor(h(2) * 6), phase: Math.floor(h(3) * 3) });
    }
  }
  map.torches = torches;
  Ray.decorMaps.set(floor.grid, map);
  return map;
}

/** A wall texture with a decoration painted on it (and what of it shines), built the first time it is seen. */
function decoratedTexture(textures, cell, decor, frame, bare = false) {
  const cache = textures.decor || (textures.decor = {}), key = `${cell}:${decor.id}:${decor.v}:${frame}${bare ? ':bare' : ''}`;
  if (cache[key]) return cache[key];
  const base = textures[cell] || textures[MAP.WALL], avg = [0, 0, 0];
  for (let i = 0; i < base.length; i += 3) { avg[0] += base[i]; avg[1] += base[i + 1]; avg[2] += base[i + 2]; }
  for (let k = 0; k < 3; k++) avg[k] /= 4096;
  const glow = new Uint8Array(64 * 64), paint = WALL_DECOR[decor.id].paint;
  let shines = false;
  const tex = makeTexture((x, y) => {
    const i = (y * 64 + x) * 3, out = paint(x, y, [base[i], base[i + 1], base[i + 2]], decor.v, frame, avg, bare);
    if (out.length > 3 && out[3] > 0) { glow[y * 64 + x] = clamp(Math.round(out[3] * 255), 0, 255); shines = true; }
    return out;
  });
  return (cache[key] = { tex, glow: shines ? glow : null });
}

/**
 * A sprite pre-rendered at nine brightness levels, so distant things fade into the dark.
 * opts.res paints it at a finer resolution (its size in the world stays width × height); opts.glow paints
 * what gives off its own light (magic, water's shine, a lock's runes) over each level, only a little dimmed.
 */
function makeSprite(width, height, paint, minLevel = 0, opts = {}) {
  const res = opts.res || 1, pw = Math.round(width * res), ph = Math.round(height * res);
  const layer = draw => {
    const c = document.createElement('canvas');
    c.width = pw; c.height = ph;
    const g = c.getContext('2d'); g.scale(res, res); draw(g, width, height);
    return c;
  };
  const base = layer(paint), glow = opts.glow ? layer(opts.glow) : null;
  const levels = [];
  for (let k = 0; k <= 8; k++) {
    const c = document.createElement('canvas');
    c.width = pw; c.height = ph;
    const g = c.getContext('2d');
    g.drawImage(base, 0, 0);
    const brightness = Math.max(k, minLevel) / 8;
    if (brightness < 1) {
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = `rgba(8,5,12,${1 - brightness})`;
      g.fillRect(0, 0, pw, ph);
      g.globalCompositeOperation = 'source-over';
    }
    if (glow) { g.globalAlpha = 0.55 + 0.45 * brightness; g.drawImage(glow, 0, 0); g.globalAlpha = 1; }
    levels.push(c);
  }
  return { levels, aspect: width / height, height: height / SPRITE_PX_PER_CELL };
}

/** An animated sprite: `frames` sprites painted by paint(g, w, h, frame / frames), shown `ms` apiece. */
function makeAnimSprite(frames, ms, width, height, paint, minLevel = 0, glow = null, res = 1) {
  const anim = [];
  for (let f = 0; f < frames; f++) {
    anim.push(makeSprite(width, height, (g, w, h) => paint(g, w, h, f / frames), minLevel,
      { res, glow: glow && ((g, w, h) => glow(g, w, h, f / frames)) }));
  }
  return { anim, ms, aspect: width / height, height: height / SPRITE_PX_PER_CELL };
}

/** The frame of a sprite to show now; each thing on the map runs a little out of step with the others. */
const spriteFrame = (sprite, now, entity) => (sprite.anim
  ? sprite.anim[Math.floor(now / sprite.ms + (entity.x || 0) * 3.1 + (entity.y || 0) * 1.7) % sprite.anim.length]
  : sprite);

/** A small seeded random source, so painted grain and stones come out the same every time. */
function seededRandom(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** How far (in cells) the front and back ranks of a group stand from the middle of their tile. */
const RANK_OFFSET = 0.22;

/**
 * A group on the map stands in a 2×2 block: at most two side by side in the front rank and two
 * behind them. A boss stands alone in front with its escort behind. Returns [back rank, front rank].
 */
function groupRanks(group) {
  if (group.boss) return [group.enemies.slice(0, 2), [group.bossType || 'ogre']];
  if (group.elite) return [group.enemies.slice(0, 2), [group.elite.type]];       // a bounty's monster stands in front
  const shown = group.enemies.slice(0, 4);
  return [shown.slice(2, 4), shown.slice(0, 2)];
}

/** One rank of a group. The back rank stands a little wider so it shows past the front rank. */
function paintEnemyRank(g, w, h, types, back, elite = false) {
  // Both ranks fit inside one tile (a corridor is one tile wide): the sprite is 220 px, about 1.6 tiles.
  const slots = types.length === 1 ? [[0.5, -1]] : back ? [[0.27, 1], [0.73, -1]] : [[0.4, 1], [0.6, -1]];
  types.forEach((type, i) => {
    const size = 1.67 * (UNIT_TYPES[type].size || 1) * (elite ? 1.2 : 1);
    const x = slots[i][0] * w, facing = slots[i][1];
    if (elite) {                                                  // a bounty's monster: a gold aura marks it out
      softGlow(g, x, h - 4 - 22 * size, 30 * size, 'rgba(255,200,70,.5)');
      g.strokeStyle = 'rgba(255,210,90,.85)'; g.lineWidth = 2.5;
      g.beginPath(); g.ellipse(x, h - 4, 16 * size, 5 * size, 0, 0, TAU); g.stroke();
    }
    g.fillStyle = 'rgba(0,0,0,.35)';
    g.beginPath(); g.ellipse(x, h - 4, 13 * size, 4 * size, 0, 0, TAU); g.fill();
    g.save(); g.translate(x, h - 4); g.scale(size * facing, size); drawFigure(g, LOOKS[type]); g.restore();
  });
}

function softGlow(g, x, y, radius, color) {
  const grad = g.createRadialGradient(x, y, 1, x, y, radius);
  grad.addColorStop(0, color); grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad; g.beginPath(); g.arc(x, y, radius, 0, TAU); g.fill();
}

/* ---- Treasure chests ----
 * Three kinds, so what is inside shows from across the room:
 *   plain  oak planks and black iron bands, a warm gleam of gold at the lid seam
 *   magic  dark ebony bound in blued steel, runes along the straps and a lock that glows
 *   vault  red lacquer under gilded bands and corners, a ruby in the lock, coins spilling from the lid
 * Seen from a little above: a barrel lid over a box, its right end showing, standing on its own shadow.
 */
const CHEST_FRAMES = 8;
const CHEST_STYLE = {
  plain: { wood: '#8a5428', dark: '#4a2a12', band: '#3c3a40', bandLit: '#7a7884', rivet: '#a8a4b0', plate: '#4a4850', light: [255, 200, 90], seed: 11 },
  magic: { wood: '#3e2a3a', dark: '#1c1220', band: '#4a5a78', bandLit: '#9ab0d8', rivet: '#cfe0ff', plate: '#3a4866', light: [110, 190, 255], seed: 23 },
  vault: { wood: '#8a1e1e', dark: '#3a0a0c', band: '#b8862a', bandLit: '#ffe08a', rivet: '#fff2b0', plate: '#c8962e', light: [255, 215, 110], seed: 37 },
};
const CHEST = { l: 12, r: 84, depth: 9, lift: 6, bodyTop: 40, bottom: 70, lidTop: 18 };   // the box's front face, the end's depth

function chestSprite(kind) {
  return makeAnimSprite(CHEST_FRAMES, 120, 100, 73, (g, w, h, f) => paintChest(g, w, h, kind, f), 2,
    (g, w, h, f) => paintChestGlow(g, w, h, kind, f), 2);
}

/** Wood planks across a face (x0..x1, y0..y1): a grain gradient, plank joints, grain lines and a knot or two. */
function paintPlanks(g, x0, y0, x1, y1, s, rnd, planks) {
  const grad = g.createLinearGradient(x0, y0, x0, y1);
  grad.addColorStop(0, lightHex(s.wood, 0.12)); grad.addColorStop(0.5, s.wood); grad.addColorStop(1, shadeHex(s.wood, 0.62));
  g.fillStyle = grad; g.fillRect(x0, y0, x1 - x0, y1 - y0);
  const ph = (y1 - y0) / planks;
  for (let i = 0; i < planks; i++) {
    const py = y0 + i * ph;
    g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(x0, py + 0.6, x1 - x0, 1);              // each plank's lit top edge
    if (i) limb(g, x0, py, x1, py, 1.1, shadeHex(s.dark, 0.9));
    g.strokeStyle = `rgba(0,0,0,.18)`; g.lineWidth = 0.5;                                      // grain
    for (let k = 0; k < 3; k++) {
      const gy = py + ph * (0.25 + k * 0.25) + (rnd() - 0.5), wob = rnd() * 2 - 1;
      g.beginPath(); g.moveTo(x0, gy);
      g.bezierCurveTo(x0 + (x1 - x0) * 0.3, gy + wob, x0 + (x1 - x0) * 0.6, gy - wob, x1, gy + wob * 0.5); g.stroke();
    }
    if (rnd() < 0.6) {                                                                         // a knot
      const kx = x0 + 8 + rnd() * (x1 - x0 - 16), ky = py + ph * 0.5;
      g.fillStyle = shadeHex(s.wood, 0.5); g.beginPath(); g.ellipse(kx, ky, 2.2, 1.2, 0, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(kx, ky, 3.6, 1.9, 0, 0, TAU); g.stroke();
    }
  }
}

/** A metal strap from (x, y0) to (x, y1), width bw, with a lit edge and rivets. */
function paintBand(g, x, y0, y1, bw, s, rivets = true) {
  const grad = g.createLinearGradient(x, 0, x + bw, 0);
  grad.addColorStop(0, s.bandLit); grad.addColorStop(0.35, s.band); grad.addColorStop(1, shadeHex(s.band, 0.55));
  g.fillStyle = grad; g.fillRect(x, y0, bw, y1 - y0);
  g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 0.8; g.strokeRect(x, y0, bw, y1 - y0);
  if (!rivets) return;
  for (let y = y0 + 3.5; y < y1 - 2; y += 7) {
    ball(g, x + bw / 2 + 0.4, y + 0.4, 1.2, 'rgba(0,0,0,.45)'); ball(g, x + bw / 2, y, 1.1, s.rivet);
    ball(g, x + bw / 2 - 0.35, y - 0.35, 0.4, '#fff');
  }
}

function paintChest(g, w, h, kind, f) {
  const s = CHEST_STYLE[kind], rnd = seededRandom(s.seed), C = CHEST, d = C.depth, lf = C.lift;
  // Shadow on the floor, darkest right under the box.
  const sh = g.createRadialGradient(w / 2, C.bottom + 2, 4, w / 2, C.bottom + 2, 50);
  sh.addColorStop(0, 'rgba(0,0,0,.6)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = sh; g.beginPath(); g.ellipse(w / 2 + 3, C.bottom - 1, 48, 4, 0, 0, TAU); g.fill();
  g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(C.l - 1, C.bottom - 2, C.r - C.l + 2, 3);   // contact shadow under the base

  // The vault chest sits in a little drift of spilt gold.
  if (kind === 'vault') {
    const cr = seededRandom(91);
    for (let i = 0; i < 22; i++) {
      const cx = 8 + cr() * 84, cy = C.bottom - 2 + cr() * 4, tilt = cr();
      g.fillStyle = '#7a5410'; g.beginPath(); g.ellipse(cx + 0.5, cy + 0.5, 3, 1.2 + tilt, 0, 0, TAU); g.fill();
      g.fillStyle = '#e8b83a'; g.beginPath(); g.ellipse(cx, cy, 3, 1.2 + tilt, 0, 0, TAU); g.fill();
      g.fillStyle = '#fff0a0'; g.beginPath(); g.ellipse(cx - 0.8, cy - 0.3, 1.2, 0.4, 0, 0, TAU); g.fill();
    }
  }

  // The box's right end, receding.
  polygon(g, [[C.r, C.bodyTop], [C.r + d, C.bodyTop - lf], [C.r + d, C.bottom - lf], [C.r, C.bottom]], shadeHex(s.wood, 0.45), 'rgba(0,0,0,.6)', 1);
  for (let i = 1; i < 3; i++) { const y = C.bodyTop + (C.bottom - C.bodyTop) * i / 3; limb(g, C.r, y, C.r + d, y - lf, 0.8, shadeHex(s.dark, 0.8)); }
  polygon(g, [[C.r, C.bodyTop], [C.r + 3, C.bodyTop - 2], [C.r + 3, C.bottom - 2], [C.r, C.bottom]], shadeHex(s.band, 0.6));   // corner bracket
  ball(g, C.r + d * 0.55, (C.bodyTop + C.bottom) / 2 - lf * 0.55, 2.6, 'rgba(0,0,0,.5)');                                       // a handle ring
  g.strokeStyle = s.bandLit; g.lineWidth = 1.2; g.beginPath(); g.ellipse(C.r + d * 0.55, (C.bodyTop + C.bottom) / 2 - lf * 0.55 + 2, 1.6, 3, 0, 0, TAU); g.stroke();

  // The lid's end: an arch.
  const archMid = C.r + d / 2;
  g.beginPath(); g.moveTo(C.r, C.bodyTop); g.lineTo(C.r, C.lidTop + 6);
  g.quadraticCurveTo(C.r + 1, C.lidTop - 2, archMid, C.lidTop - lf / 2 - 2);
  g.quadraticCurveTo(C.r + d, C.lidTop - lf, C.r + d, C.lidTop + 6 - lf); g.lineTo(C.r + d, C.bodyTop - lf); g.closePath();
  g.fillStyle = shadeHex(s.wood, 0.55); g.fill(); g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 1; g.stroke();

  // Front of the box.
  paintPlanks(g, C.l, C.bodyTop, C.r, C.bottom, s, rnd, 3);
  // Front of the lid: rounded like a barrel, lit along its crown.
  g.save();
  g.beginPath(); g.moveTo(C.l, C.bodyTop); g.lineTo(C.l, C.lidTop + 6); g.quadraticCurveTo(C.l, C.lidTop, C.l + 6, C.lidTop);
  g.lineTo(C.r - 6, C.lidTop); g.quadraticCurveTo(C.r, C.lidTop, C.r, C.lidTop + 6); g.lineTo(C.r, C.bodyTop); g.closePath();
  g.clip();
  paintPlanks(g, C.l, C.lidTop, C.r, C.bodyTop, s, rnd, 2);
  const crown = g.createLinearGradient(0, C.lidTop, 0, C.bodyTop);
  crown.addColorStop(0, 'rgba(255,255,255,.28)'); crown.addColorStop(0.3, 'rgba(255,255,255,.05)'); crown.addColorStop(1, 'rgba(0,0,0,.3)');
  g.fillStyle = crown; g.fillRect(C.l, C.lidTop, C.r - C.l, C.bodyTop - C.lidTop);
  g.restore();
  // The top of the lid, seen from above, leaning back to the right.
  polygon(g, [[C.l + 4, C.lidTop], [C.r - 4, C.lidTop], [C.r + d - 4, C.lidTop - lf], [C.l + d + 2, C.lidTop - lf]], lightHex(s.wood, 0.18), 'rgba(0,0,0,.5)', 0.8);
  limb(g, C.l + 10, C.lidTop - 1.5, C.r - 4, C.lidTop - 1.5, 0.6, 'rgba(255,255,255,.3)');
  g.strokeStyle = 'rgba(0,0,0,.65)'; g.lineWidth = 1.2; g.strokeRect(C.l, C.lidTop + 1, C.r - C.l, C.bottom - C.lidTop - 1);

  // The seam under the lid, a dark gap; light (or coins) shows through it.
  g.fillStyle = '#120806'; g.fillRect(C.l, C.bodyTop - 1.2, C.r - C.l, 2.6);
  if (kind === 'vault') for (const [cx, tilt] of [[30, -0.3], [36, 0.2], [61, 0.25], [66, -0.2], [70, 0.1]]) {     // coins wedged in the seam
    g.save(); g.translate(cx, C.bodyTop + 0.5); g.rotate(tilt);
    g.fillStyle = '#e8b83a'; g.beginPath(); g.ellipse(0, 0, 3, 1.6, 0, 0, TAU); g.fill(); g.strokeStyle = '#7a5410'; g.lineWidth = 0.5; g.stroke();
    g.restore();
  }

  // Straps over lid and box, corner brackets, a trim along the bottom.
  const bw = kind === 'vault' ? 6 : 5;
  for (const x of [C.l + 10, C.r - 10 - bw]) paintBand(g, x, C.lidTop - 0.5, C.bottom, bw, s);
  for (const x of [C.l, C.r - 7]) {
    polygon(g, [[x, C.bottom], [x, C.bottom - 8], [x + 7, C.bottom]], s.band, 'rgba(0,0,0,.5)', 0.7);
    polygon(g, [[x, C.lidTop + 7], [x, C.lidTop + 1], [x + 7, C.lidTop + 1]], s.band, 'rgba(0,0,0,.5)', 0.7);
  }
  g.fillStyle = shadeHex(s.band, 0.8); g.fillRect(C.l, C.bottom - 3, C.r - C.l, 3);
  limb(g, C.l, C.bottom - 2.6, C.r, C.bottom - 2.6, 0.6, s.bandLit);
  if (kind === 'vault') {                                                                  // gilt medallions on the panels, each set with a sapphire
    for (const cx of [C.l + 19, C.r - 19]) {
      const cy = C.bodyTop + 15;
      polygon(g, [[cx, cy - 8], [cx + 6, cy], [cx, cy + 8], [cx - 6, cy]], 'rgba(90,10,14,.6)', '#e0b048', 1.4);
      polygon(g, [[cx, cy - 5], [cx + 3.6, cy], [cx, cy + 5], [cx - 3.6, cy]], 'rgba(0,0,0,0)', 'rgba(255,225,140,.7)', 0.6);
      for (const [dx, dy] of [[0, -8], [6, 0], [0, 8], [-6, 0]]) ball(g, cx + dx, cy + dy, 1, '#ffe08a');
      ball(g, cx, cy, 1.8, '#1a3a9a'); ball(g, cx - 0.5, cy - 0.5, 0.6, '#b0d0ff');
    }
  }

  // The lock: a plate over the seam, a hasp from the lid, a keyhole.
  const lx = (C.l + C.r) / 2, ly = C.bodyTop;
  g.beginPath(); g.moveTo(lx - 8, ly - 6); g.lineTo(lx + 8, ly - 6); g.lineTo(lx + 8, ly + 8); g.quadraticCurveTo(lx, ly + 15, lx - 8, ly + 8); g.closePath();
  const pg = g.createLinearGradient(lx - 8, ly - 6, lx + 8, ly + 14);
  pg.addColorStop(0, lightHex(s.plate, 0.35)); pg.addColorStop(0.5, s.plate); pg.addColorStop(1, shadeHex(s.plate, 0.5));
  g.fillStyle = pg; g.fill(); g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 1; g.stroke();
  for (const [x, y] of [[lx - 6, ly - 4], [lx + 6, ly - 4], [lx - 6, ly + 6], [lx + 6, ly + 6]]) ball(g, x, y, 0.9, s.rivet);
  roundRectPath(g, lx - 3.5, ly - 12, 7, 9, 2); g.fillStyle = shadeHex(s.plate, 0.85); g.fill(); g.stroke();   // the hasp
  if (kind === 'vault') { ball(g, lx, ly + 1, 3, '#7a0a14'); ball(g, lx, ly + 1, 2.4, '#e0283c'); ball(g, lx - 0.8, ly + 0.2, 0.8, '#ffd0d8'); }
  else if (kind === 'plain') {
    ball(g, lx, ly + 2, 1.8, '#0a0606'); polygon(g, [[lx - 1, ly + 2.5], [lx + 1, ly + 2.5], [lx + 1.5, ly + 7], [lx - 1.5, ly + 7]], '#0a0606');
  }
  // The top edge of the plate catches the light.
  limb(g, lx - 7, ly - 5.5, lx + 7, ly - 5.5, 0.6, 'rgba(255,255,255,.45)');
}

/** What glows on a chest: light leaking from the lid, runes and the lock, and a glint that runs along the metal. */
function paintChestGlow(g, w, h, kind, f) {
  const s = CHEST_STYLE[kind], C = CHEST, [r, gr, b] = s.light, pulse = 0.5 + 0.5 * Math.sin(f * TAU);
  // Light spilling from the seam, breathing slowly.
  const seam = g.createLinearGradient(0, C.bodyTop - 8, 0, C.bodyTop + 6);
  const a = kind === 'plain' ? 0.35 + 0.15 * pulse : 0.5 + 0.25 * pulse;
  seam.addColorStop(0, `rgba(${r},${gr},${b},0)`); seam.addColorStop(0.55, `rgba(${r},${gr},${b},${a})`); seam.addColorStop(1, `rgba(${r},${gr},${b},0)`);
  g.fillStyle = seam; g.fillRect(C.l + 1, C.bodyTop - 8, C.r - C.l - 2, 14);
  g.fillStyle = `rgba(${Math.min(255, r + 60)},${Math.min(255, gr + 50)},${Math.min(255, b + 60)},${0.7 + 0.3 * pulse})`;
  for (const [x0, x1] of [[C.l + 2, C.l + 9], [C.l + 17, C.l + 38], [C.l + 52, C.r - 17], [C.r - 9, C.r - 2]]) g.fillRect(x0, C.bodyTop - 0.4, x1 - x0, 0.9);
  if (kind === 'magic') {
    // Runes down the straps, lit one after another, and the lock's sigil.
    const runes = 6;
    for (const bx of [C.l + 12.5, C.r - 12.5]) for (let i = 0; i < runes; i++) {
      const y = C.lidTop + 5 + i * 8, lit = 0.35 + 0.65 * Math.max(0, Math.cos((f - i / runes) * TAU));
      g.strokeStyle = `rgba(150,210,255,${lit})`; g.lineWidth = 0.9;
      g.beginPath(); g.moveTo(bx - 1.5, y - 2); g.lineTo(bx + 1.5, y); g.lineTo(bx - 1.5, y + 2); g.stroke();
      if (lit > 0.8) softGlow(g, bx, y, 5, `rgba(110,190,255,${(lit - 0.8) * 2})`);
    }
    const lx = (C.l + C.r) / 2, ly = C.bodyTop + 3;
    softGlow(g, lx, ly, 14 + pulse * 5, `rgba(110,190,255,${0.4 + 0.3 * pulse})`);
    g.strokeStyle = `rgba(200,235,255,${0.7 + 0.3 * pulse})`; g.lineWidth = 1;
    g.beginPath(); g.arc(lx, ly, 3.4, 0, TAU); g.moveTo(lx, ly - 5); g.lineTo(lx, ly + 5); g.moveTo(lx - 4, ly); g.lineTo(lx + 4, ly); g.stroke();
    for (let i = 0; i < 4; i++) {                                                          // motes drifting up off the lid
      const p = (f + i / 4) % 1, x = C.l + 16 + i * 17 + Math.sin((p + i) * TAU) * 3;
      ball(g, x, C.lidTop - 2 - p * 16, 1.1 * (1 - p) + 0.3, `rgba(170,220,255,${0.9 * (1 - p)})`);
    }
  }
  if (kind === 'vault') {
    const lx = (C.l + C.r) / 2, ly = C.bodyTop + 1;
    softGlow(g, lx, ly, 9 + pulse * 3, `rgba(255,60,80,${0.35 + 0.2 * pulse})`);              // the ruby smoulders
    for (let i = 0; i < 3; i++) {                                                          // sparkles over the gold
      const p = (f * 1 + i / 3) % 1, k = Math.sin(p * Math.PI);
      if (k > 0.2) drawStar(g, [24, 62, 78][i], [C.bottom + 1, C.bodyTop - 1, C.bottom + 3][i], 3.6 * k, `rgba(255,250,210,${k})`);
    }
  }
  // A glint gliding along the left strap, then the right, once a cycle.
  const p = f * 2 % 1, bx = f < 0.5 ? C.l + 12.5 : C.r - 12.5, y = C.lidTop + p * (C.bottom - C.lidTop);
  const k = Math.sin(p * Math.PI) * (kind === 'plain' ? 0.6 : 1);
  if (k > 0.1) { softGlow(g, bx, y, 5 * k, `rgba(255,255,255,${0.5 * k})`); drawStar(g, bx, y, 3 * k, `rgba(255,255,255,${k})`); }
}

/* ---- The healing fountain ----
 * A round stone basin with a carved wall and a mossy foot, a column rising from the pool to a shallow
 * upper bowl, and a spout on top. Water jets up, spills over the bowl's lip in thin sheets, and
 * splashes ripples into the pool; blue healing light and motes rise from it. Animated in FOUNTAIN_FRAMES.
 */
const FOUNTAIN_FRAMES = 10;
const FOUNTAIN = { cx: 65, rimY: 88, rimRx: 56, rimRy: 13, base: 112, bowlY: 50, bowlRx: 25, bowlRy: 6, spoutY: 34 };

function paintFountain(g, w, h, f) {
  const F = FOUNTAIN, cx = F.cx, rnd = seededRandom(5);
  // Damp ground: a dark wet ring round the foot, and its shadow.
  // The floor plane round the foot sits a little above the sprite's bottom edge (the nearest point of the basin
  // touches it): a wet stain spreading out beside the basin, and a dark band of contact shadow hugging its foot.
  const wet = g.createRadialGradient(cx, F.base - F.rimRy + 2, 30, cx, F.base - F.rimRy + 2, 66);
  wet.addColorStop(0, 'rgba(10,20,30,.6)'); wet.addColorStop(1, 'rgba(10,20,30,0)');
  g.save(); g.translate(cx, F.base - F.rimRy + 2); g.scale(1, 0.24); g.translate(-cx, -(F.base - F.rimRy + 2));
  g.fillStyle = wet; g.beginPath(); g.arc(cx, F.base - F.rimRy + 2, 66, 0, TAU); g.fill(); g.restore();
  g.fillStyle = 'rgba(0,0,0,.55)'; g.beginPath(); g.ellipse(cx, F.base - F.rimRy + 1, F.rimRx + 3, F.rimRy + 2.5, 0, 0, TAU); g.fill();

  // Basin wall: dressed stone blocks curving round, darker at the sides, moss at the foot.
  g.save();
  g.beginPath(); g.moveTo(cx - F.rimRx, F.rimY); g.ellipse(cx, F.rimY, F.rimRx, F.rimRy, 0, Math.PI, 0, true);
  g.lineTo(cx + F.rimRx, F.base - F.rimRy); g.ellipse(cx, F.base - F.rimRy, F.rimRx, F.rimRy, 0, 0, Math.PI); g.closePath();
  const wall = g.createLinearGradient(cx - F.rimRx, 0, cx + F.rimRx, 0);
  wall.addColorStop(0, '#3a3644'); wall.addColorStop(0.3, '#7a7488'); wall.addColorStop(0.55, '#6a6478'); wall.addColorStop(1, '#2e2a38');
  g.fillStyle = wall; g.fill(); g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 1.2; g.stroke();
  g.clip();
  const wallH = F.base - F.rimRy - F.rimY;
  for (let row = 0; row < 2; row++) {                                                       // block courses
    const y = F.rimY + 2 + row * wallH / 2;
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI * (i + (row ? 0.5 : 0)) / 8, x = cx - Math.cos(a) * F.rimRx;
      const yy = y + Math.sin(a) * F.rimRy;
      limb(g, x, yy, x, yy + wallH / 2, 0.9, 'rgba(20,16,28,.6)');
      limb(g, x + 1, yy + 1, x + 1, yy + wallH / 2 - 1, 0.5, 'rgba(255,255,255,.1)');
    }
    g.strokeStyle = 'rgba(20,16,28,.55)'; g.lineWidth = 0.9;
    g.beginPath(); g.ellipse(cx, y + wallH / 2, F.rimRx, F.rimRy, 0, 0, Math.PI); g.stroke();
  }
  for (let i = 0; i < 40; i++) {                                                            // pits and flecks in the stone
    const a = rnd() * Math.PI, x = cx - Math.cos(a) * F.rimRx * 0.97, y = F.rimY + 3 + Math.sin(a) * F.rimRy + rnd() * (wallH - 4);
    ball(g, x, y, 0.4 + rnd() * 0.6, rnd() < 0.5 ? 'rgba(0,0,0,.3)' : 'rgba(255,255,255,.12)');
  }
  for (let i = 0; i < 26; i++) {                                                            // moss creeping up from the foot
    const a = rnd() * Math.PI, x = cx - Math.cos(a) * F.rimRx * 0.98, y = F.base - F.rimRy + Math.sin(a) * F.rimRy - rnd() * 8;
    g.fillStyle = `rgba(${60 + rnd() * 30},${110 + rnd() * 40},${50},${0.5 + rnd() * 0.3})`;
    g.beginPath(); g.ellipse(x, y, 2 + rnd() * 3, 1 + rnd() * 1.5, 0, 0, TAU); g.fill();
  }
  // Water stains running down from the rim.
  for (const x of [cx - 38, cx - 12, cx + 20, cx + 41]) {
    const y0 = F.rimY + Math.sqrt(Math.max(0, 1 - ((x - cx) / F.rimRx) ** 2)) * F.rimRy;
    const st = g.createLinearGradient(0, y0, 0, y0 + 16); st.addColorStop(0, 'rgba(20,30,40,.35)'); st.addColorStop(1, 'rgba(20,30,40,0)');
    g.fillStyle = st; g.fillRect(x - 2, y0, 4, 16);
  }
  g.restore();
  // A carved band of waves round the wall.
  g.strokeStyle = 'rgba(160,200,230,.35)'; g.lineWidth = 1;
  g.beginPath();
  for (let i = 0; i <= 40; i++) {
    const a = Math.PI * i / 40, x = cx - Math.cos(a) * F.rimRx * 0.99, y = F.rimY + 3 + Math.sin(a) * F.rimRy + Math.sin(i * 1.6) * 0.8;
    i ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.stroke();

  // The rim: a thick lip of pale stone, worn smooth on top.
  g.beginPath(); g.ellipse(cx, F.rimY, F.rimRx, F.rimRy, 0, 0, TAU); g.ellipse(cx, F.rimY + 0.5, F.rimRx - 7, F.rimRy - 3.2, 0, 0, TAU, true);
  const rim = g.createLinearGradient(0, F.rimY - F.rimRy, 0, F.rimY + F.rimRy);
  rim.addColorStop(0, '#5a5468'); rim.addColorStop(0.5, '#9a94a8'); rim.addColorStop(1, '#b4aec0');
  g.fillStyle = rim; g.fill('evenodd'); g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 1; g.stroke();

  // The pool: deep in the middle, lighter toward the near rim.
  g.save(); g.beginPath(); g.ellipse(cx, F.rimY + 0.5, F.rimRx - 7, F.rimRy - 3.2, 0, 0, TAU); g.clip();
  const pool = g.createRadialGradient(cx, F.rimY - 2, 4, cx, F.rimY, F.rimRx);
  pool.addColorStop(0, '#2a8ad0'); pool.addColorStop(0.6, '#1a5a98'); pool.addColorStop(1, '#0e3460');
  g.fillStyle = pool; g.fillRect(cx - F.rimRx, F.rimY - F.rimRy, F.rimRx * 2, F.rimRy * 2);
  g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(cx, F.rimY - F.rimRy + 2.5, F.rimRx - 6, 3.5, 0, 0, TAU); g.fill();   // the far rim's shadow on the water
  for (let i = 0; i < 6; i++) {                                                             // coins tossed in for luck, under the water
    const x = cx - 30 + rnd() * 60, y = F.rimY - 2 + rnd() * 6;
    g.fillStyle = 'rgba(220,180,70,.55)'; g.beginPath(); g.ellipse(x, y, 1.8, 0.8, 0, 0, TAU); g.fill();
  }
  g.restore();

  // Column rising from the pool, ringed and fluted, to the upper bowl.
  const colTop = F.bowlY + 4, colBot = F.rimY + 1;
  const col = g.createLinearGradient(cx - 7, 0, cx + 7, 0);
  col.addColorStop(0, '#4a4458'); col.addColorStop(0.35, '#aaa4b8'); col.addColorStop(1, '#3a3446');
  g.fillStyle = col; g.beginPath(); g.moveTo(cx - 6, colTop); g.lineTo(cx + 6, colTop); g.lineTo(cx + 8, colBot); g.lineTo(cx - 8, colBot); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 1; g.stroke();
  for (const x of [-3, 0, 3]) limb(g, cx + x, colTop + 4, cx + x * 1.25, colBot - 5, 0.6, 'rgba(0,0,0,.25)');   // flutes
  for (const [y, rx] of [[colBot - 3, 10], [colTop + 18, 8], [colTop + 3, 8]]) {             // rings
    g.fillStyle = '#8a849a'; g.beginPath(); g.ellipse(cx, y, rx, 2.4, 0, 0, TAU); g.fill(); g.strokeStyle = 'rgba(0,0,0,.5)'; g.stroke();
    limb(g, cx - rx * 0.6, y - 1, cx + rx * 0.2, y - 1, 0.6, 'rgba(255,255,255,.35)');
  }
  for (const s of [-1, 1]) {                                                                  // carved leaves
    g.fillStyle = 'rgba(90,140,90,.55)';
    g.beginPath(); g.ellipse(cx + s * 3.5, colTop + 11, 2, 4.5, s * 0.5, 0, TAU); g.fill();
  }

  // Upper bowl: a shallow cup on the column.
  g.beginPath(); g.ellipse(cx, F.bowlY, F.bowlRx, F.bowlRy, 0, 0, Math.PI); g.quadraticCurveTo(cx - F.bowlRx * 0.6, F.bowlY + 12, cx - 6, F.bowlY + 13);
  g.lineTo(cx + 6, F.bowlY + 13); g.quadraticCurveTo(cx + F.bowlRx * 0.6, F.bowlY + 12, cx + F.bowlRx, F.bowlY); g.closePath();
  const cup = g.createLinearGradient(cx - F.bowlRx, 0, cx + F.bowlRx, 0);
  cup.addColorStop(0, '#3e384c'); cup.addColorStop(0.35, '#a49eb2'); cup.addColorStop(1, '#342e40');
  g.fillStyle = cup; g.fill(); g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 1; g.stroke();
  for (let i = 1; i < 6; i++) {                                                               // scalloped underside
    const x = cx - F.bowlRx + i * F.bowlRx / 3;
    g.strokeStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.moveTo(x, F.bowlY + 2 + Math.abs(i - 3) * -0.5); g.quadraticCurveTo(x * 0.5 + cx * 0.5, F.bowlY + 9, cx, F.bowlY + 12); g.stroke();
  }
  g.beginPath(); g.ellipse(cx, F.bowlY, F.bowlRx, F.bowlRy, 0, 0, TAU); g.fillStyle = '#b0aabe'; g.fill(); g.stroke();
  g.beginPath(); g.ellipse(cx, F.bowlY + 0.4, F.bowlRx - 3.5, F.bowlRy - 1.8, 0, 0, TAU); g.fillStyle = '#2a7ac0'; g.fill();

  // The spout: a small pedestal and a carved fish's head, pouring upward.
  g.fillStyle = '#8a849a'; g.fillRect(cx - 3, F.spoutY + 4, 6, F.bowlY - F.spoutY - 4);
  g.strokeStyle = 'rgba(0,0,0,.5)'; g.strokeRect(cx - 3, F.spoutY + 4, 6, F.bowlY - F.spoutY - 4);
  g.beginPath(); g.ellipse(cx, F.spoutY + 3, 5, 4, 0, 0, TAU); g.fillStyle = '#9a94a8'; g.fill(); g.stroke();
  ball(g, cx - 2, F.spoutY + 2, 0.9, '#1a1420'); ball(g, cx + 2, F.spoutY + 2, 0.9, '#1a1420');
  g.fillStyle = '#1a1420'; g.beginPath(); g.ellipse(cx, F.spoutY, 1.8, 1, 0, 0, TAU); g.fill();

  // Ripples spreading over the pool and the upper bowl.
  g.save(); g.beginPath(); g.ellipse(cx, F.rimY + 0.5, F.rimRx - 7, F.rimRy - 3.2, 0, 0, TAU); g.clip();
  for (const sx of [-30, 30]) for (let k = 0; k < 3; k++) {
    const p = (f + k / 3) % 1;
    g.strokeStyle = `rgba(200,235,255,${0.55 * (1 - p)})`; g.lineWidth = 0.9;
    g.beginPath(); g.ellipse(cx + sx, F.rimY + 2, 3 + p * 14, 1 + p * 3.5, 0, 0, TAU); g.stroke();
  }
  g.restore();
  for (let k = 0; k < 2; k++) {
    const p = (f + k / 2) % 1;
    g.strokeStyle = `rgba(200,235,255,${0.5 * (1 - p)})`; g.lineWidth = 0.7;
    g.beginPath(); g.ellipse(cx, F.bowlY + 0.4, 2 + p * 16, 0.6 + p * 3, 0, 0, TAU); g.stroke();
  }
}

/** The fountain's moving water and healing light, drawn bright even in the dark. */
function paintFountainGlow(g, w, h, f) {
  const F = FOUNTAIN, cx = F.cx;
  softGlow(g, cx, F.rimY - 6, 62, 'rgba(80,170,255,.28)');
  softGlow(g, cx, F.bowlY - 4, 26, 'rgba(140,220,255,.3)');
  // Sheets of water spilling over the bowl's lip, curving out and down into the pool.
  for (const s of [-1, 1]) {
    const x0 = cx + s * (F.bowlRx - 2), y0 = F.bowlY + 1, x1 = cx + s * 30, y1 = F.rimY + 2;
    const sheet = g.createLinearGradient(0, y0, 0, y1);
    sheet.addColorStop(0, 'rgba(170,225,255,.55)'); sheet.addColorStop(1, 'rgba(170,225,255,.2)');
    g.fillStyle = sheet;
    g.beginPath(); g.moveTo(x0 - s * 4, y0); g.quadraticCurveTo(x0 + s * 6, y0 + 2, x1 + s * 3, y1);
    g.lineTo(x1 - s * 3, y1); g.quadraticCurveTo(x0 + s * 1, y0 + 6, x0 - s * 8, y0 + 1); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(225,245,255,.85)'; g.lineWidth = 0.8; g.setLineDash([4, 5]);     // streaks running down it
    for (const o of [-1.5, 1.5]) {
      g.lineDashOffset = -f * 18 + o * 3;
      g.beginPath(); g.moveTo(x0 + o * s - s * 2, y0 + 0.5); g.quadraticCurveTo(x0 + s * 4 + o, y0 + 3, x1 + o, y1); g.stroke();
    }
    g.setLineDash([]);
    for (let k = 0; k < 4; k++) {                                                         // splash where it lands
      const p = (f * 2 + k / 4) % 1, a = -Math.PI / 2 + (k - 1.5) * 0.5;
      ball(g, x1 + Math.cos(a) * p * 7, y1 + Math.sin(a) * p * 7 + p * p * 8, 0.9 * (1 - p) + 0.3, `rgba(220,245,255,${0.9 * (1 - p)})`);
    }
    softGlow(g, x1, y1, 7, 'rgba(200,240,255,.45)');
  }
  // The jet from the spout: up, then arcing down into the bowl on both sides.
  const jet = g.createLinearGradient(0, F.spoutY - 18, 0, F.spoutY);
  jet.addColorStop(0, 'rgba(220,245,255,.25)'); jet.addColorStop(1, 'rgba(220,245,255,.9)');
  g.strokeStyle = jet; g.lineWidth = 2.4; g.lineCap = 'round';
  g.beginPath(); g.moveTo(cx, F.spoutY - 1); g.lineTo(cx, F.spoutY - 15 - Math.sin(f * TAU) * 1.5); g.stroke();
  g.strokeStyle = 'rgba(200,238,255,.75)'; g.lineWidth = 1.1;
  for (const s of [-1, 1]) {
    g.beginPath(); g.moveTo(cx, F.spoutY - 15); g.quadraticCurveTo(cx + s * 10, F.spoutY - 20, cx + s * 15, F.bowlY - 1); g.stroke();
  }
  for (let k = 0; k < 6; k++) {                                                           // droplets riding the arcs
    const p = (f + k / 6) % 1, s = k % 2 ? 1 : -1, t = p;
    const x = (1 - t) ** 2 * cx + 2 * (1 - t) * t * (cx + s * 10) + t * t * (cx + s * 15);
    const y = (1 - t) ** 2 * (F.spoutY - 15) + 2 * (1 - t) * t * (F.spoutY - 20) + t * t * (F.bowlY - 1);
    ball(g, x, y, 1, 'rgba(240,252,255,.95)');
  }
  // Glints on the pool.
  for (let k = 0; k < 5; k++) {
    const p = (f + k * 0.37) % 1, x = cx - 36 + k * 18 + Math.sin((f + k) * TAU) * 2, y = F.rimY - 1 + (k % 2) * 4;
    const a = Math.sin(p * Math.PI);
    if (a > 0.3) drawStar(g, x, y, 2.4 * a, `rgba(255,255,255,${a})`);
  }
  // Healing motes rising from the water.
  for (let k = 0; k < 7; k++) {
    const p = (f + k / 7) % 1, x = cx - 34 + k * 11 + Math.sin((p * 2 + k * 0.3) * TAU) * 3, y = F.rimY - 2 - p * 70;
    softGlow(g, x, y, 4, `rgba(150,230,255,${0.5 * Math.sin(p * Math.PI)})`);
    ball(g, x, y, 0.9, `rgba(230,250,255,${0.95 * Math.sin(p * Math.PI)})`);
  }
  // A rune ring glowing faintly on the near wall.
  g.fillStyle = 'rgba(140,220,255,.55)';
  for (let i = 0; i < 5; i++) {
    const a = Math.PI * (0.2 + i * 0.15), x = cx - Math.cos(a) * F.rimRx * 0.99, y = F.rimY + 7 + Math.sin(a) * F.rimRy;
    const lit = 0.4 + 0.6 * Math.max(0, Math.cos((f - i / 5) * TAU));
    g.globalAlpha = lit; g.fillRect(x - 0.5, y - 2, 1, 4); g.fillRect(x - 1.6, y - 0.5, 3.2, 1); g.globalAlpha = 1;
  }
}

function paintLadder(g, w, h) {
  const shaft = g.createLinearGradient(0, 0, 0, h);
  shaft.addColorStop(0, 'rgba(255,230,170,.55)'); shaft.addColorStop(1, 'rgba(255,230,170,0)');
  g.fillStyle = shaft; g.beginPath(); g.moveTo(w * 0.3, 0); g.lineTo(w * 0.7, 0); g.lineTo(w, h); g.lineTo(0, h); g.closePath(); g.fill();
  for (const x of [w * 0.36, w * 0.64]) limb(g, x, 0, x, h - 4, 4, '#7a5232');
  for (let y = 12; y < h - 4; y += 14) limb(g, w * 0.36, y, w * 0.64, y, 3, '#9a6a3a');
}

function paintStairs(g, w, h) {
  g.fillStyle = '#4e4759'; g.fillRect(8, 10, w - 16, h - 10);                          // stone frame
  g.fillStyle = '#1a1620';
  g.beginPath(); g.moveTo(24, h); g.lineTo(24, 46); g.arc(w / 2, 46, w / 2 - 24, Math.PI, 0); g.lineTo(w - 24, h); g.closePath(); g.fill();
  for (let i = 0; i < 6; i++) {                                                         // steps going down
    const y = h - 6 - i * 12, inset = 26 + i * 7;
    g.fillStyle = `rgb(${70 - i * 9},${64 - i * 8},${76 - i * 9})`;
    g.fillRect(inset, y, w - inset * 2, 7);
  }
  softGlow(g, w / 2, 40, 26, 'rgba(160,140,255,.45)');
  g.strokeStyle = '#2e2836'; g.lineWidth = 3; g.strokeRect(8, 10, w - 16, h - 10);
}

function paintColoredKey(g, w, h, color) {
  softGlow(g, w / 2, h / 2, 34, color + '88');
  g.save(); g.translate(w / 2, h / 2); g.rotate(-0.5);
  g.strokeStyle = color; g.lineWidth = 5;
  g.beginPath(); g.arc(-14, 0, 8, 0, TAU); g.stroke();
  limb(g, -6, 0, 20, 0, 5, color);
  limb(g, 14, 0, 14, 8, 4, color); limb(g, 19, 0, 19, 7, 4, color);
  g.restore();
}

/** A round bar from (x1,y1) to (x2,y2), shaded across its width so it reads as a cylinder. */
function paintRod(g, x1, y1, x2, y2, width, dark, mid, light) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  g.save();
  g.translate(x1, y1); g.rotate(Math.atan2(y2 - y1, x2 - x1));
  const shade = g.createLinearGradient(0, -width / 2, 0, width / 2);
  shade.addColorStop(0, dark); shade.addColorStop(0.3, light); shade.addColorStop(0.55, mid); shade.addColorStop(1, dark);
  g.fillStyle = shade;
  roundRectPath(g, 0, -width / 2, len, width, width / 2); g.fill();
  g.restore();
}

/**
 * A floor lever: a squat stone plinth topped by a riveted iron quadrant with a slot the handle swings
 * in, and an iron handle with a leather-wrapped grip. Pulled, the handle lies over to the right.
 */
function paintLever(g, w, h, pulled) {
  const cx = w / 2, base = h - 6;
  // shadow on the floor
  g.fillStyle = 'rgba(0,0,0,.45)'; g.beginPath(); g.ellipse(cx, base, 25, 5, 0, 0, TAU); g.fill();

  // stone plinth: a front face and a lighter top, slightly tapered
  const top = base - 16;
  const face = g.createLinearGradient(0, top, 0, base);
  face.addColorStop(0, '#6a6470'); face.addColorStop(1, '#3a3542');
  g.fillStyle = face;
  g.beginPath(); g.moveTo(cx - 19, top); g.lineTo(cx + 19, top); g.lineTo(cx + 21, base); g.lineTo(cx - 21, base); g.closePath(); g.fill();
  g.fillStyle = '#7e7884';
  g.beginPath(); g.moveTo(cx - 19, top); g.lineTo(cx + 19, top); g.lineTo(cx + 15, top - 5); g.lineTo(cx - 15, top - 5); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(20,16,26,.7)'; g.lineWidth = 1;
  g.beginPath(); g.moveTo(cx - 21, base); g.lineTo(cx - 19, top); g.lineTo(cx - 15, top - 5); g.lineTo(cx + 15, top - 5); g.lineTo(cx + 19, top); g.lineTo(cx + 21, base); g.stroke();
  g.beginPath(); g.moveTo(cx - 19, top); g.lineTo(cx + 19, top); g.stroke();
  // wear: mortar line, a chipped corner and a hairline crack
  g.strokeStyle = 'rgba(25,20,30,.5)';
  g.beginPath(); g.moveTo(cx - 20, top + 8); g.lineTo(cx + 20, top + 8); g.moveTo(cx - 3, top + 8); g.lineTo(cx - 3, base); g.stroke();
  g.lineWidth = 0.7; g.beginPath(); g.moveTo(cx + 11, top + 8.5); g.lineTo(cx + 12.5, top + 10.5); g.lineTo(cx + 11.8, top + 12); g.lineTo(cx + 13, base - 1); g.stroke(); g.lineWidth = 1;
  g.fillStyle = '#2e2a36'; g.beginPath(); g.moveTo(cx - 21, base); g.lineTo(cx - 20, base - 4); g.lineTo(cx - 17, base); g.fill();

  // iron quadrant: a half disc standing on the plinth, rim riveted, with the slot the handle rides in
  const pivotY = top - 3, R = 13;
  const iron = g.createLinearGradient(cx - R, 0, cx + R, 0);
  iron.addColorStop(0, '#26262d'); iron.addColorStop(0.45, '#4e4e59'); iron.addColorStop(1, '#24242a');
  g.fillStyle = iron;
  g.beginPath(); g.arc(cx, pivotY, R, Math.PI, 0); g.lineTo(cx + R, pivotY + 2); g.lineTo(cx - R, pivotY + 2); g.closePath(); g.fill();
  g.strokeStyle = '#141318'; g.lineWidth = 1; g.stroke();
  g.strokeStyle = 'rgba(160,160,175,.35)'; g.beginPath(); g.arc(cx, pivotY, R - 1, Math.PI + 0.25, Math.PI * 1.6); g.stroke();   // lit edge
  for (let a = Math.PI + 0.35; a < Math.PI * 2 - 0.2; a += 0.75) {
    const rx = cx + Math.cos(a) * (R - 3), ry = pivotY + Math.sin(a) * (R - 3);
    ball(g, rx, ry, 1.3, '#141318'); ball(g, rx - 0.4, ry - 0.4, 0.6, '#9a9aa8');
  }
  g.strokeStyle = '#0b0a0e'; g.lineWidth = 2.6; g.lineCap = 'round';
  g.beginPath(); g.arc(cx, pivotY, R - 6, Math.PI + 0.55, Math.PI * 2 - 0.55); g.stroke();
  g.lineCap = 'butt';
  g.fillStyle = 'rgba(140,70,35,.4)'; g.beginPath(); g.ellipse(cx + 6, pivotY - 2, 2.5, 1.5, 0.4, 0, TAU); g.fill();   // a rust bloom

  // the handle: iron rod from the pivot, then a wrapped grip and a rounded cap
  const angle = pulled ? 0.7 : -0.7, len = 36;
  const ux = Math.sin(angle), uy = -Math.cos(angle);
  const gripAt = 23, tipX = cx + ux * len, tipY = pivotY + uy * len;
  const gx = cx + ux * gripAt, gy = pivotY + uy * gripAt;
  paintRod(g, cx, pivotY, gx, gy, 5, '#1a1a20', '#55555f', '#a2a2ae');
  paintRod(g, gx, gy, tipX, tipY, 7.5, '#2a160a', '#5c3618', '#906034');
  g.strokeStyle = 'rgba(20,10,4,.65)'; g.lineWidth = 0.9;                                 // the leather wrap
  for (let t = gripAt + 2.4; t < len - 1; t += 2.4) {
    const px = cx + ux * t, py = pivotY + uy * t, nx = -uy * 3.8, ny = ux * 3.8;
    g.beginPath(); g.moveTo(px - nx, py - ny); g.lineTo(px + nx + ux * 1.3, py + ny + uy * 1.3); g.stroke();
  }
  paintRod(g, gx - ux * 1, gy - uy * 1, gx + ux * 1.2, gy + uy * 1.2, 8.5, '#1a1a20', '#4a4a54', '#8a8a96');  // iron ferrule
  ball(g, tipX, tipY, 4, '#24242b'); ball(g, tipX - 1.1, tipY - 1.1, 1.5, '#a2a2ae');     // iron cap
  // the hub the handle turns on
  ball(g, cx, pivotY, 4.4, '#18171d'); ball(g, cx, pivotY, 3, '#4c4c56'); ball(g, cx - 0.9, pivotY - 0.9, 1.1, '#b0b0bc');
}

/**
 * Columns to go with each wall style: related to the floor but not the same. The shaft is wrapped
 * in the style's own material, nudged toward the floor's colour; the trim is a different stone or
 * metal; and each style adds its own detail.
 *   tint  – how far the shaft leans toward the floor colour
 *   trim  – capital and base colour       cap – 'classic' (stepped), 'ornate' (scrolls), 'band', 'none'
 *   bands – iron bands round the shaft     glow – embers at the top    stripe – a painted band
 *   upright – turn the material on its side (wood grain runs up the post)
 */
const PILLAR_STYLES = {
  redBrick:  { tint: 0.3,  trim: [168, 150, 126], cap: 'classic' },
  wood:      { tint: 0.25, trim: [70, 64, 66], cap: 'band', bands: true, upright: true },
  rough:     { tint: 0.4,  trim: [92, 78, 64], cap: 'none', rough: true },
  masonry:   { tint: 0.2,  trim: [176, 172, 168], cap: 'classic' },
  marble:    { tint: 0.15, trim: [200, 176, 120], cap: 'ornate', flutes: true },
  stucco:    { tint: 0.2,  trim: [168, 92, 64], cap: 'classic', stripe: [52, 96, 120] },
  metal:     { tint: 0.15, trim: [118, 64, 34], cap: 'band', bands: true, rivets: true },
  roughLava: { tint: 0.3,  trim: [40, 32, 30], cap: 'none', rough: true, glow: true },
};

/** The material wrapped round a column: the style's wall texture, or a plainer one where that has big features. */
function pillarMaterial(styleId, style, seed) {
  if (styleId === 'wood') return woodFloorTexture(style.color, seed);                       // a post: grain up and down
  if (styleId === 'stucco') return stuccoTexture(style.floorColor, seed);
  return style.make(style.color, seed);
}

function paintStylePillar(g, w, h, styleId) {
  const style = WALL_STYLES[styleId], look = PILLAR_STYLES[styleId] || PILLAR_STYLES.masonry;
  const tex = pillarMaterial(styleId, style, 41 + styleId.length * 5);
  const tint = [0, 1, 2].map(k => lerp(1, style.floorColor[k] / Math.max(1, style.color[k]), look.tint));
  const x0 = look.rough ? 9 : 12, x1 = w - x0, top = 16, bottom = h - 16, sw = x1 - x0;
  const texelsAcross = sw * Math.PI / 2 / (h / 64);                                          // half the round, at the walls' texel size
  const img = g.createImageData(w, h), d = img.data;
  for (let y = top; y < bottom; y++) {
    const wobble = look.rough ? (valueNoise(0, y, 8, 47) - 0.5) * 5 : 0;                  // hewn, not turned
    for (let x = x0; x < x1; x++) {
      const t = (x - x0 + 0.5) / sw * 2 - 1, edge = look.rough ? Math.abs(t) * sw / 2 > sw / 2 - Math.abs(wobble) * (t > 0 ? 1 : 0.6) : false;
      if (edge) continue;
      const angle = Math.asin(clamp(t, -1, 1));
      const a = Math.floor((angle / Math.PI + 0.5) * texelsAcross) & 63, b = Math.floor(y / h * 64) & 63;
      const i = (look.upright ? a * 64 + b : b * 64 + a) * 3;
      let light = 0.28 + 0.9 * Math.max(0, Math.cos(angle + 0.45));                         // lit from the left
      if (look.flutes && Math.abs(Math.sin(angle * 6)) > 0.88) light *= 0.72;
      if (styleId === 'marble' || styleId === 'metal') light += Math.max(0, Math.cos(angle + 0.6)) ** 18 * 0.4;   // a sheen
      let rgb = [0, 1, 2].map(k => tex[i + k] * tint[k] * light);
      if (look.stripe && y > top + 14 && y < top + 22) rgb = look.stripe.map(c => c * light);
      const p = (y * w + x) * 4;
      d[p] = clamp(rgb[0], 0, 255); d[p + 1] = clamp(rgb[1], 0, 255); d[p + 2] = clamp(rgb[2], 0, 255); d[p + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);

  const trimFill = (x, y, ww, hh, k = 1) => {
    const grad = g.createLinearGradient(x, 0, x + ww, 0), c = look.trim;
    grad.addColorStop(0, shade(c, 0.55 * k)); grad.addColorStop(0.35, shade(c, 1.15 * k)); grad.addColorStop(1, shade(c, 0.42 * k));
    g.fillStyle = grad; g.fillRect(x, y, ww, hh);
  };
  if (look.cap === 'classic' || look.cap === 'ornate') {                                     // stepped capital and base
    trimFill(2, 0, w - 4, 9); trimFill(6, 8, w - 12, 8, 0.9);
    trimFill(6, h - 16, w - 12, 7, 0.9); trimFill(2, h - 10, w - 4, 10);
    if (look.cap === 'ornate') for (const s of [-1, 1]) {                                     // scrolls at the corners
      g.strokeStyle = shade(look.trim, 0.5); g.lineWidth = 2;
      g.beginPath(); g.arc(w / 2 + s * (w / 2 - 7), 10, 4, 0, TAU); g.stroke();
    }
  } else if (look.cap === 'band') {
    trimFill(x0 - 2, top - 4, sw + 4, 6); trimFill(x0 - 4, bottom - 2, sw + 8, 10);
  } else {                                                                                   // rough: a few stones heaped at the foot
    for (let i = 0; i < 5; i++) {
      g.fillStyle = shade(look.trim, 0.6 + hash(i, 1, 50) * 0.5);
      g.beginPath(); g.ellipse(6 + i * (w - 12) / 4, h - 6 - hash(i, 2, 50) * 4, 6 + hash(i, 3, 50) * 3, 5, 0, 0, TAU); g.fill();
    }
    if (look.glow) { g.fillStyle = 'rgba(255,110,30,.5)'; g.fillRect(x0, top - 2, sw, 2); }
  }
  if (look.bands) for (const y of [top + 22, bottom - 30]) {                                 // iron bands
    trimFill(x0 - 1, y, sw + 2, 5, 0.9);
    if (look.rivets) for (let x = x0 + 3; x < x1 - 2; x += 5) { g.fillStyle = shade(look.trim, 1.5); g.fillRect(x, y + 2, 1.5, 1.5); }
  }
}

/** How wide a column's sprite is, in sprite pixels (a whole square is SPRITE_PX_PER_CELL across). */
const PILLAR_SPRITE_W = 70;

/** The column sprite for a wall style, built the first time it is seen. */
function pillarSprite(styleId) {
  const key = 'pillar:' + styleId;
  return Ray.sprites[key] || (Ray.sprites[key] = makeSprite(PILLAR_SPRITE_W, SPRITE_PX_PER_CELL, (g, w, h) => paintStylePillar(g, w, h, styleId), 2));
}

function paintKey(g, w, h) {
  softGlow(g, w / 2, h / 2, 34, 'rgba(255,220,120,.55)');
  g.save(); g.translate(w / 2, h / 2); g.rotate(-0.5);
  g.strokeStyle = '#e0b33c'; g.lineWidth = 5;
  g.beginPath(); g.arc(-14, 0, 8, 0, TAU); g.stroke();
  limb(g, -6, 0, 20, 0, 5, '#e0b33c');
  limb(g, 14, 0, 14, 8, 4, '#e0b33c'); limb(g, 19, 0, 19, 7, 4, '#e0b33c');
  g.restore();
}

function paintShrine(g, w, h) {
  softGlow(g, w / 2, h - 70, 56, 'rgba(192,138,255,.5)');
  g.fillStyle = '#4e4759'; g.fillRect(w / 2 - 34, h - 22, 68, 18);                // base step
  g.fillStyle = '#5d5668'; g.fillRect(w / 2 - 24, h - 56, 48, 36);                // altar
  g.strokeStyle = '#2e2836'; g.lineWidth = 2; g.strokeRect(w / 2 - 24, h - 56, 48, 36);
  g.fillStyle = '#6c6578'; g.fillRect(w / 2 - 30, h - 62, 60, 8);
  for (const s of [-1, 1]) { g.fillStyle = '#ffd35a'; g.beginPath(); g.ellipse(w / 2 + s * 22, h - 68, 3, 5, 0, 0, TAU); g.fill(); }   // candles
  ball(g, w / 2, h - 80, 12, '#c08aff');
  ball(g, w / 2 - 4, h - 84, 4, '#f0e0ff');
  g.strokeStyle = 'rgba(220,190,255,.8)'; g.lineWidth = 1.5;
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; g.beginPath(); g.moveTo(w / 2 + Math.cos(a) * 16, h - 80 + Math.sin(a) * 16); g.lineTo(w / 2 + Math.cos(a) * 24, h - 80 + Math.sin(a) * 24); g.stroke(); }
}

function paintMerchant(g, w, h) {
  softGlow(g, w * 0.7, h - 70, 40, 'rgba(255,200,110,.45)');
  // cart of wares
  g.fillStyle = '#6a4424'; g.fillRect(w * 0.48, h - 46, w * 0.44, 26);
  g.strokeStyle = '#3a200c'; g.lineWidth = 2; g.strokeRect(w * 0.48, h - 46, w * 0.44, 26);
  for (const [x, c] of [[0.55, '#e0414a'], [0.64, '#b04ad8'], [0.73, '#e8d9a8'], [0.83, '#5aa8ff']]) ball(g, w * x, h - 52, 5, c);
  for (const x of [0.54, 0.86]) { ball(g, w * x, h - 16, 9, '#3a2416'); ball(g, w * x, h - 16, 3, '#8a5a2c'); }
  limb(g, w * 0.88, h - 46, w * 0.88, h - 90, 2.5, '#5a3a1a');
  ball(g, w * 0.88, h - 92, 5, '#ffd35a');                                            // lantern
  g.save(); g.translate(w * 0.28, h - 6); g.scale(1.8, 1.8); drawFigure(g, LOOKS.merchant); g.restore();
}

function paintTrap(g, w, h) {
  g.fillStyle = 'rgba(0,0,0,.45)'; g.beginPath(); g.ellipse(w / 2, h - 10, w / 2 - 6, 9, 0, 0, TAU); g.fill();
  g.fillStyle = '#5a5262'; g.beginPath(); g.ellipse(w / 2, h - 12, w / 2 - 10, 7, 0, 0, TAU); g.fill();
  for (let i = 0; i < 7; i++) {
    const x = 18 + i * ((w - 36) / 6);
    polygon(g, [[x - 4, h - 12], [x + 4, h - 12], [x, h - 34 - (i % 2) * 6]], '#c8c8d4', '#2a2434', 1);
  }
  softGlow(g, w / 2, h - 20, 30, 'rgba(255,80,80,.3)');
}

function spriteFor(entity) {
  if (entity.kind === 'pillar') return pillarSprite(wallStyleFor(dungeon.depth));
  if (entity.sprite) return entity.sprite;
  const S = Ray.sprites;
  if (entity.kind === 'chest') {
    const kind = entity.vault ? 'vault' : entity.magic ? 'magic' : 'plain', key = 'chest:' + kind;
    return (entity.sprite = S[key] || (S[key] = chestSprite(kind)));
  }
  if (entity.kind === 'fountain') return (entity.sprite = S.fountain);
  if (entity.kind === 'stairs') return (entity.sprite = S.stairs);
  if (entity.kind === 'exit') return (entity.sprite = S.exit);
  if (entity.kind === 'key') return (entity.sprite = S['key:' + entity.color] || (S['key:' + entity.color] = makeSprite(80, 60, (g, w, h) => paintColoredKey(g, w, h, KEY_COLORS[entity.color].color), 4)));
  if (entity.kind === 'lever') return (entity.sprite = entity.pulled ? S.leverPulled : S.lever);
  if (S[entity.kind]) return (entity.sprite = S[entity.kind]);
  // A group of monsters: one sprite per rank, drawn at its own depth (see drawRaySprites).
  const [backTypes, frontTypes] = groupRanks(entity);
  const rank = (types, back) => {
    if (!types.length) return null;
    const big = (entity.boss || entity.elite) && !back, [w, h] = big ? [240, 150] : [220, 120];
    return makeSprite(w, h, g => paintEnemyRank(g, w, h, types, back, !!entity.elite && !back));
  };
  return (entity.sprite = { ranks: [rank(backTypes, true), rank(frontTypes, false)] });
}

function initRaycaster() {
  Ray.canvas = document.createElement('canvas');
  Ray.canvas.width = Ray.w; Ray.canvas.height = Ray.h;
  Ray.ctx = Ray.canvas.getContext('2d');
  Ray.image = Ray.ctx.createImageData(Ray.w, Ray.h);
  Ray.zbuf = new Float32Array(Ray.w);
  // See-through panels (gates, bars, rubble, arches) go on their own layer, drawn between the sprites
  // behind them and the sprites in front; ovz holds, per column, the nearest panel's distance.
  Ray.over = document.createElement('canvas');
  Ray.over.width = Ray.w; Ray.over.height = Ray.h;
  Ray.overCtx = Ray.over.getContext('2d');
  Ray.overImage = Ray.overCtx.createImageData(Ray.w, Ray.h);
  Ray.ovz = new Float32Array(Ray.w);
  Ray.sprites = {
    fountain: makeAnimSprite(FOUNTAIN_FRAMES, 95, 130, 115, paintFountain, 4, paintFountainGlow, 1.6),
    stairs: makeSprite(140, 130, paintStairs, 3),
    exit: makeSprite(70, 150, paintLadder, 4),
    key: makeSprite(80, 60, paintKey, 4),
    lever: makeSprite(60, 64, (g, w, h) => paintLever(g, w, h, false), 4),
    leverPulled: makeSprite(60, 64, (g, w, h) => paintLever(g, w, h, true), 4),
    shrine: makeSprite(120, 130, paintShrine, 4),
    merchant: makeSprite(200, 150, paintMerchant, 3),
    trap: makeSprite(110, 50, paintTrap, 2),
  };
  Ray.ready = true;
}

function renderRaycast(now) {
  if (!Ray.ready) initRaycaster();
  const { w, h, zbuf } = Ray, data = Ray.image.data, grid = dungeon.grid, n = DUNGEON.size;
  const theme = themeById(dungeon.theme), textures = texturesFor(theme, dungeon.depth), [tr, tg, tb] = theme.light;
  const pose = viewPose(now);
  const dirX = Math.cos(pose.a), dirY = Math.sin(pose.a);
  const planeX = -dirY * Ray.fov, planeY = dirX * Ray.fov;
  const flicker = 0.94 + 0.04 * Math.sin(now / 90) + 0.03 * Math.sin(now / 37 + 1.3);
  const half = h / 2;

  // Floor and ceiling, one screen row at a time.
  const rd0x = dirX - planeX, rd0y = dirY - planeY, rd1x = dirX + planeX, rd1y = dirY + planeY;
  // A lava floor moves (its frames loop) and glows by its own light, so it shines out of the dark.
  const frame = textures.floorFrames ? Math.floor(now / 220) % textures.floorFrames.length : -1;
  const floorTex = frame >= 0 ? textures.floorFrames[frame] : textures.floor, glowMap = frame >= 0 ? textures.floorGlow[frame] : null;
  const ceilTex = textures.ceiling;
  for (let y = half; y < h; y++) {
    const rowDist = half / (y - half + 0.5);
    const stepX = rowDist * (rd1x - rd0x) / w, stepY = rowDist * (rd1y - rd0y) / w;
    let fx = pose.x + rowDist * rd0x, fy = pose.y + rowDist * rd0y;
    const L = torchLight(rowDist) * flicker, lr = L * tr, lg = L * tg, lb = L * tb;
    let fi = y * w * 4, ci = (h - 1 - y) * w * 4;
    for (let x = 0; x < w; x++) {
      const t = ((((fy * 64) | 0) & 63) * 64 + (((fx * 64) | 0) & 63)) * 3;
      if (glowMap) {
        const g = glowMap[t / 3] / 255;
        data[fi] = floorTex[t] * Math.max(lr, g); data[fi + 1] = floorTex[t + 1] * Math.max(lg, g * 0.9); data[fi + 2] = floorTex[t + 2] * Math.max(lb, g * 0.8);
      } else { data[fi] = floorTex[t] * lr; data[fi + 1] = floorTex[t + 1] * lg; data[fi + 2] = floorTex[t + 2] * lb; }
      data[fi + 3] = 255;
      data[ci] = ceilTex[t] * lr; data[ci + 1] = ceilTex[t + 1] * lg; data[ci + 2] = ceilTex[t + 2] * lb; data[ci + 3] = 255;
      fi += 4; ci += 4; fx += stepX; fy += stepY;
    }
  }

  // Walls: one DDA ray per screen column. Doors and gates are thin walls through the middle of their
  // square: a ray that misses the door leaf (or slips between gate bars) carries on behind it.
  doorTextures(textures);
  const gapTex = wallGapTextures(textures), over = Ray.overImage.data, ovz = Ray.ovz;
  over.fill(0); ovz.fill(Infinity);
  let anyOverlay = false;
  const doors = dungeon.doors, decorMap = wallDecorMap(dungeon, textures.styleId);
  const torchTick = Math.floor(now / 110);
  for (let x = 0; x < w; x++) {
    const cam = 2 * x / w - 1;
    const rdx = dirX + planeX * cam, rdy = dirY + planeY * cam;
    let mx = Math.floor(pose.x), my = Math.floor(pose.y);
    const ddx = Math.abs(1 / rdx), ddy = Math.abs(1 / rdy);
    const stepX = rdx < 0 ? -1 : 1, stepY = rdy < 0 ? -1 : 1;
    let sdx = rdx < 0 ? (pose.x - mx) * ddx : (mx + 1 - pose.x) * ddx;
    let sdy = rdy < 0 ? (pose.y - my) * ddy : (my + 1 - pose.y) * ddy;
    let side = 0, cell = MAP.WALL, doorHit = null, gateHit = null, cameFrom = doors.get(my * n + mx) || null;
    const panels = [];
    for (let i = 0; i < 80; i++) {
      const prevDoor = doors.get(my * n + mx) || null;
      if (sdx < sdy) { sdx += ddx; mx += stepX; side = 0; } else { sdy += ddy; my += stepY; side = 1; }
      if (mx < 0 || my < 0 || mx >= n || my >= n) { cell = MAP.WALL; break; }
      cameFrom = prevDoor;
      cell = grid[my][mx];
      const door = doors.get(my * n + mx);
      if (door) {
        const hit = doorCrossing(door, pose.x, pose.y, rdx, rdy, mx, my);
        if (hit) {
          if (door.kind === 'gate') { if (!gateHit && door.open < 0.999) gateHit = { ...hit, door }; }
          else {
            const o = door.open || 0, f = hit.frac;
            if (f < 0.5 * (1 - o) || f > 0.5 + 0.5 * o) { doorHit = { ...hit, door, u: f < 0.5 ? f + 0.5 * o : f - 0.5 * o }; break; }
          }
        }
        continue;                                                       // the rest of a door's square is open
      }
      if (cell === MAP.PILLAR && panels.length < 4) {                   // bars, rubble or an arch across the gap
        const gap = wallGapAt(dungeon, mx, my), hit = gap && doorCrossing(gap, pose.x, pose.y, rdx, rdy, mx, my);
        if (hit) panels.push({ t: hit.t, frac: hit.frac, tex: gapTex[gap.kind], shade: gap.axis === 'x' ? 1 : 0.72, lift: 0 });
      }
      if (cell !== MAP.FLOOR && cell !== MAP.PILLAR) break;           // columns are drawn as sprites
    }

    let perp, tx, tex, shade, glow = null;
    if (doorHit) {
      perp = Math.max(0.0001, doorHit.t);
      tx = clamp((doorHit.u * 64) | 0, 0, 63);
      const d = doorHit.door;
      tex = d.kind === 'key' ? (textures.splitLocks[d.color] || (textures.splitLocks[d.color] = splitLockedTexture(hexRgb(KEY_COLORS[d.color || 'gold'].color)))) : textures.split;
      shade = d.axis === 'x' ? 1 : 0.72;
    } else {
      perp = Math.max(0.0001, side === 0 ? sdx - ddx : sdy - ddy);
      let wallX = side === 0 ? pose.y + perp * rdy : pose.x + perp * rdx;
      wallX -= Math.floor(wallX);
      tx = (wallX * 64) | 0;
      if ((side === 0 && rdx > 0) || (side === 1 && rdy < 0)) tx = 63 - tx;
      // the side walls of a doorway show the groove the door slides in
      const jamb = cameFrom && ((cameFrom.axis === 'x' && side === 1) || (cameFrom.axis === 'y' && side === 0));
      tex = jamb ? textures.jamb : cell === MAP.LOCKED ? lockTexture(textures, mx, my) : textures[cell] || textures[MAP.WALL];
      shade = side ? 0.72 : 1;
      // the face the ray struck: 0 north, 1 east, 2 south, 3 west
      const decor = !jamb && mx >= 0 && my >= 0 && mx < n && my < n && decorMap.get((my * n + mx) * 4 + (side === 0 ? (stepX > 0 ? 3 : 1) : (stepY > 0 ? 0 : 2)));
      if (decor) {
        const frames = WALL_DECOR[decor.id].frames || 1;
        const d = decoratedTexture(textures, cell, decor, (torchTick + decor.phase) % frames, true);
        tex = d.tex; glow = d.glow;
      }
    }
    zbuf[x] = perp;

    const lineH = h / perp, top = half - lineH / 2;
    const step = 64 / lineH;
    const y0 = Math.max(0, Math.floor(top)), y1 = Math.min(h, Math.ceil(top + lineH));
    let texPos = (y0 - top) * step;
    const L = torchLight(perp) * flicker * shade, lr = L * tr, lg = L * tg, lb = L * tb;
    if (glow) {
      // a lit torch, candle or rune shines by its own light, so it shows from far down a dark corridor
      for (let y = y0; y < y1; y++) {
        const p = (((texPos | 0) & 63) * 64) + tx, t = p * 3, i = (y * w + x) * 4, gv = glow[p] * flicker / 255;
        data[i] = tex[t] * Math.max(lr, gv); data[i + 1] = tex[t + 1] * Math.max(lg, gv * 0.92); data[i + 2] = tex[t + 2] * Math.max(lb, gv * 0.85); data[i + 3] = 255;
        texPos += step;
      }
    } else for (let y = y0; y < y1; y++) {
      const t = ((((texPos | 0) & 63) * 64) + tx) * 3, i = (y * w + x) * 4;
      data[i] = tex[t] * lr; data[i + 1] = tex[t + 1] * lg; data[i + 2] = tex[t + 2] * lb; data[i + 3] = 255;
      texPos += step;
    }

    // Panels in front of the wall (a gate lifted by how far it has opened), far to near, on the overlay layer.
    if (gateHit) panels.push({ t: gateHit.t, frac: gateHit.frac, tex: textures.gate, shade: gateHit.door.axis === 'x' ? 1 : 0.72, lift: gateHit.door.open || 0 });
    if (panels.length > 1) panels.sort((a, b) => b.t - a.t);
    for (const p of panels) {
      if (p.t >= perp) continue;
      const pt = p.tex, lift = p.lift;
      const pH = h / p.t, pTop = half - pH / 2, px = clamp((p.frac * 64) | 0, 0, 63);
      const visible = pH * (1 - lift);                                 // the part still below the ceiling
      const py0 = Math.max(0, Math.floor(pTop)), py1 = Math.min(h, Math.ceil(pTop + visible));
      const PL = torchLight(p.t) * flicker * p.shade;
      for (let y = py0; y < py1; y++) {
        const v = (y - pTop) / pH + lift;                              // lifting slides a gate's bars upward
        const t = (((((v * 64) | 0) & 63) * 64) + px) * 3;
        if (isClear(pt, t)) continue;
        const i = (y * w + x) * 4;
        over[i] = pt[t] * PL * tr; over[i + 1] = pt[t + 1] * PL * tg; over[i + 2] = pt[t + 2] * PL * tb; over[i + 3] = 255;
      }
      ovz[x] = p.t; anyOverlay = true;
    }
  }
  Ray.ctx.putImageData(Ray.image, 0, 0);

  drawRaySprites(pose, dirX, dirY, planeX, planeY, flicker, now, anyOverlay, decorMap.torches, torchTick);
}

function drawRaySprites(pose, dirX, dirY, planeX, planeY, flicker, now, anyOverlay = false, torches = [], torchTick = 0) {
  const { w, h, zbuf, ovz } = Ray, g = Ray.ctx;
  const invDet = 1 / (planeX * dirY - dirX * planeY);
  const visible = [];
  for (const entity of [...dungeon.entities, ...dungeon.pillars.filter(p => p.kind === 'pillar')]) {
    if (entity.hidden) continue;
    const cx = entity.rx + 0.5 - pose.x, cy = entity.ry + 0.5 - pose.y;
    if (cx * cx + cy * cy > 200) continue;
    const sprite = spriteFrame(spriteFor(entity), now, entity);
    // A group stands in two ranks: the back one a little beyond the tile's middle, the front one a little before it.
    const parts = sprite.ranks ? sprite.ranks.map((s, i) => [s, i === 0 ? RANK_OFFSET : -RANK_OFFSET]).filter(([s]) => s) : [[sprite, 0]];
    for (const [part, shift] of parts) {
      const sx = cx + dirX * shift, sy = cy + dirY * shift;
      const depth = invDet * (-planeY * sx + planeX * sy);
      if (depth < 0.2) continue;
      visible.push({ entity, sprite: part, depth, across: invDet * (dirY * sx - dirX * sy) });
    }
  }
  // Wall torches stand a little out from their walls, so they keep their shape seen from the side.
  const torchArt = torches.length ? torchSprites() : null;
  for (const t of torches) {
    const sx = t.wx - pose.x, sy = t.wy - pose.y;
    if (sx * sx + sy * sy > 200) continue;
    const depth = invDet * (-planeY * sx + planeX * sy);
    if (depth < 0.2) continue;
    visible.push({ entity: t, sprite: torchArt[(torchTick + t.phase) % 3], depth, across: invDet * (dirY * sx - dirX * sy) });
  }
  visible.sort((a, b) => b.depth - a.depth);                        // far to near (stable: stairs before boss)

  // Sprites behind a see-through panel first, then the panels, then the sprites in front of them.
  const pass = behind => {
    for (const { entity, sprite, depth, across } of visible) {
      const screenX = (w / 2) * (1 + across / depth), cellH = h / depth;
      const sh = cellH * sprite.height, sw = sh * sprite.aspect;
      const bob = entity.kind === 'enemies' ? Math.sin(now / 300 + entity.x * 2) * cellH * 0.012 : 0;
      const top = sprite.mount != null ? h / 2 - cellH / 2 + cellH * sprite.mount : h / 2 + cellH / 2 - sh + bob, left = screenX - sw / 2;
      const img = sprite.levels[clamp(Math.round(torchLight(depth) * flicker * 8), 0, 8)];
      const x0 = Math.max(0, Math.floor(left)), x1 = Math.min(w, Math.ceil(left + sw));
      const srcW = Math.max(1, img.width / sw);
      for (let x = x0; x < x1; x++) {
        if (depth >= zbuf[x] || (depth >= ovz[x]) !== behind) continue;
        g.drawImage(img, (x - left) / sw * img.width, 0, srcW, img.height, x, top, 1, sh);
      }
    }
  };
  if (anyOverlay) {
    pass(true);
    Ray.overCtx.putImageData(Ray.overImage, 0, 0);
    g.drawImage(Ray.over, 0, 0);
  }
  pass(false);
}
