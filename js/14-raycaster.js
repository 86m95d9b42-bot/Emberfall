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

function brickTexture(base, seed, moss = 0) {
  return makeTexture((x, y) => {
    const row = y >> 4, offset = row & 1 ? 16 : 0;
    const bx = (x + offset) & 31, by = y & 15, id = ((x + offset) >> 5) + row * 5;
    const grain = hash(x, y, seed) * 0.16 - 0.08;
    if (by < 2 || bx < 2) return base.map(c => c * (0.32 + grain));            // mortar
    let v = 0.8 + hash(id, row, seed) * 0.32 + grain;
    if (by === 2 || bx === 2) v *= 1.12;                                        // lit top edge
    if (by >= 14 || bx >= 30) v *= 0.8;                                         // shadowed bottom edge
    let col = base.map(c => c * v);
    if (moss && valueNoise(x, y, 8, seed + 5) + (y / 64) * 0.25 > 0.78 - moss * 0.2) {
      col = [col[0] * 0.45 + 30, col[1] * 0.45 + 62, col[2] * 0.45 + 22];
    }
    return col;
  });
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

function ceilingTexture() {
  return makeTexture((x, y) => {
    const grain = hash(x, y, 91) * 0.2;
    if ((y & 31) < 5) return [46 + grain * 40, 32 + grain * 30, 22 + grain * 20];   // wooden beams
    const v = 0.65 + valueNoise(x, y, 8, 92) * 0.45 + grain;
    return [34 * v, 30 * v, 40 * v];
  });
}

/** Rough cave rock: blotchy noise with dark seams. */
function rockTexture(base, seed, glow = false) {
  return makeTexture((x, y) => {
    const n = valueNoise(x, y, 16, seed) * 0.55 + valueNoise(x, y, 8, seed + 1) * 0.3 + valueNoise(x, y, 4, seed + 4) * 0.15 + hash(x, y, seed) * 0.1;
    const ridge = Math.abs(valueNoise(x, y, 16, seed + 2) - valueNoise(x, y, 16, seed + 3));   // thin, wandering cracks
    let v = 0.5 + n * 0.65;
    if (ridge < 0.025) {
      if (glow) return [230 + n * 25, 90 + n * 70, 20];                                          // lava veins
      v *= 0.55;
    }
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

/** Wall, floor and ceiling textures for a theme, built the first time it's seen. */
function texturesFor(theme) {
  Ray.themeTextures = Ray.themeTextures || {};
  if (Ray.themeTextures[theme.id]) return Ray.themeTextures[theme.id];
  const c = theme.wallColor, seed = theme.id.length * 13;
  const wall = theme.wall === 'rock' ? rockTexture(c, seed) : theme.wall === 'basalt' ? rockTexture(c, seed, true) : brickTexture(c, seed);
  const set = {
    [MAP.WALL]: wall,
    [MAP.MOSSY]: theme.wall === 'brick' ? brickTexture(c.map(v => v * 0.93), seed + 12, 1) : rockTexture(c.map(v => v * 0.9), seed + 12),
    [MAP.DARK]: theme.wall === 'brick' ? brickTexture(c.map(v => v * 0.66), seed + 26) : rockTexture(c.map(v => v * 0.66), seed + 26, theme.wall === 'basalt'),
    [MAP.LOCKED]: doorTexture(),
    [MAP.DOOR]: woodDoorTexture(),
    [MAP.GATE]: gateTexture(),
    [MAP.SECRET]: secretTexture(wall),
    floor: themedFloorTexture(theme.floor, theme.floorColor),
    ceiling: theme.ceiling === 'beams' ? ceilingTexture() : rockCeilingTexture(c),
  };
  return (Ray.themeTextures[theme.id] = set);
}

/** A sprite pre-rendered at nine brightness levels, so distant things fade into the dark. */
function makeSprite(width, height, paint, minLevel = 0) {
  const base = document.createElement('canvas');
  base.width = width; base.height = height;
  paint(base.getContext('2d'), width, height);
  const levels = [];
  for (let k = 0; k <= 8; k++) {
    const c = document.createElement('canvas');
    c.width = width; c.height = height;
    const g = c.getContext('2d');
    g.drawImage(base, 0, 0);
    const brightness = Math.max(k, minLevel) / 8;
    if (brightness < 1) {
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = `rgba(8,5,12,${1 - brightness})`;
      g.fillRect(0, 0, width, height);
    }
    levels.push(c);
  }
  return { levels, aspect: width / height, height: height / SPRITE_PX_PER_CELL };
}

function paintEnemyGroup(g, w, h, group) {
  const shown = group.boss ? [group.bossType || 'ogre', ...group.enemies.slice(0, 2)] : group.enemies.slice(0, 3);
  const slots = group.boss ? [[0.5, -1], [0.17, 1], [0.83, -1]]
    : shown.length === 1 ? [[0.5, -1]]
    : shown.length === 2 ? [[0.33, 1], [0.67, -1]]
    : [[0.18, 1], [0.5, -1], [0.82, -1]];
  // Draw the sides first so the middle figure stands in front.
  const order = shown.map((_, i) => i).sort((a, b) => Math.abs(slots[b][0] - 0.5) - Math.abs(slots[a][0] - 0.5));
  for (const i of order) {
    const type = shown[i], size = 1.67 * (UNIT_TYPES[type].size || 1);
    const x = slots[i][0] * w, facing = slots[i][1];
    g.fillStyle = 'rgba(0,0,0,.35)';
    g.beginPath(); g.ellipse(x, h - 4, 13 * size, 4 * size, 0, 0, TAU); g.fill();
    g.save(); g.translate(x, h - 4); g.scale(size * facing, size); drawFigure(g, LOOKS[type]); g.restore();
  }
}

function softGlow(g, x, y, radius, color) {
  const grad = g.createRadialGradient(x, y, 1, x, y, radius);
  grad.addColorStop(0, color); grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad; g.beginPath(); g.arc(x, y, radius, 0, TAU); g.fill();
}

function paintChest(g, w, h) {
  softGlow(g, w / 2, h - 30, 34, 'rgba(255,210,90,.35)');
  roundRectPath(g, 12, 28, w - 24, h - 32, 4); g.fillStyle = '#7a4a22'; g.fill();
  g.strokeStyle = '#3a200c'; g.lineWidth = 2; g.stroke();
  g.fillStyle = '#8f5a2a'; g.beginPath(); g.moveTo(12, 30); g.quadraticCurveTo(w / 2, 4, w - 12, 30); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#e0b33c';
  g.fillRect(24, 14, 6, h - 18); g.fillRect(w - 30, 14, 6, h - 18); g.fillRect(12, 28, w - 24, 4);
  g.fillRect(w / 2 - 5, 30, 10, 12);
  g.fillStyle = '#3a200c'; g.fillRect(w / 2 - 1.5, 34, 3, 5);
}

function paintFountain(g, w, h) {
  softGlow(g, w / 2, h * 0.45, 60, 'rgba(90,180,255,.35)');
  g.fillStyle = '#5d5668'; g.beginPath(); g.ellipse(w / 2, h - 18, 52, 14, 0, 0, TAU); g.fill();
  g.fillStyle = '#4a4455'; g.fillRect(w / 2 - 52, h - 30, 104, 12);
  g.fillStyle = '#6c6578'; g.beginPath(); g.ellipse(w / 2, h - 30, 52, 14, 0, 0, TAU); g.fill();
  g.fillStyle = '#3aa0e8'; g.beginPath(); g.ellipse(w / 2, h - 30, 44, 10, 0, 0, TAU); g.fill();
  g.fillStyle = '#5d5668'; g.fillRect(w / 2 - 6, h - 72, 12, 42);
  g.fillStyle = '#6c6578'; g.beginPath(); g.ellipse(w / 2, h - 72, 20, 6, 0, 0, TAU); g.fill();
  g.strokeStyle = 'rgba(150,215,255,.85)'; g.lineWidth = 3;
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(w / 2, h - 80); g.quadraticCurveTo(w / 2 + s * 30, h - 100, w / 2 + s * 36, h - 34); g.stroke(); }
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

function paintLever(g, w, h, pulled) {
  g.fillStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.ellipse(w / 2, h - 8, 30, 7, 0, 0, TAU); g.fill();
  g.fillStyle = '#4e4759'; g.fillRect(w / 2 - 20, h - 22, 40, 16);                     // stone base
  g.strokeStyle = '#2a2434'; g.lineWidth = 2; g.strokeRect(w / 2 - 20, h - 22, 40, 16);
  g.fillStyle = '#3a3a44'; g.fillRect(w / 2 - 12, h - 30, 24, 10);                     // iron housing
  const angle = pulled ? 0.9 : -0.9, len = 52;
  const tipX = w / 2 + Math.sin(angle) * len, tipY = h - 26 - Math.cos(angle) * len;
  limb(g, w / 2, h - 26, tipX, tipY, 5, '#6a6a78');
  ball(g, tipX, tipY, 7, pulled ? '#7dff9a' : '#ffb44a');
  if (!pulled) softGlow(g, tipX, tipY, 20, 'rgba(255,180,74,.45)');
}

function paintPillar(g, w, h) {
  const shaft = g.createLinearGradient(8, 0, w - 8, 0);
  shaft.addColorStop(0, '#3e3848'); shaft.addColorStop(0.35, '#8a8296'); shaft.addColorStop(0.6, '#6a6478'); shaft.addColorStop(1, '#2e2a36');
  g.fillStyle = shaft; g.fillRect(12, 16, w - 24, h - 32);
  g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 1;
  for (let x = 18; x < w - 14; x += 7) { g.beginPath(); g.moveTo(x, 18); g.lineTo(x, h - 18); g.stroke(); }   // fluting
  for (const [y, hh] of [[0, 10], [8, 8], [h - 16, 8], [h - 10, 10]]) {                                   // capital and base
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#4a4456'); grad.addColorStop(0.4, '#9a92a6'); grad.addColorStop(1, '#3a3444');
    g.fillStyle = grad; g.fillRect(y === 8 || y === h - 16 ? 6 : 2, y, y === 8 || y === h - 16 ? w - 12 : w - 4, hh);
  }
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
  if (entity.sprite) return entity.sprite;
  const S = Ray.sprites;
  if (entity.kind === 'chest') return (entity.sprite = S.chest);
  if (entity.kind === 'fountain') return (entity.sprite = S.fountain);
  if (entity.kind === 'stairs') return (entity.sprite = S.stairs);
  if (entity.kind === 'exit') return (entity.sprite = S.exit);
  if (entity.kind === 'key') return (entity.sprite = S['key:' + entity.color] || (S['key:' + entity.color] = makeSprite(80, 60, (g, w, h) => paintColoredKey(g, w, h, KEY_COLORS[entity.color].color), 4)));
  if (entity.kind === 'lever') return (entity.sprite = entity.pulled ? S.leverPulled : S.lever);
  if (S[entity.kind]) return (entity.sprite = S[entity.kind]);
  const [w, h] = entity.boss ? [240, 150] : [220, 120];
  return (entity.sprite = makeSprite(w, h, (g) => paintEnemyGroup(g, w, h, entity)));
}

function initRaycaster() {
  Ray.canvas = document.createElement('canvas');
  Ray.canvas.width = Ray.w; Ray.canvas.height = Ray.h;
  Ray.ctx = Ray.canvas.getContext('2d');
  Ray.image = Ray.ctx.createImageData(Ray.w, Ray.h);
  Ray.zbuf = new Float32Array(Ray.w);
  Ray.sprites = {
    chest: makeSprite(90, 64, paintChest, 2),
    fountain: makeSprite(130, 120, paintFountain, 4),
    stairs: makeSprite(140, 130, paintStairs, 3),
    exit: makeSprite(70, 150, paintLadder, 4),
    key: makeSprite(80, 60, paintKey, 4),
    lever: makeSprite(90, 90, (g, w, h) => paintLever(g, w, h, false), 4),
    leverPulled: makeSprite(90, 90, (g, w, h) => paintLever(g, w, h, true), 4),
    pillar: makeSprite(46, SPRITE_PX_PER_CELL, paintPillar, 2),
    shrine: makeSprite(120, 130, paintShrine, 4),
    merchant: makeSprite(200, 150, paintMerchant, 3),
    trap: makeSprite(110, 50, paintTrap, 2),
  };
  Ray.ready = true;
}

function renderRaycast(now) {
  if (!Ray.ready) initRaycaster();
  const { w, h, zbuf } = Ray, data = Ray.image.data, grid = dungeon.grid, n = DUNGEON.size;
  const theme = themeById(dungeon.theme), textures = texturesFor(theme), [tr, tg, tb] = theme.light;
  const pose = viewPose(now);
  const dirX = Math.cos(pose.a), dirY = Math.sin(pose.a);
  const planeX = -dirY * Ray.fov, planeY = dirX * Ray.fov;
  const flicker = 0.94 + 0.04 * Math.sin(now / 90) + 0.03 * Math.sin(now / 37 + 1.3);
  const half = h / 2;

  // Floor and ceiling, one screen row at a time.
  const rd0x = dirX - planeX, rd0y = dirY - planeY, rd1x = dirX + planeX, rd1y = dirY + planeY;
  const floorTex = textures.floor, ceilTex = textures.ceiling;
  for (let y = half; y < h; y++) {
    const rowDist = half / (y - half + 0.5);
    const stepX = rowDist * (rd1x - rd0x) / w, stepY = rowDist * (rd1y - rd0y) / w;
    let fx = pose.x + rowDist * rd0x, fy = pose.y + rowDist * rd0y;
    const L = torchLight(rowDist) * flicker, lr = L * tr, lg = L * tg, lb = L * tb;
    let fi = y * w * 4, ci = (h - 1 - y) * w * 4;
    for (let x = 0; x < w; x++) {
      const t = ((((fy * 64) | 0) & 63) * 64 + (((fx * 64) | 0) & 63)) * 3;
      data[fi] = floorTex[t] * lr; data[fi + 1] = floorTex[t + 1] * lg; data[fi + 2] = floorTex[t + 2] * lb; data[fi + 3] = 255;
      data[ci] = ceilTex[t] * lr; data[ci + 1] = ceilTex[t + 1] * lg; data[ci + 2] = ceilTex[t + 2] * lb; data[ci + 3] = 255;
      fi += 4; ci += 4; fx += stepX; fy += stepY;
    }
  }

  // Walls: one DDA ray per screen column. Doors and gates are thin walls through the middle of their
  // square: a ray that misses the door leaf (or slips between gate bars) carries on behind it.
  doorTextures(textures);
  const doors = dungeon.doors;
  for (let x = 0; x < w; x++) {
    const cam = 2 * x / w - 1;
    const rdx = dirX + planeX * cam, rdy = dirY + planeY * cam;
    let mx = Math.floor(pose.x), my = Math.floor(pose.y);
    const ddx = Math.abs(1 / rdx), ddy = Math.abs(1 / rdy);
    const stepX = rdx < 0 ? -1 : 1, stepY = rdy < 0 ? -1 : 1;
    let sdx = rdx < 0 ? (pose.x - mx) * ddx : (mx + 1 - pose.x) * ddx;
    let sdy = rdy < 0 ? (pose.y - my) * ddy : (my + 1 - pose.y) * ddy;
    let side = 0, cell = MAP.WALL, doorHit = null, gateHit = null, cameFrom = doors.get(my * n + mx) || null;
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
      if (cell !== MAP.FLOOR && cell !== MAP.PILLAR) break;           // pillars are drawn as sprites
    }

    let perp, tx, tex, shade;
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
    }
    zbuf[x] = perp;

    const lineH = h / perp, top = half - lineH / 2;
    const step = 64 / lineH;
    const y0 = Math.max(0, Math.floor(top)), y1 = Math.min(h, Math.ceil(top + lineH));
    let texPos = (y0 - top) * step;
    const L = torchLight(perp) * flicker * shade, lr = L * tr, lg = L * tg, lb = L * tb;
    for (let y = y0; y < y1; y++) {
      const t = ((((texPos | 0) & 63) * 64) + tx) * 3, i = (y * w + x) * 4;
      data[i] = tex[t] * lr; data[i + 1] = tex[t + 1] * lg; data[i + 2] = tex[t + 2] * lb; data[i + 3] = 255;
      texPos += step;
    }

    // A gate in front: draw its bars over whatever is behind, lifted by how far it has opened.
    if (gateHit && gateHit.t < perp) {
      const g = gateHit, gt = textures.gate, lift = g.door.open || 0;
      const gH = h / g.t, gTop = half - gH / 2, gx = clamp((g.frac * 64) | 0, 0, 63);
      const visible = gH * (1 - lift);                                 // the part still below the ceiling
      const gy0 = Math.max(0, Math.floor(gTop)), gy1 = Math.min(h, Math.ceil(gTop + visible));
      const GL = torchLight(g.t) * flicker * (g.door.axis === 'x' ? 1 : 0.72);
      for (let y = gy0; y < gy1; y++) {
        const v = (y - gTop) / gH + lift;                              // lifting slides the bars upward
        const t = ((((v * 64) | 0) & 63) * 64 + gx) * 3;
        if (isClear(gt, t)) continue;
        const i = (y * w + x) * 4;
        data[i] = gt[t] * GL * tr; data[i + 1] = gt[t + 1] * GL * tg; data[i + 2] = gt[t + 2] * GL * tb;
      }
    }
  }
  Ray.ctx.putImageData(Ray.image, 0, 0);

  drawRaySprites(pose, dirX, dirY, planeX, planeY, flicker, now);
}

function drawRaySprites(pose, dirX, dirY, planeX, planeY, flicker, now) {
  const { w, h, zbuf } = Ray, g = Ray.ctx;
  const invDet = 1 / (planeX * dirY - dirX * planeY);
  const visible = [];
  for (const entity of [...dungeon.entities, ...dungeon.pillars]) {
    if (entity.hidden) continue;
    const sx = entity.rx + 0.5 - pose.x, sy = entity.ry + 0.5 - pose.y;
    if (sx * sx + sy * sy > 200) continue;
    const depth = invDet * (-planeY * sx + planeX * sy);
    if (depth < 0.2) continue;
    visible.push({ entity, depth, across: invDet * (dirY * sx - dirX * sy) });
  }
  visible.sort((a, b) => b.depth - a.depth);                        // far to near (stable: stairs before boss)

  for (const { entity, depth, across } of visible) {
    const sprite = spriteFor(entity);
    const screenX = (w / 2) * (1 + across / depth), cellH = h / depth;
    const sh = cellH * sprite.height, sw = sh * sprite.aspect;
    const bob = entity.kind === 'enemies' ? Math.sin(now / 300 + entity.x * 2) * cellH * 0.012 : 0;
    const top = h / 2 + cellH / 2 - sh + bob, left = screenX - sw / 2;
    const img = sprite.levels[clamp(Math.round(torchLight(depth) * flicker * 8), 0, 8)];
    const x0 = Math.max(0, Math.floor(left)), x1 = Math.min(w, Math.ceil(left + sw));
    const srcW = Math.max(1, img.width / sw);
    for (let x = x0; x < x1; x++) {
      if (depth >= zbuf[x]) continue;
      g.drawImage(img, (x - left) / sw * img.width, 0, srcW, img.height, x, top, 1, sh);
    }
  }
}
