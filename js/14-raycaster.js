'use strict';
/* =========================================================================
   14. RAYCASTER
   Classic grid raycasting at low resolution: textured walls (DDA), floor and
   ceiling casting, torch light falloff, and billboard sprites clipped against
   a depth buffer. Enemy sprites are drawn with the same figures as combat.
   ========================================================================= */

const Ray = { w: 352, h: 264, fov: 0.66, ready: false };
const NEAR_DETAIL = 2.6, NEAR_WALL_PX = 90;   // closer than this (squares away / px tall) surfaces use their detailed twins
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
    textures.gate = panelTexture(null, 704, paintPortcullis);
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

/* ---- the see-through panels, painted in fine detail ----
   Each is painted at HI_RES on a canvas: what is left transparent becomes CLEAR (you see what lies
   beyond). The panel used up close is that fine one; further off a half-size copy is used, so thin
   bars don't shimmer. Built once per floor style, from the floor's own wall stone. */

/** The floor's wall stone as a HI_RES canvas, to paint the panels over. */
function wallCanvas(wall) {
  const R = HI_RES, src = wall.hi || wall, ss = wall.hi ? HI_RES : 64, k = R / ss;
  const c = document.createElement('canvas'); c.width = c.height = R;
  const g = c.getContext('2d'), img = g.createImageData(R, R);
  for (let y = 0; y < R; y++) for (let x = 0; x < R; x++) {
    const s = (((y / k) | 0) * ss + ((x / k) | 0)) * 3, i = (y * R + x) * 4;
    img.data[i] = src[s]; img.data[i + 1] = src[s + 1]; img.data[i + 2] = src[s + 2]; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

/**
 * Paint a panel with paint(g, R, info) and turn it into a texture: the 64 px one (with .size) whose .hi
 * is the fine one. Pixels painted less than half opaque are CLEAR. info: { wall (a canvas), avg, rnd }.
 */
function panelTexture(wall, seed, paint) {
  const R = HI_RES, c = document.createElement('canvas'); c.width = c.height = R;
  const g = c.getContext('2d');
  paint(g, R, { wall: wall && wallCanvas(wall), avg: wall ? averageRgb(wall) : [90, 86, 96], rnd: seededRandom(seed) });
  const px = g.getImageData(0, 0, R, R).data, hi = new Uint8Array(R * R * 3);
  const put = (tex, p, r, gg, b) => {                                           // never the exact CLEAR colour by accident
    if (r === 255 && gg === 0 && b === 255) b = 254;
    tex[p * 3] = r; tex[p * 3 + 1] = gg; tex[p * 3 + 2] = b;
  };
  for (let p = 0; p < R * R; p++) {
    if (px[p * 4 + 3] < 128) { hi[p * 3] = CLEAR[0]; hi[p * 3 + 1] = CLEAR[1]; hi[p * 3 + 2] = CLEAR[2]; }
    else put(hi, p, px[p * 4], px[p * 4 + 1], px[p * 4 + 2]);
  }
  const L = R / 2, lo = new Uint8Array(L * L * 3);                               // half size: a texel is solid if most of its four are
  for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) {
    let n = 0, r = 0, gg = 0, b = 0;
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const t = ((y * 2 + dy) * R + x * 2 + dx) * 3;
      if (isClear(hi, t)) continue;
      n++; r += hi[t]; gg += hi[t + 1]; b += hi[t + 2];
    }
    const p = y * L + x;
    if (n >= 2) put(lo, p, r / n, gg / n, b / n); else { lo[p * 3] = CLEAR[0]; lo[p * 3 + 1] = CLEAR[1]; lo[p * 3 + 2] = CLEAR[2]; }
  }
  hi.size = R; lo.size = L; lo.hi = hi;
  return lo;
}

/** A dressed stone block: a face lit from the upper left, chipped corners, a dark joint around it. */
function dressedBlock(g, x, y, w, h, tone, rnd, info) {
  const base = mixRgb(info.avg, [150, 144, 150], 0.3), grad = g.createLinearGradient(x, y, x + w * 0.6, y + h);
  grad.addColorStop(0, css(scaleRgb(base, tone * 1.25))); grad.addColorStop(0.5, css(scaleRgb(base, tone))); grad.addColorStop(1, css(scaleRgb(base, tone * 0.72)));
  g.fillStyle = grad; g.fillRect(x, y, w, h);
  g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(x, y, w, 1.2); g.fillRect(x, y, 1.2, h);
  g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(x, y + h - 1.4, w, 1.4); g.fillRect(x + w - 1.4, y, 1.4, h);
  g.strokeStyle = 'rgba(14,10,18,.75)'; g.lineWidth = 1.2; g.strokeRect(x, y, w, h);
  for (let i = 0; i < w * h / 30; i++) ball(g, x + rnd() * w, y + rnd() * h, 0.4 + rnd() * 0.5, rnd() < 0.5 ? 'rgba(0,0,0,.25)' : 'rgba(255,255,255,.12)');
  if (rnd() < 0.5) polygon(g, [[x, y], [x + 3 + rnd() * 3, y], [x, y + 3 + rnd() * 3]], 'rgba(10,8,14,.55)');   // a chipped corner
}

/** One wedge of an arch, between radii r0 and r1 and angles a0 to a1, centred on (cx, cy). */
function voussoir(g, cx, cy, r0, r1, a0, a1, tone, info) {
  const base = mixRgb(info.avg, [150, 144, 150], 0.3), mid = (a0 + a1) / 2;
  g.beginPath(); g.arc(cx, cy, r1, a0, a1); g.arc(cx, cy, r0, a1, a0, true); g.closePath();
  const grad = g.createLinearGradient(cx + Math.cos(mid) * r0, cy + Math.sin(mid) * r0, cx + Math.cos(mid) * r1, cy + Math.sin(mid) * r1);
  const lit = Math.cos(mid) < 0 ? 1.12 : 0.92;
  grad.addColorStop(0, css(scaleRgb(base, tone * lit * 1.2))); grad.addColorStop(1, css(scaleRgb(base, tone * lit * 0.85)));
  g.fillStyle = grad; g.fill(); g.strokeStyle = 'rgba(14,10,18,.75)'; g.lineWidth = 1.2; g.stroke();
}

/** A round iron bar from (x, y0) down to y1, shaded across its width like a cylinder. */
function ironBar(g, x, y0, y1, width) {
  const grad = g.createLinearGradient(x - width / 2, 0, x + width / 2, 0);
  grad.addColorStop(0, IRON_CSS.dark); grad.addColorStop(0.3, IRON_CSS.lit); grad.addColorStop(0.45, IRON_CSS.shine); grad.addColorStop(0.7, IRON_CSS.mid); grad.addColorStop(1, IRON_CSS.dark);
  g.fillStyle = grad; g.fillRect(x - width / 2, y0, width, y1 - y0);
}

/** A flat iron strap across from x0 to x1 at y, with a lit upper edge. */
function ironStrap(g, x0, x1, y, h) {
  const grad = g.createLinearGradient(0, y, 0, y + h);
  grad.addColorStop(0, IRON_CSS.lit); grad.addColorStop(0.35, IRON_CSS.mid); grad.addColorStop(1, IRON_CSS.dark);
  g.fillStyle = grad; g.fillRect(x0, y, x1 - x0, h);
  g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(x0, y + h, x1 - x0, 1);
}

/** Rust: brown blotches and streaks running down from where water sits on the iron. */
function rustStreak(g, x, y, len, rnd) {
  for (let k = 0; k < 3; k++) {
    const xx = x + (rnd() - 0.5) * 2, l = len * (0.5 + rnd() * 0.6);
    const grad = g.createLinearGradient(0, y, 0, y + l);
    grad.addColorStop(0, 'rgba(120,58,22,.85)'); grad.addColorStop(1, 'rgba(120,58,22,0)');
    g.fillStyle = grad; g.fillRect(xx - 0.7, y, 1.4, l);
  }
}

/** Ivy hanging down from (x, y): a wandering stem with leaves. */
function hangingIvy(g, x, y, len, rnd) {
  let px = x, py = y;
  g.strokeStyle = '#2e4a1c'; g.lineWidth = 1.1;
  for (let i = 0; i < len; i += 3) {
    const nx = px + (rnd() - 0.5) * 3, ny = py + 3;
    g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke();
    if (rnd() < 0.75) {
      const side = rnd() < 0.5 ? -1 : 1, lx = nx + side * (2 + rnd() * 2), ly = ny + rnd() * 2;
      g.fillStyle = rnd() < 0.5 ? '#4a7a2a' : '#3a6422';
      g.beginPath(); g.ellipse(lx, ly, 2.4, 1.6, side * 0.6, 0, TAU); g.fill();
      g.fillStyle = 'rgba(200,240,140,.35)'; g.beginPath(); g.ellipse(lx - 0.5, ly - 0.5, 1, 0.6, side * 0.6, 0, TAU); g.fill();
    }
    px = nx; py = ny;
  }
}

/** A small arched window cut through the wall: a dressed stone surround and sill, deep reveals, iron bars rusting into the sill. */
function paintBarredWindow(g, R, info) {
  const { rnd } = info, cx = 64, spring = 52, rIn = 22, rOut = 34, sill = 90;
  g.drawImage(info.wall, 0, 0);
  // the surround: jamb blocks and a ring of wedges with a keystone
  for (const [x0, x1] of [[cx - rOut, cx - rIn], [cx + rIn, cx + rOut]]) {
    for (let k = 0; k < 3; k++) dressedBlock(g, x0, spring + k * ((sill - spring) / 3), x1 - x0, (sill - spring) / 3, 0.95 + (k % 2) * 0.1, rnd, info);
  }
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a0 = Math.PI + i * Math.PI / n, a1 = a0 + Math.PI / n, key = i === 3;
    voussoir(g, cx, spring, rIn, key ? rOut + 4 : rOut, a0, a1, key ? 1.1 : 0.95 + (i % 2) * 0.1, info);
  }
  // the deep reveal: the wall's thickness seen inside the opening, darker toward the back
  const rv = 6;
  g.save(); g.beginPath(); g.moveTo(cx - rIn, sill); g.lineTo(cx - rIn, spring); g.arc(cx, spring, rIn, Math.PI, 0); g.lineTo(cx + rIn, sill); g.closePath(); g.clip();
  const reveal = g.createLinearGradient(cx - rIn, 0, cx + rIn, 0);
  reveal.addColorStop(0, css(scaleRgb(info.avg, 0.75))); reveal.addColorStop(0.5, css(scaleRgb(info.avg, 0.3))); reveal.addColorStop(1, css(scaleRgb(info.avg, 0.5)));
  g.fillStyle = reveal; g.fillRect(cx - rIn, spring - rIn, rIn * 2, sill - spring + rIn);
  g.restore();
  // the hole itself
  g.save(); g.globalCompositeOperation = 'destination-out';
  g.beginPath(); g.moveTo(cx - rIn + rv, sill - 3); g.lineTo(cx - rIn + rv, spring); g.arc(cx, spring, rIn - rv, Math.PI, 0); g.lineTo(cx + rIn - rv, sill - 3); g.closePath(); g.fill();
  g.restore();
  // the sill: a slab standing proud, its top lit, a shadow under it
  blob(g, cx, sill + 9, 42, 5, 'rgba(0,0,0,.45)');
  dressedBlock(g, cx - rOut - 6, sill, (rOut + 6) * 2, 8, 1.05, rnd, info);
  g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(cx - rOut - 6, sill, (rOut + 6) * 2, 2);
  g.fillStyle = css(scaleRgb(info.avg, 0.45)); g.fillRect(cx - rIn + 2, sill - 3, (rIn - 2) * 2, 3);   // the inner sill, in shadow
  // iron bars, set into the stone above and the sill below, two straps riveted across
  const top = spring - rIn + rv - 2;
  for (let k = 0; k < 4; k++) {
    const x = cx - 13.5 + k * 9, y0 = spring - Math.sqrt(Math.max(0, (rIn - rv + 2) ** 2 - (x - cx) ** 2));
    ironBar(g, x, Math.max(top, y0), sill - 1, 3.4);
    ball(g, x, sill - 1, 2, 'rgba(20,14,10,.8)');
    rustStreak(g, x, sill + 1, 12 + rnd() * 6, rnd);
  }
  for (const y of [spring + 2, spring + 22]) {
    ironStrap(g, cx - rIn + rv - 2, cx + rIn - rv + 2, y, 3.2);
    for (let k = 0; k < 4; k++) rivet(g, cx - 13.5 + k * 9, y + 1.6, 1.1);
  }
  // weathering: moss on the sill, a crack running off the surround, soot from old torches
  for (let k = 0; k < 9; k++) { g.fillStyle = `rgba(70,${100 + rnd() * 50},50,.6)`; g.beginPath(); g.ellipse(cx - rOut + rnd() * rOut * 2, sill + 1 + rnd() * 2, 2 + rnd() * 3, 1 + rnd(), 0, 0, TAU); g.fill(); }
  paintCrack(g, cx + rOut + 2, spring - 6, 9, rnd, 1);
  paintCrack(g, cx - rOut - 4, sill + 10, 7, rnd, -1);
}

/** Where the wall caved in: a ragged hole with broken stone round its edge, a lump still hanging, and a heap of fallen blocks. */
function paintRubble(g, R, info) {
  const { rnd } = info;
  g.drawImage(info.wall, 0, 0);
  // the hole's outline: a ragged lip above, ragged sides, open to the floor
  const pts = [], cx = 64, cy = 80;
  for (let i = 0; i <= 16; i++) pts.push([14 + (i / 16) * 100, 18 + rnd() * 9 + Math.sin(i * 1.3) * 3]);
  for (let i = 1; i <= 8; i++) pts.push([114 + rnd() * 6, 18 + i * 13]);
  pts.push([120, R + 2], [8, R + 2]);
  for (let i = 8; i >= 1; i--) pts.push([8 + rnd() * 7, 18 + i * 13]);
  const path = (scale) => { g.beginPath(); pts.forEach(([x, y], i) => { const px = cx + (x - cx) * scale, py = cy + (y - cy) * scale; i ? g.lineTo(px, py) : g.moveTo(px, py); }); g.closePath(); };
  // the broken edge: the wall's rough core, then the hole
  path(1); g.fillStyle = css(scaleRgb(info.avg, 0.42)); g.fill();
  g.save(); path(1); g.clip();
  for (let k = 0; k < 140; k++) ball(g, rnd() * R, rnd() * R, 0.6 + rnd() * 1.4, rnd() < 0.5 ? css(scaleRgb(info.avg, 0.25)) : css(scaleRgb(info.avg, 0.7)));
  g.restore();
  g.save(); g.globalCompositeOperation = 'destination-out'; path(0.9); g.fill(); g.restore();
  path(1); g.strokeStyle = 'rgba(10,8,14,.7)'; g.lineWidth = 1.4; g.stroke();
  // a block hanging loose from the lip
  polygon(g, [[54, 22], [70, 21], [72, 32], [63, 36], [55, 31]], css(scaleRgb(mixRgb(info.avg, [150, 144, 150], 0.3), 0.95)), 'rgba(10,8,14,.8)', 1.2);
  limb(g, 55, 23, 69, 22.5, 0.9, 'rgba(255,255,255,.2)');
  paintCrack(g, 62, 22, 3, rnd, 1);
  // the heap: packed grit first, then blocks from the back of the pile to the front
  const heap = x => 38 * Math.max(0, 1 - ((x - 60) / 62) ** 2) + 8;
  g.beginPath(); g.moveTo(0, R);
  for (let x = 0; x <= R; x += 4) g.lineTo(x, R - heap(x) * 0.72 + Math.sin(x * 0.7) * 1.5);
  g.lineTo(R, R); g.closePath();
  const grit = g.createLinearGradient(0, R - 40, 0, R);
  grit.addColorStop(0, css(scaleRgb(info.avg, 0.5))); grit.addColorStop(1, css(scaleRgb(info.avg, 0.28)));
  g.fillStyle = grit; g.fill();
  const base = mixRgb(info.avg, [150, 144, 150], 0.3), rocks = [];
  for (let i = 0; i < 46; i++) {
    const x = 4 + rnd() * 120, r = 4 + rnd() * 7.5, y = R - rnd() * (heap(x) - r * 0.4);
    rocks.push({ x, y, r, sides: 5 + Math.floor(rnd() * 3), a: rnd() * TAU, tone: 0.65 + rnd() * 0.5, brick: rnd() < 0.3 });
  }
  rocks.sort((a, b) => a.y - b.y);
  // a split beam jammed in the pile
  g.save(); g.translate(78, R - 30); g.rotate(-0.42);
  const wood = g.createLinearGradient(0, -3, 0, 3); wood.addColorStop(0, '#7a5232'); wood.addColorStop(1, '#3a2414');
  g.fillStyle = wood; g.fillRect(-26, -3.2, 52, 6.4); g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 0.8; g.strokeRect(-26, -3.2, 52, 6.4);
  for (let k = 0; k < 4; k++) limb(g, -24 + k * 13, -1 + rnd() * 2, -14 + k * 13, -1 + rnd() * 2, 0.4, 'rgba(0,0,0,.4)');
  polygon(g, [[26, -3.2], [31, -1], [27, 0], [30, 2], [26, 3.2]], '#5a3a20');
  g.restore();
  for (const k of rocks) {
    const shape = [];
    for (let s = 0; s < k.sides; s++) { const a = k.a + s * TAU / k.sides, rr = k.r * (k.brick ? (s % 2 ? 0.7 : 1.05) : 0.75 + rnd() * 0.35); shape.push([k.x + Math.cos(a) * rr * 1.2, k.y + Math.sin(a) * rr * 0.8]); }
    const tint = k.brick ? mixRgb(base, [150, 80, 60], 0.35) : base;
    const grad = g.createLinearGradient(k.x - k.r, k.y - k.r, k.x + k.r * 0.4, k.y + k.r);
    grad.addColorStop(0, css(scaleRgb(tint, k.tone * 1.3))); grad.addColorStop(0.55, css(scaleRgb(tint, k.tone))); grad.addColorStop(1, css(scaleRgb(tint, k.tone * 0.55)));
    polygon(g, shape, grad, 'rgba(10,8,14,.8)', 1);
    // the lit top edge, and a fleck or two
    g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(...shape[shape.length - 1]); g.lineTo(...shape[0]); g.lineTo(...shape[1]); g.stroke();
    ball(g, k.x - k.r * 0.2, k.y - k.r * 0.1, 0.6, 'rgba(0,0,0,.35)');
  }
  for (let k = 0; k < 60; k++) { const x = rnd() * R; ball(g, x, R - rnd() * heap(x) * 0.5, 0.5 + rnd() * 1.1, rnd() < 0.5 ? css(scaleRgb(info.avg, 0.75)) : css(scaleRgb(info.avg, 0.35))); }   // pebbles and grit
}

/** An old archway, walled up to the waist with rough stone that is crumbling away at the top, ivy trailing from the arch. */
function paintCrumbledArch(g, R, info) {
  const { rnd } = info, cx = 64, spring = 54, rIn = 32, rOut = 44;
  g.drawImage(info.wall, 0, 0);
  // the jambs, from floor to spring
  for (const [x0, x1] of [[cx - rOut, cx - rIn], [cx + rIn, cx + rOut]]) {
    for (let k = 0; k < 5; k++) dressedBlock(g, x0, spring + k * ((R - spring) / 5), x1 - x0, (R - spring) / 5, 0.92 + ((k + (x0 > cx ? 1 : 0)) % 2) * 0.12, rnd, info);
  }
  // the ring: wedges and a keystone, one wedge slipped a little out of place
  const n = 11;
  for (let i = 0; i < n; i++) {
    const a0 = Math.PI + i * Math.PI / n, a1 = a0 + Math.PI / n, key = i === 5, slip = i === 7 ? 2.5 : 0;
    g.save(); g.translate(0, slip); voussoir(g, cx, spring, rIn, key ? rOut + 4 : rOut, a0, a1, key ? 1.12 : 0.92 + (i % 2) * 0.12, info); g.restore();
    if (slip) paintCrack(g, cx + Math.cos(a1) * rOut, spring + Math.sin(a1) * rOut + 2, 6, rnd, 1);
  }
  // the soffit: the arch's underside, the wall's thickness, in shadow
  g.save(); g.beginPath(); g.arc(cx, spring, rIn, Math.PI, 0); g.arc(cx, spring, rIn - 5, 0, Math.PI, true); g.closePath();
  g.fillStyle = css(scaleRgb(info.avg, 0.35)); g.fill(); g.restore();
  g.fillStyle = css(scaleRgb(info.avg, 0.35)); g.fillRect(cx - rIn, spring, 5, R - spring); g.fillRect(cx + rIn - 5, spring, 5, R - spring);
  // what is open above the infill
  const top = x => 78 + Math.sin(x * 0.21) * 4 + Math.sin(x * 0.53 + 1) * 3 + (x - cx) * 0.18;
  g.save(); g.globalCompositeOperation = 'destination-out';
  g.beginPath(); g.moveTo(cx - rIn + 5, top(cx - rIn + 5)); g.lineTo(cx - rIn + 5, spring); g.arc(cx, spring, rIn - 5, Math.PI, 0); g.lineTo(cx + rIn - 5, top(cx + rIn - 5));
  for (let x = cx + rIn - 5; x >= cx - rIn + 5; x -= 2) g.lineTo(x, top(x));
  g.closePath(); g.fill(); g.restore();
  // the infill: rough blocks in uneven courses, broken off along the top
  g.save(); g.beginPath(); g.moveTo(cx - rIn + 5, R);
  for (let x = cx - rIn + 5; x <= cx + rIn - 5; x += 2) g.lineTo(x, top(x));
  g.lineTo(cx + rIn - 5, R); g.closePath(); g.clip();
  const fill = mixRgb(info.avg, [130, 120, 110], 0.4);
  g.fillStyle = css(scaleRgb(fill, 0.35)); g.fillRect(cx - rIn, 60, rIn * 2, R - 60);   // mortar
  for (let y = R - 10, row = 0; y > 60; y -= 10, row++) {
    for (let x = cx - rIn + 5 - (row % 2) * 6; x < cx + rIn; ) {
      const w = 9 + rnd() * 8, tone = 0.7 + rnd() * 0.4;
      const grad = g.createLinearGradient(x, y, x, y + 9);
      grad.addColorStop(0, css(scaleRgb(fill, tone * 1.2))); grad.addColorStop(1, css(scaleRgb(fill, tone * 0.75)));
      g.fillStyle = grad; g.fillRect(x + 1, y + 1, w - 1.5, 8.5);
      g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(x + 1, y + 1, w - 1.5, 1);
      x += w;
    }
  }
  g.restore();
  // the broken top: a lit lip, and a few loose blocks sitting askew on it
  g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 1; g.beginPath();
  for (let x = cx - rIn + 5; x <= cx + rIn - 5; x += 2) (x === cx - rIn + 5 ? g.moveTo(x, top(x) + 0.5) : g.lineTo(x, top(x) + 0.5));
  g.stroke();
  for (const [x, w, a] of [[cx - 16, 10, -0.2], [cx + 6, 12, 0.15], [cx + 19, 8, -0.35]]) {
    g.save(); g.translate(x, top(x) - 3); g.rotate(a); dressedBlock(g, -w / 2, -3.5, w, 7, 0.95, rnd, info); g.restore();
  }
  // fallen bits at the foot, moss in the joints, ivy hanging from the arch
  for (let k = 0; k < 8; k++) { const x = cx - rIn + rnd() * rIn * 2, r = 1.5 + rnd() * 2.5; ball(g, x, R - r * 0.6, r, css(scaleRgb(fill, 0.6 + rnd() * 0.4))); }
  for (let k = 0; k < 14; k++) { g.fillStyle = `rgba(70,${100 + rnd() * 50},50,.55)`; g.beginPath(); g.ellipse(cx - rOut + rnd() * rOut * 2, spring + rnd() * (R - spring), 1.5 + rnd() * 2.5, 0.8 + rnd(), 0, 0, TAU); g.fill(); }
  hangingIvy(g, cx - 20, spring - 26, 30, rnd); hangingIvy(g, cx - 12, spring - 31, 16, rnd); hangingIvy(g, cx + 24, spring - 22, 24, rnd);
}

/** An iron portcullis: round uprights ending in spikes, riveted cross straps, a heavy top beam and patches of rust. */
function paintPortcullis(g, R, info) {
  const { rnd } = info, xs = [], straps = [16, 44, 72, 100];
  for (let k = 0; k < 7; k++) xs.push(9 + k * 18.3);
  for (const x of xs) {
    ironBar(g, x, 0, R - 12, 6);
    // the spike: a tapered point, lit on one side
    polygon(g, [[x - 3, R - 13], [x + 3, R - 13], [x, R]], IRON_CSS.mid, 'rgba(0,0,0,.6)', 0.8);
    polygon(g, [[x - 3, R - 13], [x - 0.6, R - 13], [x, R - 1]], IRON_CSS.lit);
  }
  for (const y of straps) {
    ironStrap(g, 0, R, y, 6);
    for (const x of xs) { rivet(g, x, y + 3, 1.6); }
  }
  for (const x of xs) for (const y of straps) if (rnd() < 0.45) rustStreak(g, x + (rnd() - 0.5) * 3, y + 6, 8 + rnd() * 10, rnd);
  for (let k = 0; k < 40; k++) {                                                  // pitting and rust spots on the iron
    const x = xs[Math.floor(rnd() * xs.length)] + (rnd() - 0.5) * 4, y = rnd() * (R - 14);
    ball(g, x, y, 0.5 + rnd() * 0.8, rnd() < 0.5 ? 'rgba(130,64,24,.8)' : 'rgba(10,8,12,.6)');
  }
}

function wallGapTextures(textures) {
  const wall = textures[MAP.WALL];
  return textures.gaps || (textures.gaps = {
    bars: panelTexture(wall, 701, paintBarredWindow), rubble: panelTexture(wall, 702, paintRubble), arch: panelTexture(wall, 703, paintCrumbledArch),
  });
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

/* ---- Fine detail for walls, floors and ceilings ----
 * Every surface texture is painted at 64 × 64. For the view up close each gets a 128 × 128 twin (tex.hi):
 * smoothly enlarged and sharpened, then given relief worked out from its own light and dark: stones and
 * bricks stand proud of their mortar with lit upper-left edges and shaded lower-right ones, cracks and
 * joints sink into shadow, and a fine grain, mottling and specks of the material break up the flat colour.
 * Far off, the 64 × 64 original is used, which keeps distant surfaces from shimmering.
 */
const HI_RES = 128;
const SURFACE_DETAIL = {
  wall:    { bevel: 1.25, cavity: 0.8, sharp: 0.55, grain: 9, mottle: 10, specks: 0.012 },
  floor:   { bevel: 1.05, cavity: 0.95, sharp: 0.5, grain: 11, mottle: 12, specks: 0.016 },
  ceiling: { bevel: 0.9, cavity: 0.7, sharp: 0.45, grain: 8, mottle: 9, specks: 0.008 },
};
/** How each wall style's surfaces differ: polished marble is smooth, metal crisp, rough rock deeply pitted. */
const STYLE_DETAIL = {
  marble:    { grain: 3, mottle: 5, specks: 0.002, bevel: 0.6, cavity: 0.3, sharp: 0.15, sheen: 0.12, veins: 0.35 },
  stucco:    { grain: 7, mottle: 8, bevel: 0.9 },
  metal:     { grain: 4, mottle: 6, bevel: 1.5, sharp: 0.8, specks: 0.004, sheen: 0.08 },
  wood:      { grain: 6, streak: 9, bevel: 1.1 },
  redBrick:  { grain: 10, mottle: 13, bevel: 1.35, cavity: 0.95 },
  rough:     { grain: 13, mottle: 14, bevel: 1.4, cavity: 1.05, specks: 0.02 },
  roughLava: { grain: 12, mottle: 12, bevel: 1.4, cavity: 1.1, specks: 0.02, embers: 0.006 },
};

/** A box blur of a 128 × 128 map that wraps round its edges (textures tile). */
function wrapBlur(src, r) {
  const R = HI_RES, m = R - 1, tmp = new Float32Array(R * R), out = new Float32Array(R * R), k = 1 / (2 * r + 1);
  for (let y = 0; y < R; y++) {
    let s = 0;
    for (let i = -r; i <= r; i++) s += src[y * R + (i & m)];
    for (let x = 0; x < R; x++) { tmp[y * R + x] = s * k; s += src[y * R + ((x + r + 1) & m)] - src[y * R + ((x - r) & m)]; }
  }
  for (let x = 0; x < R; x++) {
    let s = 0;
    for (let i = -r; i <= r; i++) s += tmp[(i & m) * R + x];
    for (let y = 0; y < R; y++) { out[y * R + x] = s * k; s += tmp[((y + r + 1) & m) * R + x] - tmp[((y - r) & m) * R + x]; }
  }
  return out;
}

/** The 128 × 128 detailed twin of a 64 × 64 texture (see SURFACE_DETAIL for the options). */
function enhanceTexture(src, o, seed = 1) {
  const R = HI_RES, m = R - 1, up = new Float32Array(R * R * 3), lum = new Float32Array(R * R);
  for (let y = 0; y < R; y++) {                                                   // smooth enlargement, wrapping
    const sy = (y + 0.5) / 2 - 0.5, y0 = Math.floor(sy), fy = sy - y0, ya = (y0 & 63) * 64, yb = ((y0 + 1) & 63) * 64;
    for (let x = 0; x < R; x++) {
      const sx = (x + 0.5) / 2 - 0.5, x0 = Math.floor(sx), fx = sx - x0, xa = x0 & 63, xb = (x0 + 1) & 63, p = y * R + x;
      for (let c = 0; c < 3; c++) {
        const a = src[(ya + xa) * 3 + c], b = src[(ya + xb) * 3 + c], d = src[(yb + xa) * 3 + c], e = src[(yb + xb) * 3 + c];
        up[p * 3 + c] = (a * (1 - fx) + b * fx) * (1 - fy) + (d * (1 - fx) + e * fx) * fy;
      }
      lum[p] = up[p * 3] * 0.3 + up[p * 3 + 1] * 0.59 + up[p * 3 + 2] * 0.11;
    }
  }
  const height = wrapBlur(lum, 1), soft = wrapBlur(lum, 2), wide = wrapBlur(lum, 5);
  const out = new Uint8Array(R * R * 3);
  for (let y = 0; y < R; y++) for (let x = 0; x < R; x++) {
    const p = y * R + x;
    // Relief: the slope of the height (taken from brightness), lit from the upper left.
    const hx = height[y * R + ((x + 1) & m)] - height[y * R + ((x - 1) & m)];
    const hy = height[((y + 1) & m) * R + x] - height[((y - 1) & m) * R + x];
    const relief = 1 + clamp((hx + hy) * 0.011 * o.bevel, -0.45, 0.45);
    const cav = 1 - clamp((wide[p] - lum[p]) / 255 * 2.4 * o.cavity, 0, 0.55);     // recesses sink into shadow
    const crisp = 1 + o.sharp * (lum[p] - soft[p]) / Math.max(40, lum[p]);         // sharpen the enlargement
    let k = relief * cav * crisp;
    if (o.sheen) k += o.sheen * Math.max(0, (hx + hy) * 0.02) ** 2;                // polish catching the light
    // Grain, mottling and the odd speck, at the finer scale.
    let n = (hash(x, y, seed) - 0.5) * o.grain + (valueNoise(x / 2, y / 2, 4, seed + 3) - 0.5) * o.mottle;
    if (o.streak) n += (valueNoise(x / 2, y / 16, 2, seed + 5) - 0.5) * o.streak;     // wood: grain running along
    if (o.veins) {                                                                   // marble: smooth veins wandering across
      const v = Math.abs(Math.sin((valueNoise(x / 2, y / 2, 16, seed + 7) * 5 + x * 0.035 + y * 0.06) * Math.PI));
      if (v < 0.07) k *= 1 - o.veins * (1 - v / 0.07);
      const v2 = Math.abs(Math.sin((valueNoise(x / 2, y / 2, 8, seed + 8) * 4 - x * 0.05 + y * 0.03) * Math.PI));
      if (v2 < 0.04) k *= 1 - o.veins * 0.5 * (1 - v2 / 0.04);
    }
    const sp = hash(x, y, seed + 9);
    if (sp < o.specks) n -= 26; else if (sp > 1 - o.specks) n += 22;
    let r = up[p * 3] * k + n, g = up[p * 3 + 1] * k + n, b = up[p * 3 + 2] * k + n * 0.95;
    if (o.wet && b > r * 1.12 && hash(x, y, seed + 11) > 0.975) { r += 70; g += 80; b += 90; }   // glints on standing water
    if (o.embers && lum[p] < 40 && hash(x, y, seed + 13) < o.embers) { r += 120; g += 40; }       // embers in the cracks
    out[p * 3] = clamp(r, 0, 255); out[p * 3 + 1] = clamp(g, 0, 255); out[p * 3 + 2] = clamp(b, 0, 255);
  }
  return out;
}

/**
 * The detailed twin of a stained wall: moss (or rust) painted at the finer scale over the detailed wall,
 * with soft, ragged edges, thickest toward the top and creeping furthest along the joints.
 */
function stainedDetail(hi, seed, stain = [40, 70, 30]) {
  const R = HI_RES, out = new Uint8Array(R * R * 3);
  for (let y = 0; y < R; y++) for (let x = 0; x < R; x++) {
    const i = (y * R + x) * 3, t = [hi[i], hi[i + 1], hi[i + 2]], lum = t[0] * 0.3 + t[1] * 0.59 + t[2] * 0.11;
    const v = valueNoise(x / 2, y / 2, 8, seed) + (1 - y / R) * 0.3 + (valueNoise(x / 2, y / 2, 2, seed + 4) - 0.5) * 0.12 + (lum < 60 ? 0.05 : 0);
    const a = clamp((v - 0.76) / 0.1, 0, 1);
    const tuft = 0.75 + hash(x, y, seed + 6) * 0.5;                                    // clumps and strands
    const moss = t.map((c, k) => c * 0.4 + stain[k] * 0.62 * tuft);
    for (let k = 0; k < 3; k++) out[i + k] = clamp(t[k] * 0.94 * (1 - a) + moss[k] * a, 0, 255);
  }
  return out;
}

/** Give a texture its detailed twin for the view up close. */
function withDetail(tex, kind, styleId, seed, extra = null) {
  if (!tex || tex.hi) return tex;
  tex.hi = enhanceTexture(tex, { ...SURFACE_DETAIL[kind], ...(STYLE_DETAIL[styleId] || {}), ...(extra || {}) }, seed);
  return tex;
}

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
  for (const [i, cell] of [MAP.WALL, MAP.DARK, MAP.SECRET].entries()) withDetail(set[cell], 'wall', styleId, seed + 200 + i);
  if (!set[MAP.MOSSY].hi) set[MAP.MOSSY].hi = stainedDetail(wall.hi, seed + 12, style.stain);         // the same moss, finely painted
  withDetail(set.ceiling, 'ceiling', styleId, seed + 210);
  if (!set.floorFrames) withDetail(set.floor, 'floor', styleId, seed + 220, theme.floor === 'wet' ? { wet: true } : null);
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

/* Wall decorations are painted as vector art over the wall's own stone at DECOR_RES × DECOR_RES (twice the
 * walls' 64 × 64), so they stay crisp up close. Each one draws in the 64-unit space of a wall face:
 *   draw(g, v, f, k)   the decoration itself (k.avg: the wall's average colour, k.bare: leave out what the
 *                      explore view shows as a sprite instead, i.e. a torch's flame, cup and handle)
 *   shine(g, v, f, k)  what gives off its own light: flames, runes, glowing eyes, a torch's halo on the stone.
 *                      How opaque it is there says how brightly it shines, so it shows down a dark corridor.
 */
const DECOR_RES = 128;
const TORCH_FRAMES = 6;
const css = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const stone = (k, f, a = 1) => css(scaleRgb(k.avg, f), a);
const IRON_CSS = { dark: '#2a2a32', mid: '#4e4e58', lit: '#8a8a96', shine: '#c8c8d4' };
const flameSway = f => Math.sin(f * TAU);

/** A soft round (or oval) shadow or light. */
function blob(g, x, y, rx, ry, color, edge = 'rgba(0,0,0,0)') {
  const r = Math.max(rx, ry, 0.01);
  const grad = g.createRadialGradient(x, y, 0, x, y, r);
  grad.addColorStop(0, color); grad.addColorStop(1, edge);
  g.save(); g.translate(x, y); g.scale(rx / r, ry / r); g.translate(-x, -y);
  g.fillStyle = grad; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.restore();
}

/** A rivet or bolt head, lit from the upper left. */
function rivet(g, x, y, r = 0.9) {
  ball(g, x + 0.25, y + 0.25, r, 'rgba(0,0,0,.6)'); ball(g, x, y, r, IRON_CSS.lit); ball(g, x - r * 0.35, y - r * 0.35, r * 0.4, IRON_CSS.shine);
}

/** A candle or torch flame with its tip at (x + lean, y - h): red outside, orange, then a white-gold heart. */
function paintFlame(g, x, y, w, h, lean) {
  const layers = [[1, 'rgba(220,70,20,.85)'], [0.72, 'rgba(255,160,50,.95)'], [0.42, 'rgba(255,236,170,1)']];
  for (const [k, col] of layers) {
    const ww = w * k, hh = h * (0.55 + 0.45 * k);
    g.fillStyle = col; g.beginPath(); g.moveTo(x - ww, y);
    g.bezierCurveTo(x - ww * 1.1, y - hh * 0.45, x + lean * 0.5 - ww * 0.3, y - hh * 0.75, x + lean, y - hh);
    g.bezierCurveTo(x + lean * 0.5 + ww * 0.3, y - hh * 0.75, x + ww * 1.1, y - hh * 0.45, x + ww, y);
    g.quadraticCurveTo(x, y + ww * 0.7, x - ww, y); g.fill();
  }
}

/** A stone arch round a niche: a ring of voussoirs, a keystone, a dark hollow and a sill. */
function drawNiche(g, k, cx, half, top, bottom, depthCol = 0.2) {
  const path = () => { g.beginPath(); g.moveTo(cx - half, bottom); g.lineTo(cx - half, top + half); g.arc(cx, top + half, half, Math.PI, 0); g.lineTo(cx + half, bottom); g.closePath(); };
  g.beginPath(); g.moveTo(cx - half - 3, bottom); g.lineTo(cx - half - 3, top + half); g.arc(cx, top + half, half + 3, Math.PI, 0); g.lineTo(cx + half + 3, bottom); g.closePath();
  const ring = g.createLinearGradient(cx - half, top, cx + half, bottom);
  ring.addColorStop(0, stone(k, 1.35)); ring.addColorStop(1, stone(k, 0.8));
  g.fillStyle = ring; g.fill(); g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 0.5; g.stroke();
  g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 0.45;
  for (let i = 1; i < 7; i++) {
    const a = Math.PI + i * Math.PI / 7;
    g.beginPath(); g.moveTo(cx + Math.cos(a) * half, top + half + Math.sin(a) * half); g.lineTo(cx + Math.cos(a) * (half + 3), top + half + Math.sin(a) * (half + 3)); g.stroke();
  }
  for (const s of [-1, 1]) for (let y = top + half + 5; y < bottom; y += 6) { g.beginPath(); g.moveTo(cx + s * half, y); g.lineTo(cx + s * (half + 3), y); g.stroke(); }
  polygon(g, [[cx - 2, top - 3.5], [cx + 2, top - 3.5], [cx + 1.4, top + 1], [cx - 1.4, top + 1]], stone(k, 1.5), 'rgba(0,0,0,.5)', 0.4);   // keystone
  path();
  const hollow = g.createLinearGradient(0, top, 0, bottom);
  hollow.addColorStop(0, stone(k, depthCol * 0.6)); hollow.addColorStop(1, stone(k, depthCol * 1.3));
  g.fillStyle = hollow; g.fill();
  g.save(); path(); g.clip();
  blob(g, cx + half * 0.7, top + half, half * 0.9, bottom - top, 'rgba(0,0,0,.45)');                    // the rim's shadow inside
  g.restore();
  g.fillStyle = stone(k, 1.3); g.fillRect(cx - half - 4, bottom, half * 2 + 8, 2);                       // the sill
  g.fillStyle = stone(k, 0.55); g.fillRect(cx - half - 4, bottom + 2, half * 2 + 8, 1.2);
  limb(g, cx - half - 4, bottom + 0.3, cx + half + 4, bottom + 0.3, 0.4, 'rgba(255,255,255,.3)');
}

/** The torch in its sconce, in the 64-unit wall space (cup at y 27–32, handle down to 44). */
function drawTorchBody(g) {
  const wood = g.createLinearGradient(30.6, 0, 33.4, 0);
  wood.addColorStop(0, '#9a6a3c'); wood.addColorStop(0.5, '#7a4e28'); wood.addColorStop(1, '#4a2e16');
  g.fillStyle = wood; g.beginPath(); g.moveTo(30.4, 31); g.lineTo(33.6, 31); g.lineTo(33, 44.5); g.lineTo(31, 44.5); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 0.35; g.stroke();
  for (let y = 33; y < 38; y += 1.1) limb(g, 30.6, y, 33.4, y + 0.5, 0.45, '#c8a870');                    // cord wrapping
  limb(g, 32, 36, 32, 41, 1.2, IRON_CSS.dark); limb(g, 30, 36.5, 34, 36.5, 1.4, IRON_CSS.mid);             // bracket
  const cup = g.createLinearGradient(26, 0, 38, 0);
  cup.addColorStop(0, IRON_CSS.lit); cup.addColorStop(0.4, IRON_CSS.mid); cup.addColorStop(1, IRON_CSS.dark);
  g.fillStyle = cup; g.beginPath(); g.moveTo(26, 27); g.lineTo(38, 27); g.lineTo(34.4, 32); g.lineTo(29.6, 32); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 0.4; g.stroke();
  limb(g, 25.8, 27, 38.2, 27, 1.2, IRON_CSS.lit); limb(g, 26.5, 26.7, 33, 26.7, 0.35, IRON_CSS.shine);       // rolled rim
  for (const x of [29, 32, 35]) limb(g, x, 27.8, x + (32 - x) * 0.3, 31.6, 0.3, 'rgba(0,0,0,.4)');
  g.fillStyle = '#2a1a10'; g.beginPath(); g.ellipse(32, 26.6, 5.4, 1.3, 0, 0, TAU); g.fill();                // pitch-soaked rags
}

/** The torch's flame, frame f of TORCH_FRAMES: it leans and stretches, and sparks fly up from it. */
function drawTorchFlame(g, f) {
  const p = f / TORCH_FRAMES, sway = flameSway(p), tall = 21 + Math.sin(p * TAU * 2) * 2;
  paintFlame(g, 32, 26.8, 5.2, tall, sway * 2.2);
  paintFlame(g, 30 + sway * 0.4, 26.6, 2.2, tall * 0.55, sway * 1.6 - 1);                                   // tongues either side
  paintFlame(g, 34.2 + sway * 0.4, 26.6, 2, tall * 0.5, sway * 1.4 + 1);
  ball(g, 32, 25.5, 2.4, 'rgba(255,250,230,.9)');                                                         // white-hot at the root
  for (let i = 0; i < 3; i++) {
    const q = (p + i / 3) % 1;
    ball(g, 32 + Math.sin((q + i) * 5) * 3, 6 - q * 6 + i, 0.45 * (1 - q) + 0.2, `rgba(255,200,90,${1 - q})`);
  }
}

/** The lines of a rune circle (variant v), for cutting and for glowing. */
function runeCircle(g, v) {
  g.beginPath(); g.arc(32, 28, 12, 0, TAU); g.moveTo(47.5, 28); g.arc(32, 28, 15.5, 0, TAU);
  if (v % 3 === 0) { g.moveTo(32, 18.5); g.lineTo(40.5, 33); g.lineTo(23.5, 33); g.closePath(); }
  else if (v % 3 === 1) { g.moveTo(32, 18.5); g.lineTo(32, 38); g.moveTo(32, 25); g.lineTo(25, 19); g.moveTo(32, 25); g.lineTo(39, 19); }
  else { g.moveTo(23, 28); g.lineTo(32, 20); g.lineTo(41, 28); g.lineTo(32, 36); g.closePath(); g.moveTo(34, 28); g.arc(32, 28, 2, 0, TAU); }
  for (let i = 0; i < 12; i++) { const a = i * TAU / 12; g.moveTo(32 + Math.cos(a) * 12.6, 28 + Math.sin(a) * 12.6); g.lineTo(32 + Math.cos(a) * 15, 28 + Math.sin(a) * 15); }
}

const WALL_DECOR = {
  /** A burning torch in an iron sconce, with soot above it and its glow on the stone around. */
  // In the explore view the flame, cup and handle stand out from the wall as a sprite (see torchSprites),
  // so the wall is painted bare there; the battle walls paint the whole torch flat.
  torch: { room: 4, hall: 2, frames: TORCH_FRAMES,
    draw(g, v, f, k) {
      blob(g, 32, 4, 9, 9, 'rgba(10,6,4,.6)');                                                            // soot
      blob(g, 32, 12, 6, 10, 'rgba(10,6,4,.35)');
      roundRectPath(g, 28, 38.5, 8, 9.5, 1.2);                                                            // the wall plate
      const plate = g.createLinearGradient(28, 38.5, 36, 48);
      plate.addColorStop(0, IRON_CSS.lit); plate.addColorStop(1, IRON_CSS.dark);
      g.fillStyle = plate; g.fill(); g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 0.45; g.stroke();
      for (const [x, y] of [[29.6, 40], [34.4, 40], [29.6, 46.4], [34.4, 46.4]]) rivet(g, x, y, 0.6);
      blob(g, 34, 49, 5, 1.6, 'rgba(0,0,0,.4)');
      if (!k.bare) drawTorchBody(g);
    },
    shine(g, v, f, k) {
      const p = f / TORCH_FRAMES, pulse = 0.85 + 0.15 * Math.sin(p * TAU * 2);
      blob(g, 32, 20, 30 * pulse, 27 * pulse, 'rgba(255,170,80,.42)', 'rgba(255,140,60,0)');             // its light on the stone
      if (!k.bare) drawTorchFlame(g, f);
    } },

  /** A hanging banner in a heraldic colour: folds, a gold device and trim, a fringed swallowtail hem. */
  banner: { room: 2.2, hall: 0.4,
    draw(g, v) {
      const cloth = HERALDRY[v % HERALDRY.length], gold = '#d0a640', goldDark = '#7a5a1a';
      const outline = () => { g.beginPath(); g.moveTo(20, 5.5); g.lineTo(44, 5.5); g.lineTo(44, 47); g.lineTo(38, 51); g.lineTo(32, 45); g.lineTo(26, 51); g.lineTo(20, 47); g.closePath(); };
      g.save(); g.translate(1.6, 1.2); outline(); g.fillStyle = 'rgba(0,0,0,.4)'; g.fill(); g.restore();   // its shadow on the wall
      outline();
      const folds = g.createLinearGradient(20, 0, 44, 0);
      for (let i = 0; i <= 6; i++) folds.addColorStop(i / 6, css(scaleRgb(cloth, i % 2 ? 0.7 : 1.15 - i * 0.04)));
      g.fillStyle = folds; g.fill();
      const fall = g.createLinearGradient(0, 5, 0, 51); fall.addColorStop(0, 'rgba(255,255,255,.08)'); fall.addColorStop(1, 'rgba(0,0,0,.3)');
      g.fillStyle = fall; g.fill();
      g.save(); outline(); g.clip();
      g.strokeStyle = gold; g.lineWidth = 1.4; outline(); g.stroke();                                      // gold border
      g.restore();
      const device = () => {
        g.beginPath();
        if (v % 3 === 0) { g.arc(32, 25, 6.5, 0, TAU); g.moveTo(36, 25); g.arc(32, 25, 4, 0, TAU); }       // a ring
        else if (v % 3 === 1) { g.rect(30.6, 13, 2.8, 25); g.rect(25, 19.5, 14, 2.8); }                   // a sword-cross
        else for (const y0 of [28, 36]) { g.moveTo(23, y0 + 2); g.lineTo(32, y0 - 6); g.lineTo(41, y0 + 2); g.lineTo(41, y0 + 5); g.lineTo(32, y0 - 3); g.lineTo(23, y0 + 5); g.closePath(); }   // chevrons
      };
      device(); g.strokeStyle = goldDark; g.lineWidth = 1; g.stroke();
      device(); g.fillStyle = gold; g.fill('evenodd');
      g.save(); device(); g.clip('evenodd'); g.fillStyle = 'rgba(255,245,190,.45)'; g.fillRect(20, 10, 12, 30); g.restore();
      if (v % 3 === 0) { ball(g, 32, 25, 1.6, gold); drawStar(g, 32, 14, 2.2, gold); }
      for (let x = 20.5; x < 44; x += 1.4) {                                                              // fringe along the hem
        const y = x < 26 ? 47 + (x - 20) * 0.67 : x < 32 ? 51 - (x - 26) : x < 38 ? 45 + (x - 32) : 51 - (x - 38) * 0.67;
        limb(g, x, y, x + 0.2, y + 2.2, 0.5, gold);
      }
      limb(g, 15, 4.5, 49, 4.5, 2.2, '#5a3a1e'); limb(g, 15, 3.9, 49, 3.9, 0.6, '#9a6a3c');                // the rod
      for (const x of [15, 49]) { ball(g, x, 4.5, 2.2, goldDark); ball(g, x, 4.5, 1.8, gold); ball(g, x - 0.6, 3.9, 0.6, '#fff0b0'); }
      g.strokeStyle = goldDark; g.lineWidth = 0.6;
      for (const x of [21, 25, 29, 35, 39, 43]) { g.beginPath(); g.arc(x, 5.2, 1.1, 0, TAU); g.stroke(); }   // rings on the rod
    } },

  /** A painted heater shield, riveted and bossed, over two crossed swords. */
  shield: { room: 1.2, hall: 0.2,
    draw(g, v) {
      const sword = (ax, ay, bx, by) => {
        const len = Math.hypot(bx - ax, by - ay);
        g.save(); g.translate(ax, ay); g.rotate(Math.atan2(by - ay, bx - ax));
        g.save(); g.translate(1, 1.2); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, -1.6, len, 3.2); g.restore();   // shadow
        ball(g, 0, 0, 1.8, '#a07a2a'); ball(g, -0.4, -0.4, 0.7, '#ffe8a0');                              // pommel
        g.fillStyle = '#4a2a14'; g.fillRect(1.5, -1, 5, 2);
        for (let x = 2; x < 6.5; x += 1) limb(g, x, -1, x + 0.5, 1, 0.3, '#8a6a3a');                      // grip wrap
        limb(g, 6.8, -4, 6.8, 4, 1.6, '#b08a30'); ball(g, 6.8, -4, 0.9, '#d0a640'); ball(g, 6.8, 4, 0.9, '#d0a640');   // crossguard
        const blade = g.createLinearGradient(0, -1.6, 0, 1.6);
        blade.addColorStop(0, '#f0f2f8'); blade.addColorStop(0.5, '#b8bcc8'); blade.addColorStop(1, '#6a6e7a');
        g.fillStyle = blade; g.beginPath(); g.moveTo(7.6, -1.6); g.lineTo(len - 3, -1.6); g.lineTo(len, 0); g.lineTo(len - 3, 1.6); g.lineTo(7.6, 1.6); g.closePath(); g.fill();
        g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 0.35; g.stroke();
        limb(g, 8.5, 0, len - 4, 0, 0.5, 'rgba(60,64,76,.7)');                                            // fuller
        g.restore();
      };
      sword(13, 10, 51, 55); sword(51, 10, 13, 55);
      const outline = () => { g.beginPath(); g.moveTo(20, 15); g.lineTo(44, 15); g.lineTo(44, 31); g.bezierCurveTo(44, 41, 38, 47, 32, 50); g.bezierCurveTo(26, 47, 20, 41, 20, 31); g.closePath(); };
      g.save(); g.translate(1.8, 1.6); outline(); g.fillStyle = 'rgba(0,0,0,.45)'; g.fill(); g.restore();
      const a = HERALDRY[v % HERALDRY.length], b = v & 1 ? [218, 210, 190] : [206, 164, 64];
      outline(); g.fillStyle = css(a); g.fill();
      g.save(); outline(); g.clip();
      if (v % 2) { g.fillStyle = css(b); g.fillRect(32, 10, 14, 45); }                                     // halved down the middle
      g.fillStyle = css(v % 2 ? a : b); g.beginPath(); g.moveTo(18, 40); g.lineTo(32, 27); g.lineTo(46, 40); g.lineTo(46, 45); g.lineTo(32, 32); g.lineTo(18, 45); g.closePath(); g.fill();   // chevron
      for (let i = 0; i < 6; i++) limb(g, 22 + i * 4, 17, 20 + i * 4.5, 46, 0.25, 'rgba(0,0,0,.12)');     // wood grain under the paint
      const lit = g.createLinearGradient(20, 15, 44, 50);
      lit.addColorStop(0, 'rgba(255,255,255,.3)'); lit.addColorStop(0.5, 'rgba(255,255,255,0)'); lit.addColorStop(1, 'rgba(0,0,0,.35)');
      g.fillStyle = lit; g.fillRect(18, 13, 28, 40);
      g.restore();
      outline(); g.strokeStyle = '#6a6e7a'; g.lineWidth = 2.2; g.stroke();                                // steel rim
      outline(); g.strokeStyle = '#c8ccd8'; g.lineWidth = 0.6; g.stroke();
      for (const [x, y] of [[21.5, 16.5], [32, 16.5], [42.5, 16.5], [21.5, 30], [42.5, 30], [26, 44], [38, 44]]) rivet(g, x, y, 0.65);
      ball(g, 32, 31, 3.2, 'rgba(0,0,0,.45)'); ball(g, 31.7, 30.7, 3, '#9a9eaa'); ball(g, 30.8, 29.8, 1.2, '#f0f2f8');   // boss
    } },

  /** A bearded face carved in relief from the wall's own stone; some hold an iron ring, some have ember eyes. */
  mask: { room: 1, hall: 0.5, frames: 6,
    draw(g, v, f, k) {
      blob(g, 34, 30, 13, 15, 'rgba(0,0,0,.5)');                                                          // the relief's shadow
      const face = g.createRadialGradient(28, 21, 2, 32, 28, 15);
      face.addColorStop(0, stone(k, 1.65)); face.addColorStop(0.6, stone(k, 1.1)); face.addColorStop(1, stone(k, 0.55));
      g.fillStyle = face; g.beginPath(); g.ellipse(32, 28, 11, 13.5, 0, 0, TAU); g.fill();
      g.strokeStyle = stone(k, 0.4); g.lineWidth = 0.5; g.stroke();
      for (let i = 0; i < 9; i++) {                                                                       // curling hair round the face
        const a = Math.PI * (0.95 + i * 0.14), x = 32 + Math.cos(a) * 12, y = 28 + Math.sin(a) * 14.5;
        g.fillStyle = stone(k, i < 4 ? 1.4 : 0.9); g.beginPath(); g.ellipse(x, y, 3, 1.8, a + 1.2, 0, TAU); g.fill();
        g.strokeStyle = stone(k, 0.45); g.lineWidth = 0.35; g.stroke();
      }
      g.fillStyle = stone(k, 1.75);                                                                        // heavy brow
      g.beginPath(); g.moveTo(22.5, 22.5); g.quadraticCurveTo(27, 18.5, 31.5, 21.5); g.quadraticCurveTo(32, 20, 32.5, 21.5); g.quadraticCurveTo(37, 18.5, 41.5, 22.5); g.lineTo(41, 23.8); g.quadraticCurveTo(32, 21, 23, 23.8); g.closePath(); g.fill();
      for (const ex of [27.5, 36.5]) {                                                                    // deep sockets
        g.fillStyle = '#100a0a'; g.beginPath(); g.ellipse(ex, 25.6, 2.8, 1.9, 0, 0, TAU); g.fill();
        g.strokeStyle = stone(k, 0.5); g.lineWidth = 0.4; g.beginPath(); g.ellipse(ex, 26.4, 3.2, 2.2, 0, 0.2, Math.PI - 0.2); g.stroke();
      }
      g.fillStyle = stone(k, 1.45); g.beginPath(); g.moveTo(32, 23); g.lineTo(34.4, 31.5); g.quadraticCurveTo(32, 32.8, 29.6, 31.5); g.closePath(); g.fill();   // nose
      g.fillStyle = stone(k, 0.55); g.beginPath(); g.moveTo(32.6, 24); g.lineTo(34.4, 31.5); g.lineTo(32.6, 31.6); g.closePath(); g.fill();
      ball(g, 30.6, 31.4, 0.6, '#140c0c'); ball(g, 33.4, 31.4, 0.6, '#140c0c');
      blob(g, 25.5, 31, 3, 2.4, stone(k, 1.6, 0.6)); blob(g, 38.5, 31, 3, 2.4, stone(k, 0.6, 0.5));         // cheeks
      g.fillStyle = '#0e0808'; g.beginPath(); g.ellipse(32, 36.5, 3.6, 2.6, 0, 0, TAU); g.fill();            // open mouth
      g.strokeStyle = stone(k, 1.5); g.lineWidth = 0.9; g.beginPath(); g.ellipse(32, 36.5, 4, 3, 0, Math.PI * 0.1, Math.PI * 0.9); g.stroke();
      for (const s of [-1, 1]) { g.strokeStyle = stone(k, 1.3); g.lineWidth = 1.2; g.beginPath(); g.moveTo(32, 33.6); g.quadraticCurveTo(32 + s * 4, 33.2, 32 + s * 6.5, 36); g.stroke(); }   // moustache
      for (let i = -3; i <= 3; i++) { g.strokeStyle = stone(k, i < 0 ? 1.25 : 0.7); g.lineWidth = 0.7; g.beginPath(); g.moveTo(32 + i * 2.2, 39.5); g.quadraticCurveTo(32 + i * 2.4, 42.5, 32 + i * 1.4, 44.5); g.stroke(); }   // beard
      if (v & 1) {                                                                                         // an iron ring in its teeth
        g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 1.9; g.beginPath(); g.arc(32.5, 42.5, 4.6, 0, TAU); g.stroke();
        g.strokeStyle = IRON_CSS.mid; g.lineWidth = 1.5; g.beginPath(); g.arc(32, 42, 4.6, 0, TAU); g.stroke();
        g.strokeStyle = IRON_CSS.shine; g.lineWidth = 0.4; g.beginPath(); g.arc(32, 42, 4.6, Math.PI * 1.05, Math.PI * 1.6); g.stroke();
      }
      g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 0.4; g.beginPath(); g.moveTo(38, 18); g.lineTo(39.5, 22); g.lineTo(38.6, 26); g.stroke();   // a crack across the brow
    },
    shine(g, v, f) {
      if (v % 3 !== 2) return;                                                                            // ember eyes, smouldering
      const a = 0.75 + 0.25 * Math.sin(f / 6 * TAU);
      for (const ex of [27.5, 36.5]) { blob(g, ex, 25.6, 4.5, 3.5, `rgba(255,90,40,${0.55 * a})`); ball(g, ex, 25.6, 0.9, `rgba(255,200,120,${a})`); }
    } },

  /** A small arched niche with three candles guttering in their own wax. */
  candles: { room: 1.1, hall: 0.6, frames: 6,
    draw(g, v, f, k) {
      drawNiche(g, k, 32, 10, 18, 44, 0.25);
      g.fillStyle = '#d8ccb0'; g.beginPath(); g.ellipse(32, 43.6, 9, 1.2, 0, 0, TAU); g.fill();               // pooled wax
      for (const [x, tip] of [[26, 37], [32, 33], [38, 39]]) {
        const wax = g.createLinearGradient(x - 1.3, 0, x + 1.3, 0);
        wax.addColorStop(0, '#fff6e0'); wax.addColorStop(0.5, '#e6d8b8'); wax.addColorStop(1, '#a89878');
        g.fillStyle = wax; g.fillRect(x - 1.3, tip, 2.6, 44 - tip);
        g.fillStyle = '#f6ecd4'; g.beginPath(); g.ellipse(x, tip, 1.3, 0.45, 0, 0, TAU); g.fill();
        limb(g, x + 1, tip + 0.4, x + 1.1, tip + 2.5, 0.7, '#f0e4c8');                                   // a drip
        limb(g, x, tip, x, tip - 1, 0.35, '#1a1410');                                                     // wick
      }
    },
    shine(g, v, f) {
      const p = f / 6;
      blob(g, 32, 33, 15, 13, 'rgba(255,170,70,.5)', 'rgba(255,140,50,0)');
      [[26, 37], [32, 33], [38, 39]].forEach(([x, tip], i) => {
        const lean = Math.sin((p + i * 0.3) * TAU) * 0.6, hh = 4.2 + Math.sin((p * 2 + i * 0.37) * TAU) * 0.5;
        blob(g, x, tip - 2, 3.5, 4, 'rgba(255,200,110,.6)');
        paintFlame(g, x, tip - 0.6, 1.25, hh, lean);
      });
    } },

  /** A niche lined with stacked bones, a skull grinning from its ledge (some with crossed bones below). */
  skull: { room: 0.8, hall: 1.2,
    draw(g, v, f, k) {
      drawNiche(g, k, 32, 12, 14, 44, 0.16);
      for (let i = 0; i < 5; i++) {                                                                       // bones stacked at the back
        g.save(); g.translate(32, 22 + i * 3.6); g.rotate(i % 2 ? 0.06 : -0.05);
        limb(g, -9, 0, 9, 0, 1.6, 'rgba(110,100,80,.7)');
        for (const [e, c] of [[-9, 'rgba(120,110,90,.8)'], [9, 'rgba(100,90,70,.8)']]) { ball(g, e, -0.6, 1.1, c); ball(g, e, 0.6, 1.1, c); }
        g.restore();
      }
      if (v & 1) for (const s of [-1, 1]) {                                                               // crossed bones on the ledge
        g.save(); g.translate(32, 42.6); g.rotate(s * 0.35);
        limb(g, -8, 0, 8, 0, 1.5, '#cfc4a4'); for (const e of [-8, 8]) { ball(g, e, -0.7, 1, '#ddd2b2'); ball(g, e, 0.7, 1, '#ddd2b2'); }
        g.restore();
      }
      blob(g, 33.5, 37, 8, 6, 'rgba(0,0,0,.55)');
      const bone = g.createRadialGradient(29.5, 30, 1, 32, 34, 9);
      bone.addColorStop(0, '#fbf3dc'); bone.addColorStop(0.6, '#d6caa8'); bone.addColorStop(1, '#8a7e60');
      g.fillStyle = bone; g.beginPath(); g.ellipse(32, 33.5, 7, 6.8, 0, 0, TAU); g.fill();                   // cranium
      g.beginPath(); g.moveTo(27.6, 36); g.lineTo(28.5, 41.5); g.lineTo(35.5, 41.5); g.lineTo(36.4, 36); g.closePath(); g.fill();   // jaw
      g.strokeStyle = 'rgba(60,50,30,.6)'; g.lineWidth = 0.4; g.stroke();
      for (const ex of [29.3, 34.7]) { g.fillStyle = '#120c0a'; g.beginPath(); g.ellipse(ex, 34.4, 2.1, 2.3, ex < 32 ? 0.3 : -0.3, 0, TAU); g.fill(); }
      polygon(g, [[32, 36.3], [33, 38.6], [31, 38.6]], '#1a120e');                                         // nose
      g.fillStyle = '#f2e8cc'; g.fillRect(29, 39.2, 6, 1.8);
      for (let x = 29.8; x < 35; x += 1.05) limb(g, x, 39.2, x, 41, 0.3, '#3a2c20');                       // teeth
      limb(g, 28.6, 40.1, 35.4, 40.1, 0.3, '#3a2c20');
      g.strokeStyle = 'rgba(60,40,20,.7)'; g.lineWidth = 0.35; g.beginPath(); g.moveTo(31, 27); g.lineTo(32.4, 29.4); g.lineTo(31.6, 31); g.stroke();   // a crack in the crown
    } },

  /** Two chains (or one) hanging from rings on iron plates, ending in open shackles. */
  chains: { room: 0.8, hall: 1.4,
    draw(g, v) {
      for (const cx of v & 1 ? [32] : [22, 42]) {
        const sway = (cx - 32) * 0.08;
        roundRectPath(g, cx - 3.5, 6.5, 7, 5, 1); g.fillStyle = IRON_CSS.mid; g.fill(); g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 0.4; g.stroke();
        rivet(g, cx - 2.2, 9, 0.5); rivet(g, cx + 2.2, 9, 0.5);
        g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 1.3; g.beginPath(); g.arc(cx + 0.6, 12.6, 2.4, 0, TAU); g.stroke();
        g.strokeStyle = IRON_CSS.lit; g.lineWidth = 1; g.beginPath(); g.arc(cx, 12, 2.4, 0, TAU); g.stroke();
        for (let i = 0; i < 6; i++) {                                                                     // links: face on, then edge on
          const y = 15.5 + i * 3.4, x = cx + Math.sin(i / 5 * Math.PI) * sway;
          blob(g, x + 1, y + 1, 1.8, 2.4, 'rgba(0,0,0,.35)');
          if (i % 2 === 0) {
            g.strokeStyle = IRON_CSS.dark; g.lineWidth = 1.1; g.beginPath(); g.ellipse(x, y, 1.3, 2.2, 0, 0, TAU); g.stroke();
            g.strokeStyle = IRON_CSS.lit; g.lineWidth = 0.4; g.beginPath(); g.ellipse(x, y, 1.3, 2.2, 0, Math.PI * 0.9, Math.PI * 1.5); g.stroke();
          } else { limb(g, x, y - 2.2, x, y + 2.2, 1.3, IRON_CSS.dark); limb(g, x - 0.2, y - 2, x - 0.2, y + 1.6, 0.45, IRON_CSS.lit); }
        }
        const sy = 37.5;                                                                                  // the shackle, hanging open
        g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 2.2; g.beginPath(); g.arc(cx + 0.8, sy + 0.8, 3.6, -0.3, Math.PI + 0.9); g.stroke();
        g.strokeStyle = IRON_CSS.mid; g.lineWidth = 1.8; g.beginPath(); g.arc(cx, sy, 3.6, -0.3, Math.PI + 0.9); g.stroke();
        g.strokeStyle = IRON_CSS.lit; g.lineWidth = 0.5; g.beginPath(); g.arc(cx, sy, 3.6, Math.PI * 0.6, Math.PI + 0.8); g.stroke();
        rivet(g, cx + 3.4, sy - 1.2, 0.7);
        g.fillStyle = 'rgba(120,50,30,.35)'; g.beginPath(); g.ellipse(cx - 1, sy + 3, 2, 0.8, 0, 0, TAU); g.fill();   // rust
      }
      g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 0.35;                                               // tally scratches below
      for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(27 + i * 1.6, 48); g.lineTo(27.4 + i * 1.6, 53); g.stroke(); }
      g.beginPath(); g.moveTo(26.4, 49.5); g.lineTo(35.4, 51.8); g.stroke();
    } },

  /** An iron drain grate low on the wall, dark beyond, slime trickling to it; sometimes eyes watch from inside. */
  grate: { room: 0.4, hall: 1.2, frames: 6,
    draw(g, v) {
      const st = g.createLinearGradient(0, 12, 0, 40); st.addColorStop(0, 'rgba(30,50,25,0)'); st.addColorStop(1, 'rgba(30,50,25,.45)');
      g.fillStyle = st; g.beginPath(); g.moveTo(30, 12); g.quadraticCurveTo(28, 26, 26, 40); g.lineTo(38, 40); g.quadraticCurveTo(35, 26, 34, 12); g.closePath(); g.fill();   // damp stain
      const opening = () => { g.beginPath(); g.moveTo(17, 60); g.lineTo(17, 46); g.quadraticCurveTo(17, 38, 32, 38); g.quadraticCurveTo(47, 38, 47, 46); g.lineTo(47, 60); g.closePath(); };
      g.beginPath(); g.moveTo(14, 61); g.lineTo(14, 45); g.quadraticCurveTo(14, 35, 32, 35); g.quadraticCurveTo(50, 35, 50, 45); g.lineTo(50, 61); g.closePath();
      g.fillStyle = 'rgba(0,0,0,.25)'; g.fill();
      opening();
      const dark = g.createLinearGradient(0, 38, 0, 60); dark.addColorStop(0, '#08090c'); dark.addColorStop(1, '#141a14');
      g.fillStyle = dark; g.fill();
      g.save(); opening(); g.clip();
      g.fillStyle = 'rgba(60,90,50,.5)'; g.beginPath(); g.ellipse(32, 60, 14, 3, 0, 0, TAU); g.fill();          // sludge
      for (let x = 20; x <= 44; x += 4) { limb(g, x + 0.6, 38, x + 0.6, 61, 1.6, 'rgba(0,0,0,.6)'); limb(g, x, 38, x, 61, 1.5, IRON_CSS.mid); limb(g, x - 0.4, 38, x - 0.4, 61, 0.4, IRON_CSS.lit); }
      for (const y of [46, 53]) {
        limb(g, 17, y + 0.6, 47, y + 0.6, 1.4, 'rgba(0,0,0,.6)'); limb(g, 17, y, 47, y, 1.3, IRON_CSS.mid); limb(g, 17, y - 0.4, 47, y - 0.4, 0.35, IRON_CSS.lit);
        for (let x = 20; x <= 44; x += 4) rivet(g, x, y, 0.45);
      }
      g.restore();
      opening(); g.strokeStyle = IRON_CSS.dark; g.lineWidth = 2; g.stroke(); opening(); g.strokeStyle = IRON_CSS.lit; g.lineWidth = 0.5; g.stroke();
      for (const [x, y] of [[18.5, 44], [45.5, 44], [18.5, 58], [45.5, 58], [32, 39.4]]) rivet(g, x, y, 0.7);
      g.fillStyle = 'rgba(70,110,45,.75)'; g.beginPath(); g.moveTo(27, 60.5); g.quadraticCurveTo(32, 59.5, 37, 60.5); g.lineTo(38, 64); g.lineTo(26, 64); g.closePath(); g.fill();   // slime over the lip
      for (const x of [28, 33.5, 36]) { g.fillStyle = 'rgba(90,140,55,.8)'; g.beginPath(); g.ellipse(x, 62, 0.8, 1.5, 0, 0, TAU); g.fill(); }
    },
    shine(g, v, f) {
      if (v % 3 !== 1 || f === 3) return;                                                                 // eyes in the dark, blinking now and then
      for (const x of [26, 29]) { blob(g, x, 49.5, 1.8, 1.4, 'rgba(255,60,30,.5)'); ball(g, x, 49.5, 0.55, 'rgba(255,170,120,1)'); }
    } },

  /** A cobweb strung across the top corner; sometimes its spider waits by the hub, with dew on the threads. */
  cobweb: { room: 0.8, hall: 2,
    draw(g, v) {
      g.save(); if (v & 1) { g.translate(64, 0); g.scale(-1, 1); }
      blob(g, 0, 0, 30, 30, 'rgba(160,160,170,.12)');                                                     // dusty haze
      const angles = [0.08, 0.42, 0.78, 1.12, 1.48];
      g.strokeStyle = 'rgba(225,225,235,.75)'; g.lineWidth = 0.35;
      for (const a of angles) { g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * 34, Math.sin(a) * 34); g.stroke(); }
      for (const R of [5, 9.5, 14.5, 20, 26, 31]) {                                                       // threads sagging between the spokes
        g.beginPath();
        angles.forEach((a, i) => {
          const x = Math.cos(a) * R, y = Math.sin(a) * R;
          if (!i) { g.moveTo(x, y); return; }
          const m = (a + angles[i - 1]) / 2;
          g.quadraticCurveTo(Math.cos(m) * R * 0.82, Math.sin(m) * R * 0.82, x, y);
        });
        g.stroke();
      }
      g.strokeStyle = 'rgba(225,225,235,.4)'; g.beginPath(); g.moveTo(Math.cos(1.48) * 31, Math.sin(1.48) * 31); g.quadraticCurveTo(4, 38, 2, 44); g.stroke();   // a loose strand
      for (let i = 0; i < 9; i++) { const a = angles[i % 5] + 0.02, R = 7 + i * 2.7; ball(g, Math.cos(a) * R, Math.sin(a) * R, 0.4, 'rgba(240,248,255,.9)'); }   // dew
      if (v % 3 === 0) {                                                                                  // the spider
        const sx = Math.cos(0.8) * 12, sy = Math.sin(0.8) * 12;
        g.strokeStyle = '#1a1018'; g.lineWidth = 0.4;
        for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo(sx + s * (2 + i * 0.4), sy - 2 + i * 1.2, sx + s * (3.5 + i * 0.3), sy - 0.5 + i * 1.6); g.stroke(); }
        ball(g, sx, sy + 1.4, 1.6, '#2a1828'); ball(g, sx, sy - 0.4, 1, '#3a2438'); ball(g, sx - 0.5, sy + 0.9, 0.5, 'rgba(255,255,255,.35)');
      }
      g.restore();
    } },

  /** A long crack running down the wall, branching, its edges chipped, moss in its lower reaches. */
  crack: { room: 0.8, hall: 1.6,
    draw(g, v) {
      const rnd = seededRandom(v * 31 + 7), pts = [[30 + rnd() * 4, 1]];
      while (pts[pts.length - 1][1] < 56) { const [x, y] = pts[pts.length - 1]; pts.push([clamp(x + (rnd() - 0.5) * 6, 20, 44), y + 2.5 + rnd() * 3.5]); }
      const branch = (from, dx, n) => { const out = [from]; for (let i = 0; i < n; i++) { const [x, y] = out[out.length - 1]; out.push([x + dx * (1.6 + rnd() * 1.5), y + 1.5 + rnd() * 2.5]); } return out; };
      const lines = [pts, branch(pts[4], -1, 5), branch(pts[8], 1, 4), branch(pts[6], 1, 2)];
      for (const [col, off, wd] of [['rgba(255,255,255,.22)', 0.5, 0.9], ['rgba(0,0,0,.35)', -0.4, 1.8], ['rgba(8,4,4,.9)', 0, 0.9]]) {
        lines.forEach((L, li) => {
          g.strokeStyle = col; g.lineWidth = wd * (li ? 0.65 : 1); g.lineJoin = 'round'; g.beginPath();
          L.forEach(([x, y], i) => (i ? g.lineTo(x + off, y + off * 0.5) : g.moveTo(x + off, y + off * 0.5))); g.stroke();
        });
      }
      for (let i = 0; i < 6; i++) {                                                                       // chips knocked out along it
        const [x, y] = pts[Math.min(pts.length - 1, 2 + i * 2)];
        polygon(g, [[x - 1, y], [x + 0.8, y - 0.6], [x + 0.5, y + 1]], 'rgba(0,0,0,.55)');
      }
      for (let i = 0; i < 7; i++) {                                                                       // moss creeping out of it low down
        const [x, y] = pts[pts.length - 1 - (i % 4)];
        g.fillStyle = `rgba(60,${100 + i * 8},45,.55)`; g.beginPath(); g.ellipse(x + (rnd() - 0.5) * 3, y + (rnd() - 0.5) * 2, 1.4 + rnd(), 0.8, 0, 0, TAU); g.fill();
      }
    } },

  /** A rune circle cut into the stone, glowing and slowly pulsing, sparks running round its ring. */
  rune: { room: 0.4, hall: 0.4, frames: 6,
    draw(g, v, f, k) {
      g.lineCap = 'round'; g.lineJoin = 'round';
      g.save(); g.translate(0.5, 0.5); runeCircle(g, v); g.strokeStyle = 'rgba(255,255,255,.2)'; g.lineWidth = 1.6; g.stroke(); g.restore();
      runeCircle(g, v); g.strokeStyle = stone(k, 0.2); g.lineWidth = 1.6; g.stroke();
    },
    shine(g, v, f) {
      const col = [[170, 120, 255], [90, 230, 200], [255, 96, 70]][v % 3], p = f / 6, pulse = 0.7 + 0.3 * Math.sin(p * TAU);
      blob(g, 32, 28, 22, 22, css(col, 0.32 * pulse), css(col, 0));
      g.lineCap = 'round'; g.lineJoin = 'round';
      runeCircle(g, v); g.strokeStyle = css(col, 0.5 * pulse); g.lineWidth = 2.6; g.stroke();
      runeCircle(g, v); g.strokeStyle = css(mixRgb(col, [255, 255, 255], 0.55), 0.95); g.lineWidth = 0.9; g.stroke();
      for (let i = 0; i < 3; i++) {
        const a = p * TAU + i * TAU / 3;
        blob(g, 32 + Math.cos(a) * 13.8, 28 + Math.sin(a) * 13.8, 2.4, 2.4, css(mixRgb(col, [255, 255, 255], 0.6), 0.9));
      }
    } },
};

/**
 * The torch sprite, one per flame frame, painted finely. The flame always shows at full strength; the cup
 * and handle dim with distance, but never below what the flame's own light gives them.
 */
const TORCH_BOX = { x: 24, y: 2, w: 17, h: 43 }, TORCH_STANDOFF = 0.1, TORCH_RES = 5;
function torchSprites() {
  if (Ray.torchSprites) return Ray.torchSprites;
  const { x: bx, y: by, w, h } = TORCH_BOX, pw = w * TORCH_RES, ph = h * TORCH_RES;
  const layer = draw => {
    const c = document.createElement('canvas'); c.width = pw; c.height = ph;
    const g = c.getContext('2d'); g.scale(TORCH_RES, TORCH_RES); g.translate(-bx, -by); draw(g); return c;
  };
  const body = layer(drawTorchBody);
  Ray.torchSprites = Array.from({ length: TORCH_FRAMES }, (_, f) => {
    const flame = layer(g => drawTorchFlame(g, f));
    const levels = [];
    for (let k = 0; k <= 8; k++) {
      const c = document.createElement('canvas'); c.width = pw; c.height = ph;
      const g = c.getContext('2d');
      g.drawImage(body, 0, 0);
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = `rgba(8,5,12,${1 - Math.max(k / 8, 0.55)})`; g.fillRect(0, 0, pw, ph);
      g.fillStyle = 'rgba(255,150,60,.18)'; g.fillRect(0, 0, pw, ph);                                  // the flame's warm light on the iron
      g.globalCompositeOperation = 'source-over'; g.drawImage(flame, 0, 0);
      levels.push(c);
    }
    return { levels, aspect: w / h, height: h / 64, mount: by / 64 };
  });
  return Ray.torchSprites;
}

/**
 * A wall texture with a decoration painted on it (and what of it shines), built the first time it is seen.
 * Returns { tex: rgb bytes, glow: per-pixel shine 0–255 or null, size: its width and height in pixels }.
 */
function decoratedTexture(textures, cell, decor, frame, bare = false) {
  const cache = textures.decor || (textures.decor = {}), key = `${cell}:${decor.id}:${decor.v}:${frame}${bare ? ':bare' : ''}`;
  if (cache[key]) return cache[key];
  const base = textures[cell] || textures[MAP.WALL], avg = [0, 0, 0];
  for (let i = 0; i < base.length; i += 3) { avg[0] += base[i]; avg[1] += base[i + 1]; avg[2] += base[i + 2]; }
  for (let k = 0; k < 3; k++) avg[k] /= 4096;
  const R = DECOR_RES, sc = R / 64, art = WALL_DECOR[decor.id], info = { avg, bare }, hi = base.hi && R === HI_RES ? base.hi : null;
  // The wall's own stone, each texel doubled, then the decoration over it, then what shines.
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = R;
  const g = canvas.getContext('2d'), img = g.createImageData(R, R);
  for (let y = 0; y < R; y++) for (let x = 0; x < R; x++) {
    const s = hi ? (y * R + x) * 3 : (((y / sc) | 0) * 64 + ((x / sc) | 0)) * 3, i = (y * R + x) * 4, src = hi || base;
    img.data[i] = src[s]; img.data[i + 1] = src[s + 1]; img.data[i + 2] = src[s + 2]; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  g.save(); g.scale(sc, sc); art.draw(g, decor.v, frame, info); g.restore();
  let shine = null;
  if (art.shine) {
    shine = document.createElement('canvas'); shine.width = shine.height = R;
    const sg = shine.getContext('2d'); sg.scale(sc, sc); art.shine(sg, decor.v, frame, info);
    g.drawImage(shine, 0, 0);
  }
  const px = g.getImageData(0, 0, R, R).data, tex = new Uint8Array(R * R * 3);
  for (let p = 0; p < R * R; p++) { tex[p * 3] = px[p * 4]; tex[p * 3 + 1] = px[p * 4 + 1]; tex[p * 3 + 2] = px[p * 4 + 2]; }
  let glow = null;
  if (shine) {
    const sp = shine.getContext('2d').getImageData(0, 0, R, R).data;
    glow = new Uint8Array(R * R);
    let any = false;
    for (let p = 0; p < R * R; p++) if ((glow[p] = sp[p * 4 + 3])) any = true;
    if (!any) glow = null;
  }
  return (cache[key] = { tex, glow, size: R });
}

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

/* ---- The stairs ----
 * A stone archway on two pillars with torches guttering on both, set into the face of a stairs block.
 * Going down: its keystone carved with a downward sign, worn steps sinking between close stone walls
 * into the dark, a cold light breathing up from far below with mist and motes drifting up the steps.
 * Going up: an upward sign, steps climbing away into warm light falling from the floor above, with dust
 * drifting down through it. Animated in STAIRS_FRAMES.
 */
const STAIRS_FRAMES = 8;
const STAIRS = { cx: 70, spring: 50, rIn: 38, rOut: 50, pillarL: [10, 32], pillarR: [108, 130], steps: 7, deep: [70, 60] };

/** The arch's opening (the stairwell), as a path. */
function stairsOpening(g, h) {
  const S = STAIRS;
  g.beginPath(); g.moveTo(S.cx - S.rIn, h); g.lineTo(S.cx - S.rIn, S.spring); g.arc(S.cx, S.spring, S.rIn, Math.PI, 0); g.lineTo(S.cx + S.rIn, h); g.closePath();
}

/** Where step i (0 nearest) sits: its tread's top, its riser's bottom, and how far in from each side. */
function stairStep(i, h) {
  const t = i / STAIRS.steps, top = h - 10 - i * 9.5 + i * i * 0.35, inset = 4 + i * 4.2;
  return { top, bottom: top + 9.5 - i * 0.6, inset, fade: 1 - t * 0.85 };
}

/** The sign carved in the keystone: a double chevron pointing the way the stairs go. */
function keystoneSign(g, cx, kt, up) {
  const a = up ? 8 : 4, b = up ? 4 : 8;
  g.beginPath();
  for (const o of [0, 4]) { g.moveTo(cx - 3.5, kt + a + o); g.lineTo(cx, kt + b + o); g.lineTo(cx + 3.5, kt + a + o); }
  g.stroke();
}

/** Where step i (0 nearest) of the stairs up sits: its riser's top and bottom, and how far in from each side. */
function riseStep(i, h) {
  const bottom = h - 1 - i * 10.2 + i * i * 0.32, inset = 3 + i * 4.4;
  return { bottom, top: bottom - (10.2 - i * 0.62), inset, lit: 0.55 + i * 0.09 };
}
const RISE_STEPS = 8;

/** The stairwell of the stairs up: steps climbing away between stone walls toward light from above. */
function paintStairwellUp(g, h, rnd) {
  const S = STAIRS, cx = S.cx, L = cx - S.rIn, R = cx + S.rIn, last = riseStep(RISE_STEPS - 1, h);
  const sky = g.createLinearGradient(0, S.spring - S.rIn, 0, h);                   // light falling from above, dark below
  sky.addColorStop(0, '#7a5a3a'); sky.addColorStop(0.35, '#3a2c24'); sky.addColorStop(1, '#16121a');
  g.fillStyle = sky; g.fillRect(L, S.spring - S.rIn, S.rIn * 2, h);
  for (const side of [-1, 1]) {                                                    // the side walls, rising away
    const x0 = side < 0 ? L : R, xi = side < 0 ? L + last.inset : R - last.inset;
    g.beginPath(); g.moveTo(x0, S.spring - S.rIn); g.lineTo(xi, S.spring - S.rIn); g.lineTo(xi, last.top); g.lineTo(x0, h); g.closePath();
    const wall = g.createLinearGradient(0, S.spring - S.rIn, 0, h);
    wall.addColorStop(0, side < 0 ? '#6a5446' : '#54443a'); wall.addColorStop(0.5, side < 0 ? '#3e3644' : '#2e2834'); wall.addColorStop(1, '#141018');
    g.fillStyle = wall; g.fill();
    g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 0.6;                           // block courses climbing with the steps
    for (let k = 1; k < 7; k++) { const t = k / 7; g.beginPath(); g.moveTo(x0, mix(S.spring - S.rIn, h, t)); g.lineTo(xi, mix(S.spring - S.rIn, last.top, t)); g.stroke(); }
  }
  // The stairwell's ceiling, sloping up out of sight.
  const lid = g.createLinearGradient(0, S.spring - S.rIn, 0, last.top);
  lid.addColorStop(0, 'rgba(20,14,12,.85)'); lid.addColorStop(1, 'rgba(20,14,12,0)');
  g.fillStyle = lid; g.fillRect(L + last.inset, S.spring - S.rIn, (S.rIn - last.inset) * 2, last.top - S.spring + S.rIn);
  for (let i = RISE_STEPS - 1; i >= 0; i--) {                                      // steps, far (high) to near (low)
    const s = riseStep(i, h), x0 = L + s.inset, x1 = R - s.inset;
    const riser = g.createLinearGradient(0, s.top, 0, s.bottom);
    riser.addColorStop(0, shadeHex('#8a7a70', s.lit)); riser.addColorStop(1, shadeHex('#4a4048', s.lit));
    g.fillStyle = riser; g.fillRect(x0, s.top, x1 - x0, s.bottom - s.top);
    const tread = Math.max(0, 3.4 - i * 0.7);                                      // the near treads still show from above
    if (tread > 0.3) { g.fillStyle = shadeHex('#b0a294', s.lit); g.fillRect(x0, s.top - tread, x1 - x0, tread); }
    g.fillStyle = `rgba(255,220,170,${0.1 + i * 0.03})`; g.fillRect(x0, s.top, x1 - x0, 1);   // the nosing catches the light
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x0, s.bottom - 1, x1 - x0, 1);
    for (let k = 0; k < 2; k++) { const jx = x0 + (x1 - x0) * (0.33 + k * 0.33 + (rnd() - 0.5) * 0.1); limb(g, jx, s.top, jx, s.bottom, 0.5, 'rgba(0,0,0,.35)'); }
    const wear = g.createRadialGradient(cx, s.top, 1, cx, s.top, (x1 - x0) / 2);   // worn smooth in the middle
    wear.addColorStop(0, 'rgba(255,240,210,.14)'); wear.addColorStop(1, 'rgba(255,240,210,0)');
    g.fillStyle = wear; g.fillRect(x0, s.top - tread, x1 - x0, tread + 3);
    if (i < 3 && rnd() < 0.8) polygon(g, [[x0 + 2, s.top], [x0 + 6, s.top], [x0 + 3, s.top + 2.4]], 'rgba(0,0,0,.45)');   // a chipped corner
  }
  for (let k = 0; k < 6; k++) ball(g, L + 6 + rnd() * (S.rIn * 2 - 12), h - 2 - rnd() * 3, 0.5 + rnd() * 0.6, 'rgba(30,26,36,.8)');   // grit
}

function paintStairs(g, w, h, f, up = false) {
  const S = STAIRS, cx = S.cx, rnd = seededRandom(303);
  // Shadow at the foot of the pillars.
  g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(6, h - 2, w - 12, 2);
  blob(g, cx, h - 3, 66, 6, 'rgba(0,0,0,.4)');

  // The stairwell: dark walls closing in, steps going down into black (or climbing toward the light).
  g.save(); stairsOpening(g, h); g.clip();
  if (up) { paintStairwellUp(g, h, rnd); g.restore(); } else {
  const pit = g.createLinearGradient(0, S.spring - S.rIn, 0, h);
  pit.addColorStop(0, '#06050a'); pit.addColorStop(0.55, '#0e0c14'); pit.addColorStop(1, '#1a1622');
  g.fillStyle = pit; g.fillRect(cx - S.rIn, S.spring - S.rIn, S.rIn * 2, h);
  const L = cx - S.rIn, R = cx + S.rIn;
  for (const side of [-1, 1]) {                                                        // the side walls, receding
    const x0 = side < 0 ? L : R, last = stairStep(S.steps - 1, h);
    const xi = side < 0 ? L + last.inset : R - last.inset;
    g.beginPath(); g.moveTo(x0, S.spring - S.rIn * 0.4); g.lineTo(xi, last.top - 30); g.lineTo(xi, last.bottom); g.lineTo(x0, h); g.closePath();
    const wall = g.createLinearGradient(x0, 0, xi, 0);
    wall.addColorStop(0, side < 0 ? '#3e3848' : '#2a2632'); wall.addColorStop(1, '#0c0a10');
    g.fillStyle = wall; g.fill();
    g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 0.6;                               // block courses running away
    for (let k = 1; k < 6; k++) {
      const yy0 = mix(S.spring - S.rIn * 0.4, h, k / 6), yy1 = mix(last.top - 30, last.bottom, k / 6);
      g.beginPath(); g.moveTo(x0, yy0); g.lineTo(xi, yy1); g.stroke();
    }
  }
  for (let i = S.steps - 1; i >= 0; i--) {                                              // steps, far to near
    const s = stairStep(i, h), x0 = L + s.inset, x1 = R - s.inset, tread = 3.6 - i * 0.25;
    const riser = g.createLinearGradient(0, s.top + tread, 0, s.bottom);
    riser.addColorStop(0, shadeHex('#5a5466', s.fade)); riser.addColorStop(1, shadeHex('#2e2a36', s.fade));
    g.fillStyle = riser; g.fillRect(x0, s.top + tread, x1 - x0, s.bottom - s.top - tread);
    g.fillStyle = shadeHex('#9a94a8', s.fade); g.fillRect(x0, s.top, x1 - x0, tread);    // the lit tread
    g.fillStyle = `rgba(0,0,0,${0.35 * s.fade})`; g.fillRect(x0, s.top + tread, x1 - x0, 0.8);   // its nosing's shadow
    const wear = g.createRadialGradient(cx, s.top + tread / 2, 1, cx, s.top + tread / 2, (x1 - x0) / 2);   // worn hollow in the middle
    wear.addColorStop(0, `rgba(255,255,255,${0.12 * s.fade})`); wear.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = wear; g.fillRect(x0, s.top, x1 - x0, tread);
    for (let k = 0; k < 3; k++) { const jx = x0 + (x1 - x0) * (0.25 + k * 0.25 + (rnd() - 0.5) * 0.1); limb(g, jx, s.top + tread, jx, s.bottom, 0.5, `rgba(0,0,0,${0.4 * s.fade})`); }
    if (i < 3 && rnd() < 0.8) polygon(g, [[x1 - 6, s.top], [x1 - 2, s.top], [x1 - 3, s.top + 2.4]], 'rgba(0,0,0,.5)');   // a chipped corner
    if (i < 2) for (let k = 0; k < 4; k++) ball(g, x0 + 3 + rnd() * (x1 - x0 - 6), s.top + 0.8 + rnd() * 1.6, 0.5 + rnd() * 0.5, 'rgba(30,26,36,.8)');   // grit
  }
  g.restore();
  }

  // The pillars: stacked blocks on a plinth, under a moulded capital.
  for (const [x0, x1] of [S.pillarL, S.pillarR]) {
    g.save(); g.beginPath(); g.rect(x0, S.spring - 6, x1 - x0, h - (S.spring - 6)); g.clip();
    paintStoneFace(g, x0, S.spring - 6, x1, h, rnd, 4, 1, 0.92); g.restore();
    g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 1; g.strokeRect(x0, S.spring - 6, x1 - x0, h - (S.spring - 6));
    const plinth = g.createLinearGradient(0, h - 12, 0, h);
    plinth.addColorStop(0, STONE.light); plinth.addColorStop(1, STONE.dark);
    g.fillStyle = plinth; g.fillRect(x0 - 3, h - 12, x1 - x0 + 6, 12); g.strokeRect(x0 - 3, h - 12, x1 - x0 + 6, 12);
    limb(g, x0 - 2, h - 11.4, x1 + 2, h - 11.4, 0.6, 'rgba(255,255,255,.3)');
    g.fillStyle = STONE.light; g.fillRect(x0 - 3, S.spring - 10, x1 - x0 + 6, 5); g.strokeRect(x0 - 3, S.spring - 10, x1 - x0 + 6, 5);   // capital
    g.fillStyle = STONE.base; g.fillRect(x0 - 1.5, S.spring - 5, x1 - x0 + 3, 2.5);
    for (let k = 0; k < 5; k++) {                                                       // moss and rubble at the foot
      g.fillStyle = `rgba(70,${110 + rnd() * 40},50,.55)`; g.beginPath(); g.ellipse(x0 + rnd() * (x1 - x0), h - 12 + rnd() * 2, 2 + rnd() * 2, 1 + rnd(), 0, 0, TAU); g.fill();
    }
    paintCrack(g, x0 + 6 + rnd() * 8, S.spring + 4, 5, rnd, x0 < cx ? 1 : -1);
  }
  for (const [x, y, r] of [[6, h - 2.5, 2.4], [11, h - 1.8, 1.6], [134, h - 2.2, 2.2]]) { ball(g, x + 0.4, y + 0.4, r, 'rgba(0,0,0,.5)'); ball(g, x, y, r, STONE.base); ball(g, x - r * 0.3, y - r * 0.3, r * 0.4, STONE.light); }

  // The arch: a ring of wedge-shaped stones, a keystone standing proud.
  const n = 9;
  for (let i = 0; i < n; i++) {
    if (i === (n - 1) / 2) continue;
    const a0 = Math.PI + i * Math.PI / n, a1 = a0 + Math.PI / n;
    g.beginPath(); g.arc(cx, S.spring, S.rOut, a0, a1); g.arc(cx, S.spring, S.rIn, a1, a0, true); g.closePath();
    const mid = (a0 + a1) / 2, tone = 0.85 + (i % 2) * 0.12 + (Math.cos(mid) < 0 ? 0.1 : -0.05);
    const vg = g.createLinearGradient(cx + Math.cos(mid) * S.rIn, S.spring + Math.sin(mid) * S.rIn, cx + Math.cos(mid) * S.rOut, S.spring + Math.sin(mid) * S.rOut);
    vg.addColorStop(0, shadeHex(STONE.light, tone)); vg.addColorStop(1, shadeHex(STONE.base, tone));
    g.fillStyle = vg; g.fill(); g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 0.9; g.stroke();
    for (let k = 0; k < 4; k++) { const a = a0 + rnd() * (a1 - a0), r = S.rIn + 2 + rnd() * 9; ball(g, cx + Math.cos(a) * r, S.spring + Math.sin(a) * r, 0.4 + rnd() * 0.4, rnd() < 0.5 ? 'rgba(0,0,0,.3)' : 'rgba(255,255,255,.15)'); }
  }
  g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 0.8; g.beginPath(); g.arc(cx, S.spring, S.rIn + 0.6, Math.PI * 1.05, Math.PI * 1.6); g.stroke();   // lit inner edge
  // Keystone, with a chevron carved in it pointing the way the stairs go.
  const kt = S.spring - S.rOut - 4, kb = S.spring - S.rIn + 3;
  polygon(g, [[cx - 7.5, kt], [cx + 7.5, kt], [cx + 5, kb], [cx - 5, kb]], STONE.light, 'rgba(0,0,0,.65)', 1);
  polygon(g, [[cx - 7.5, kt], [cx - 5, kb], [cx - 3.5, kb], [cx - 5.5, kt]], 'rgba(255,255,255,.15)');
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = '#1e1828'; g.lineWidth = 1.6; keystoneSign(g, cx, kt, up);
  // A cobweb in the corner between the arch and the left pillar.
  g.save(); g.translate(S.pillarL[1], S.spring - 10); g.strokeStyle = 'rgba(220,220,230,.45)'; g.lineWidth = 0.35;
  for (const a of [-0.2, 0.35, 0.9]) { g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * 12, Math.sin(a) * 12); g.stroke(); }
  for (const r of [4, 8, 11]) { g.beginPath(); g.moveTo(Math.cos(-0.2) * r, Math.sin(-0.2) * r); g.quadraticCurveTo(Math.cos(0.1) * r * 0.8, Math.sin(0.1) * r * 0.8, Math.cos(0.35) * r, Math.sin(0.35) * r); g.quadraticCurveTo(Math.cos(0.62) * r * 0.8, Math.sin(0.62) * r * 0.8, Math.cos(0.9) * r, Math.sin(0.9) * r); g.stroke(); }
  g.restore();

  // Torch brackets on the pillars (their flames are in the glow).
  for (const x of [21, 119]) {
    roundRectPath(g, x - 3, 64, 6, 8, 1); g.fillStyle = IRON_CSS.mid; g.fill(); g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 0.5; g.stroke();
    rivet(g, x, 66, 0.6); rivet(g, x, 70, 0.6);
    limb(g, x, 64, x, 58, 1.6, IRON_CSS.dark);
    g.fillStyle = IRON_CSS.mid; g.beginPath(); g.moveTo(x - 4.5, 54); g.lineTo(x + 4.5, 54); g.lineTo(x + 2, 58.5); g.lineTo(x - 2, 58.5); g.closePath(); g.fill(); g.stroke();
    limb(g, x - 4.6, 54, x + 4.6, 54, 1, IRON_CSS.lit);
    blob(g, x, 44, 7, 9, 'rgba(10,6,4,.45)');                                           // soot on the stone above
  }
}

/** What glows at the stairs: light breathing up from the depths, mist and motes on the steps, the torches. */
function paintStairsGlow(g, w, h, f, up = false) {
  const S = STAIRS, cx = S.cx, p = f, pulse = 0.5 + 0.5 * Math.sin(p * TAU);
  g.save(); stairsOpening(g, h); g.clip();
  if (up) {
    // Warm light falling down the stairs from the floor above, dust drifting through it.
    const last = riseStep(RISE_STEPS - 1, h);
    blob(g, cx, S.spring - S.rIn * 0.5, 34 + pulse * 4, 26 + pulse * 3, `rgba(255,200,130,${0.3 + 0.1 * pulse})`, 'rgba(255,190,120,0)');
    const shaft = g.createLinearGradient(0, S.spring - S.rIn, 0, h);
    shaft.addColorStop(0, `rgba(255,210,150,${0.22 + 0.06 * pulse})`); shaft.addColorStop(1, 'rgba(255,210,150,0)');
    g.fillStyle = shaft; g.beginPath(); g.moveTo(cx - 10, S.spring - S.rIn); g.lineTo(cx + 18, S.spring - S.rIn); g.lineTo(cx + 34, h); g.lineTo(cx - 14, h); g.closePath(); g.fill();
    for (let i = RISE_STEPS - 1; i >= RISE_STEPS - 5; i--) {                       // the light on the upper steps' edges
      const s = riseStep(i, h);
      g.fillStyle = `rgba(255,215,160,${(0.18 + 0.08 * pulse) * (i - RISE_STEPS + 6) / 5})`; g.fillRect(cx - S.rIn + s.inset, s.top - 0.5, (S.rIn - s.inset) * 2, 1.4);
    }
    for (let k = 0; k < 7; k++) {                                                  // dust motes sinking through the light
      const q = (p + k / 7) % 1, x = cx - 12 + k * 5 + Math.sin((q * 2 + k) * TAU) * 3, y = mix(last.top - 6, h - 20, q);
      ball(g, x, y, 0.7, `rgba(255,235,200,${0.8 * Math.sin(q * Math.PI)})`);
    }
  } else {
  const far = stairStep(S.steps - 1, h);
  blob(g, cx, far.top + 2, 30 + pulse * 6, 20 + pulse * 4, `rgba(120,140,255,${0.32 + 0.15 * pulse})`, 'rgba(100,120,255,0)');
  blob(g, cx, far.top + 4, 12, 5, `rgba(190,200,255,${0.5 + 0.2 * pulse})`);
  for (let k = 0; k < 3; k++) {                                                          // mist creeping up the steps
    const q = (p + k / 3) % 1, y = mix(far.top + 6, h - 10, 1 - q), x = cx + Math.sin((q + k) * TAU) * 8;
    blob(g, x, y, 22 + q * 10, 3 + q * 2, `rgba(170,180,230,${0.22 * Math.sin(q * Math.PI)})`);
  }
  for (let k = 0; k < 6; k++) {                                                          // motes of the cold light rising
    const q = (p + k / 6) % 1, x = cx - 20 + k * 8 + Math.sin((q * 2 + k) * TAU) * 2.5, y = far.top + 6 - q * 34;
    ball(g, x, y, 0.8, `rgba(210,220,255,${0.9 * Math.sin(q * Math.PI)})`);
  }
  // The light catching the far steps' edges.
  for (let i = S.steps - 1; i >= S.steps - 4; i--) {
    const s = stairStep(i, h);
    g.fillStyle = `rgba(150,165,255,${(0.22 + 0.1 * pulse) * (i - S.steps + 5) / 4})`; g.fillRect(cx - S.rIn + s.inset, s.top, (S.rIn - s.inset) * 2, 1.2);
  }
  }
  g.restore();
  // Torch flames, flickering out of step with each other, their warm light on the pillars.
  [21, 119].forEach((x, i) => {
    const q = (p + i * 0.45) % 1, sway = Math.sin(q * TAU), tall = 12 + Math.sin(q * TAU * 2) * 1.5;
    blob(g, x, 46, 20, 22, 'rgba(255,160,70,.32)', 'rgba(255,140,60,0)');
    paintFlame(g, x, 54.2, 3.4, tall, sway * 1.6);
    ball(g, x, 53.4, 1.6, 'rgba(255,250,225,.9)');
    for (let k = 0; k < 2; k++) { const r = (q + k / 2) % 1; ball(g, x + Math.sin((r + k) * 6) * 2, 40 - r * 10, 0.4 * (1 - r) + 0.2, `rgba(255,200,90,${1 - r})`); }
  });
  // The keystone's sign glows faintly.
  const kt = S.spring - S.rOut - 4;
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = up ? `rgba(255,200,120,${0.35 + 0.3 * pulse})` : `rgba(150,170,255,${0.35 + 0.3 * pulse})`; g.lineWidth = 1;
  keystoneSign(g, cx, kt, up);
}

/**
 * The face of a stairs block, looking onto its landing: the archway painted over the wall's own stone,
 * at a fine resolution (the stairs are seen close and head on), with what glows as its light map.
 * One per direction and frame, made the first time it is seen.
 */
const STAIRS_FACE_RES = 256;
function stairsFace(textures, up, frame) {
  const cache = textures.stairsFaces || (textures.stairsFaces = {}), key = (up ? 'u' : 'd') + frame;
  if (cache[key]) return cache[key];
  const R = STAIRS_FACE_RES, base = textures[MAP.WALL], src = base.hi || base, ss = base.hi ? HI_RES : 64, k = R / ss;
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = R;
  const g = canvas.getContext('2d'), img = g.createImageData(R, R);
  for (let y = 0; y < R; y++) for (let x = 0; x < R; x++) {
    const s = (((y / k) | 0) * ss + ((x / k) | 0)) * 3, i = (y * R + x) * 4;
    img.data[i] = src[s]; img.data[i + 1] = src[s + 1]; img.data[i + 2] = src[s + 2]; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const W = 140, H = 130, sc = R / W, place = c => { c.translate(0, R - H * sc); c.scale(sc, sc); };
  g.save(); place(g); paintStairs(g, W, H, frame / STAIRS_FRAMES, up); g.restore();
  const shine = document.createElement('canvas'); shine.width = shine.height = R;
  const sg = shine.getContext('2d'); place(sg); paintStairsGlow(sg, W, H, frame / STAIRS_FRAMES, up);
  g.drawImage(shine, 0, 0);
  const px = g.getImageData(0, 0, R, R).data, sp = sg.getImageData(0, 0, R, R).data;
  const tex = new Uint8Array(R * R * 3), glow = new Uint8Array(R * R);
  for (let p = 0; p < R * R; p++) { tex[p * 3] = px[p * 4]; tex[p * 3 + 1] = px[p * 4 + 1]; tex[p * 3 + 2] = px[p * 4 + 2]; glow[p] = sp[p * 4 + 3]; }
  return (cache[key] = { tex, glow, size: R });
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

/* ---- The ancient shrine ----
 * Two worn steps up to a carved altar, a tall stele behind it with a sigil cut into the stone (its top
 * broken away, ivy creeping up one side), candles guttering at both ends of the altar, and over it all a
 * violet crystal floating, bobbing slowly, with runes circling it and light pouring down onto the altar.
 * Animated in SHRINE_FRAMES; the crystal's light, the runes and the candle flames stay bright in the dark.
 */
const SHRINE_FRAMES = 12;
const SHRINE = { cx: 60, sigilY: 40, crystalY: 40, slabY: 68, altarTop: 76, altarBot: 104 };
const STONE = { base: '#6a6378', dark: '#3a3446', light: '#a49eb2', joint: 'rgba(20,16,28,.6)' };
const SHRINE_CANDLES = [[33, 10], [38.5, 14], [43.5, 7], [76.5, 8], [81.5, 13], [87, 9]];   // x, height

/** A face of dressed stone: shaded across, cut into staggered blocks, pitted and flecked. */
function paintStoneFace(g, x0, y0, x1, y1, rnd, rows, cols, tone = 1) {
  const grad = g.createLinearGradient(x0, y0, x1, y1);
  grad.addColorStop(0, shadeHex(STONE.light, tone)); grad.addColorStop(0.45, shadeHex(STONE.base, tone)); grad.addColorStop(1, shadeHex(STONE.dark, tone));
  g.fillStyle = grad; g.fillRect(x0, y0, x1 - x0, y1 - y0);
  const rh = (y1 - y0) / rows, cw = (x1 - x0) / cols;
  for (let r = 0; r < rows; r++) {
    const y = y0 + r * rh;
    if (r) { limb(g, x0, y, x1, y, 0.9, STONE.joint); limb(g, x0, y + 0.9, x1, y + 0.9, 0.4, 'rgba(255,255,255,.12)'); }
    for (let c = 1; c < cols + 1; c++) {
      const x = x0 + (c - (r % 2 ? 0.5 : 0)) * cw;
      if (x <= x0 + 1 || x >= x1 - 1) continue;
      limb(g, x, y, x, y + rh, 0.9, STONE.joint); limb(g, x + 0.9, y + 0.5, x + 0.9, y + rh - 0.5, 0.4, 'rgba(255,255,255,.1)');
    }
  }
  for (let i = 0; i < (x1 - x0) * (y1 - y0) / 40; i++) ball(g, x0 + rnd() * (x1 - x0), y0 + rnd() * (y1 - y0), 0.3 + rnd() * 0.5, rnd() < 0.55 ? 'rgba(0,0,0,.28)' : 'rgba(255,255,255,.12)');
}

/** A crack wandering across stone from (x, y), with a lit lower lip. */
function paintCrack(g, x, y, steps, rnd, dir = 1) {
  const pts = [[x, y]];
  for (let i = 0; i < steps; i++) { const [px, py] = pts[pts.length - 1]; pts.push([px + (rnd() * 4 - 1) * dir, py + 2 + rnd() * 3]); }
  for (const [col, off, wd] of [['rgba(255,255,255,.18)', 0.7, 0.6], ['rgba(10,6,16,.75)', 0, 0.8]]) {
    g.strokeStyle = col; g.lineWidth = wd; g.beginPath();
    pts.forEach(([px, py], i) => (i ? g.lineTo(px + off, py + off) : g.moveTo(px + off, py + off)));
    g.stroke();
  }
}

/** The sigil cut into the stele: two rings, eight ticks and a triangle within. */
function sigilPath(g, cx, cy) {
  g.beginPath(); g.arc(cx, cy, 16, 0, TAU); g.moveTo(cx + 11, cy); g.arc(cx, cy, 11, 0, TAU);
  for (let i = 0; i < 8; i++) { const a = i * TAU / 8; g.moveTo(cx + Math.cos(a) * 11, cy + Math.sin(a) * 11); g.lineTo(cx + Math.cos(a) * 16, cy + Math.sin(a) * 16); }
  for (let i = 0; i <= 3; i++) { const a = -Math.PI / 2 + i * TAU / 3, x = cx + Math.cos(a) * 9, y = cy + Math.sin(a) * 9; i ? g.lineTo(x, y) : g.moveTo(x, y); }
}

const shrineBob = f => Math.sin(f * TAU) * 2.2;

function paintShrine(g, w, h, f) {
  const S = SHRINE, cx = S.cx, rnd = seededRandom(77);
  // Shadow where the lowest step meets the floor.
  const sh = g.createRadialGradient(cx, h - 4, 20, cx, h - 4, 64);
  sh.addColorStop(0, 'rgba(0,0,0,.55)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
  g.save(); g.translate(cx, h - 4); g.scale(1, 0.14); g.fillStyle = sh; g.beginPath(); g.arc(0, 0, 64, 0, TAU); g.fill(); g.restore();

  // The stele behind the altar: a round-topped slab, its upper right corner broken off.
  g.save();
  g.beginPath(); g.moveTo(30, 100); g.lineTo(30, 30); g.quadraticCurveTo(30, 8, 60, 8); g.lineTo(70, 8.6);
  g.lineTo(74, 13); g.lineTo(78, 11); g.lineTo(83, 17); g.lineTo(86, 16); g.lineTo(90, 23); g.lineTo(90, 100); g.closePath();
  g.fillStyle = STONE.dark; g.fill(); g.strokeStyle = 'rgba(0,0,0,.65)'; g.lineWidth = 1.3; g.stroke();
  g.clip();
  paintStoneFace(g, 30, 8, 90, 100, rnd, 5, 2, 0.88);
  const round = g.createLinearGradient(30, 0, 90, 0);                                     // worn rounded edges
  round.addColorStop(0, 'rgba(255,255,255,.12)'); round.addColorStop(0.15, 'rgba(0,0,0,0)'); round.addColorStop(0.85, 'rgba(0,0,0,0)'); round.addColorStop(1, 'rgba(0,0,0,.35)');
  g.fillStyle = round; g.fillRect(30, 8, 60, 92);
  g.restore();
  polygon(g, [[70, 8.6], [74, 13], [78, 11], [83, 17], [86, 16], [90, 23], [88, 24], [84, 19], [79, 14], [75, 16]], shadeHex(STONE.light, 0.8));   // the raw broken face
  // The sigil, cut deep: a dark groove with a lit lower edge.
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.save(); g.translate(0.6, 0.6); sigilPath(g, cx, S.sigilY); g.strokeStyle = 'rgba(255,255,255,.2)'; g.lineWidth = 2; g.stroke(); g.restore();
  sigilPath(g, cx, S.sigilY); g.strokeStyle = '#1e1828'; g.lineWidth = 2; g.stroke();
  // Old carved script in rows under the sigil, half worn away.
  g.fillStyle = 'rgba(20,14,28,.55)';
  for (let row = 0; row < 3; row++) for (let i = 0; i < 7; i++) {
    if (rnd() < 0.25) continue;
    const x = 38 + i * 6.6, y = 62 + row * 5;
    g.fillRect(x, y, 1, 3); if (rnd() < 0.6) g.fillRect(x - 1.2, y + (rnd() < 0.5 ? 0 : 2), 3.4, 0.9);
  }
  paintCrack(g, 46, 12, 6, rnd, 1); paintCrack(g, 80, 50, 5, rnd, -1);
  // Ivy climbing the stele's left side.
  g.strokeStyle = '#2a4a22'; g.lineWidth = 1.2;
  g.beginPath(); g.moveTo(31, 100); g.bezierCurveTo(26, 80, 38, 66, 31, 50); g.bezierCurveTo(27, 40, 35, 32, 34, 22); g.stroke();
  for (let i = 0; i < 16; i++) {
    const t = i / 15, y = 100 - t * 78, x = 31 + Math.sin(t * 9) * 4 + (i % 2 ? 3 : -3);
    g.fillStyle = i % 3 ? '#3e7a32' : '#2e5e26';
    g.beginPath(); g.ellipse(x, y, 2.6, 1.6, (i % 2 ? 0.6 : -0.6), 0, TAU); g.fill();
    ball(g, x - 0.6, y - 0.4, 0.5, 'rgba(200,255,170,.35)');
  }

  // The steps: each a lit top and a shaded front, chipped and mossy.
  const step = (x0, x1, top, front, bottom, inset) => {
    polygon(g, [[x0, front], [x1, front], [x1 - inset, top], [x0 + inset, top]], STONE.light, 'rgba(0,0,0,.5)', 0.8);
    g.save(); g.beginPath(); g.rect(x0, front, x1 - x0, bottom - front); g.clip();
    paintStoneFace(g, x0, front, x1, bottom, rnd, 1, 5, 0.85); g.restore();
    g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 1; g.strokeRect(x0, front, x1 - x0, bottom - front);
    limb(g, x0 + 1, front + 0.4, x1 - 1, front + 0.4, 0.6, 'rgba(255,255,255,.3)');     // the worn front edge
    for (let i = 0; i < 6; i++) {                                                         // moss in the corners
      const x = rnd() < 0.5 ? x0 + 2 + rnd() * 10 : x1 - 2 - rnd() * 10;
      g.fillStyle = `rgba(70,${110 + rnd() * 40},50,.6)`; g.beginPath(); g.ellipse(x, bottom - 1 - rnd() * 2, 2 + rnd() * 2, 1 + rnd(), 0, 0, TAU); g.fill();
    }
  };
  step(8, 112, 112, 118, h, 6);
  step(18, 102, 101, 106, 112, 5);
  g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(8, h - 2, 104, 2);                            // contact shadow
  polygon(g, [[96, 118], [100, 118], [98, 121]], STONE.dark);                              // a chip out of the step
  // A small skull left as an offering, and a few coins.
  ball(g, 20, 113.5, 3.2, '#d8d0b8'); ball(g, 19, 112.5, 1.2, '#fff8e8');
  ball(g, 19, 114, 0.9, '#2a2018'); ball(g, 21.6, 114, 0.9, '#2a2018'); g.fillStyle = '#c8c0a8'; g.fillRect(18.6, 115.6, 3.4, 1.4);
  for (const [x, y] of [[90, 103.5], [93, 104.5], [27, 104]]) { g.fillStyle = '#e0b040'; g.beginPath(); g.ellipse(x, y, 2, 0.9, 0, 0, TAU); g.fill(); }

  // The altar: a carved block with a sunken panel, under a broader slab.
  g.save(); g.beginPath(); g.rect(34, S.altarTop, 52, S.altarBot - S.altarTop); g.clip();
  paintStoneFace(g, 34, S.altarTop, 86, S.altarBot, rnd, 1, 1, 0.95); g.restore();
  g.strokeStyle = 'rgba(0,0,0,.65)'; g.lineWidth = 1.2; g.strokeRect(34, S.altarTop, 52, S.altarBot - S.altarTop);
  roundRectPath(g, 39, S.altarTop + 5, 42, S.altarBot - S.altarTop - 10, 2);              // the sunken panel
  g.fillStyle = 'rgba(0,0,0,.22)'; g.fill(); g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 0.9; g.stroke();
  limb(g, 40, S.altarBot - 5.4, 80, S.altarBot - 5.4, 0.6, 'rgba(255,255,255,.2)');
  for (const x of [48, 60, 72]) runeGlyph(g, x, 90, 'rgba(20,12,30,.85)', 1.3);           // the runes, cut dark (they glow, see below)
  paintCrack(g, 80, S.altarTop + 2, 4, rnd, -1);
  // Slab on top: a lit top surface and a moulded front edge.
  polygon(g, [[28, S.slabY], [92, S.slabY], [88, S.slabY - 5], [32, S.slabY - 5]], lightHex(STONE.light, 0.08), 'rgba(0,0,0,.5)', 0.8);
  const slab = g.createLinearGradient(0, S.slabY, 0, S.altarTop);
  slab.addColorStop(0, STONE.light); slab.addColorStop(1, STONE.dark);
  g.fillStyle = slab; g.fillRect(28, S.slabY, 64, S.altarTop - S.slabY);
  g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 1; g.strokeRect(28, S.slabY, 64, S.altarTop - S.slabY);
  limb(g, 29, S.slabY + 3, 91, S.slabY + 3, 0.6, 'rgba(0,0,0,.35)');
  // Wax pooled on the slab and the candles standing in it, each with a drip or two.
  for (const cxw of [38, 82]) { g.fillStyle = '#d8ccb0'; g.beginPath(); g.ellipse(cxw, S.slabY - 2.2, 9, 1.8, 0, 0, TAU); g.fill(); }
  for (const [x, ht] of SHRINE_CANDLES) {
    const base = S.slabY - 2.2, top = base - ht;
    const wax = g.createLinearGradient(x - 1.7, 0, x + 1.7, 0);
    wax.addColorStop(0, '#fff4dc'); wax.addColorStop(0.5, '#e8dcc0'); wax.addColorStop(1, '#a89c80');
    g.fillStyle = wax; g.fillRect(x - 1.7, top, 3.4, ht);
    g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 0.5; g.strokeRect(x - 1.7, top, 3.4, ht);
    g.fillStyle = '#f4ead0'; g.beginPath(); g.ellipse(x, top, 1.7, 0.6, 0, 0, TAU); g.fill();
    limb(g, x + 1.2, top + 0.6, x + 1.4, top + 2.5 + ht * 0.2, 0.9, '#f0e6cc');           // drip
    limb(g, x, top - 0.2, x, top - 1.6, 0.5, '#1a1410');                                   // wick
  }

  // The crystal, bobbing above the altar: an elongated gem of facets, lit from the upper left.
  const cy = S.crystalY + shrineBob(f), t = [cx, cy - 17], r = [cx + 8, cy], b = [cx, cy + 15], l = [cx - 8, cy], m = [cx - 1.5, cy - 1];
  polygon(g, [t, m, l], '#e0c8ff'); polygon(g, [t, r, m], '#a070e0'); polygon(g, [l, m, b], '#8a50d0'); polygon(g, [m, r, b], '#5a2a9a');
  polygon(g, [t, r, b, l], 'rgba(0,0,0,0)', 'rgba(40,10,70,.8)', 1);
  limb(g, t[0], t[1], m[0], m[1], 0.5, 'rgba(255,255,255,.6)'); limb(g, m[0], m[1], b[0], b[1], 0.4, 'rgba(255,255,255,.25)');
  polygon(g, [[cx - 3, cy - 11], [cx - 1.5, cy - 12], [cx - 4.5, cy - 3]], 'rgba(255,255,255,.75)');   // highlight
}

/** One rune: a stave with branches, the sort carved on old stones. */
function runeGlyph(g, x, y, color, width) {
  g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'round';
  g.beginPath(); g.moveTo(x, y - 5); g.lineTo(x, y + 5); g.moveTo(x, y - 2); g.lineTo(x + 3, y - 5); g.moveTo(x, y + 1); g.lineTo(x - 3, y - 2); g.moveTo(x, y + 1); g.lineTo(x + 3, y + 4); g.stroke();
}

/** The shrine's light: the crystal's halo and beam, the circling runes, the lit sigil and altar runes, candle flames, motes. */
function paintShrineGlow(g, w, h, f) {
  const S = SHRINE, cx = S.cx, pulse = 0.5 + 0.5 * Math.sin(f * TAU * 2), cy = S.crystalY + shrineBob(f);
  softGlow(g, cx, cy, 46 + pulse * 6, `rgba(170,110,255,${0.32 + 0.12 * pulse})`);
  // The sigil on the stele glows along its grooves (not over the crystal, which floats in front of it).
  g.save();
  g.beginPath(); g.rect(0, 0, w, h); g.moveTo(cx, cy - 19); g.lineTo(cx + 10, cy); g.lineTo(cx, cy + 17); g.lineTo(cx - 10, cy); g.closePath();
  g.clip('evenodd');
  g.lineCap = 'round'; g.lineJoin = 'round';
  sigilPath(g, cx, S.sigilY); g.strokeStyle = `rgba(190,140,255,${0.35 + 0.25 * pulse})`; g.lineWidth = 3.4; g.stroke();
  sigilPath(g, cx, S.sigilY); g.strokeStyle = `rgba(235,215,255,${0.6 + 0.35 * pulse})`; g.lineWidth = 1; g.stroke();
  g.restore();
  // A beam of light down from the crystal onto the altar.
  const beam = g.createLinearGradient(0, cy + 12, 0, S.slabY);
  beam.addColorStop(0, 'rgba(210,170,255,.5)'); beam.addColorStop(1, 'rgba(210,170,255,.08)');
  g.fillStyle = beam; g.beginPath(); g.moveTo(cx - 3, cy + 12); g.lineTo(cx + 3, cy + 12); g.lineTo(cx + 15, S.slabY - 3); g.lineTo(cx - 15, S.slabY - 3); g.closePath(); g.fill();
  g.fillStyle = 'rgba(220,190,255,.35)'; g.beginPath(); g.ellipse(cx, S.slabY - 2.5, 15, 2.4, 0, 0, TAU); g.fill();
  // The crystal's heart, and a sparkle at its tip.
  softGlow(g, cx - 1, cy - 1, 9, `rgba(255,235,255,${0.55 + 0.3 * pulse})`);
  const tw = Math.max(0, Math.sin(f * TAU * 3)); if (tw > 0.3) drawStar(g, cx, cy - 17, 4 * tw, `rgba(255,255,255,${tw})`);
  // Three runes circling the crystal, faint as they pass behind it.
  for (let i = 0; i < 3; i++) {
    const a = f * TAU + i * TAU / 3, x = cx + Math.cos(a) * 19, y = cy + Math.sin(a) * 5, front = Math.sin(a) > 0;
    g.save(); g.globalAlpha = front ? 1 : 0.3;
    softGlow(g, x, y, 6, 'rgba(200,150,255,.6)');
    g.translate(x, y); g.scale(0.5, 0.5); runeGlyph(g, 0, 0, '#f4e8ff', 1.6);
    g.restore();
  }
  // The altar's runes light one after another.
  [48, 60, 72].forEach((x, i) => {
    const lit = 0.25 + 0.75 * Math.max(0, Math.cos((f - i / 3) * TAU));
    softGlow(g, x, 90, 9, `rgba(180,120,255,${0.45 * lit})`);
    runeGlyph(g, x, 90, `rgba(225,200,255,${lit})`, 1);
  });
  // Candle flames, each flickering in its own rhythm.
  SHRINE_CANDLES.forEach(([x, ht], i) => {
    const top = S.slabY - 2.2 - ht - 1.4, fl = 0.85 + 0.15 * Math.sin(f * TAU * 3 + i * 2.3) + 0.08 * Math.sin(f * TAU * 7 + i);
    const lean = Math.sin(f * TAU * 2 + i * 1.7) * 0.6;
    softGlow(g, x, top - 2, 9 * fl, 'rgba(255,180,80,.45)');
    g.fillStyle = 'rgba(255,170,60,.95)';
    g.beginPath(); g.moveTo(x - 1.6, top); g.quadraticCurveTo(x - 1.7, top - 3 * fl, x + lean, top - 5.5 * fl); g.quadraticCurveTo(x + 1.7, top - 3 * fl, x + 1.6, top); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,245,200,.95)';
    g.beginPath(); g.ellipse(x + lean * 0.3, top - 1.4 * fl, 0.8, 1.6 * fl, 0, 0, TAU); g.fill();
  });
  // Motes of light rising from the altar into the dark.
  for (let k = 0; k < 8; k++) {
    const p = (f + k / 8) % 1, x = 36 + k * 7 + Math.sin((p * 2 + k * 0.4) * TAU) * 3, y = S.slabY - 4 - p * 60, a = Math.sin(p * Math.PI);
    softGlow(g, x, y, 3.5, `rgba(200,150,255,${0.5 * a})`);
    ball(g, x, y, 0.8, `rgba(245,230,255,${0.95 * a})`);
  }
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
    stairs: makeAnimSprite(STAIRS_FRAMES, 110, 140, 130, paintStairs, 3, paintStairsGlow, 1.6),
    exit: makeSprite(70, 150, paintLadder, 4),
    key: makeSprite(80, 60, paintKey, 4),
    lever: makeSprite(60, 64, (g, w, h) => paintLever(g, w, h, false), 4),
    leverPulled: makeSprite(60, 64, (g, w, h) => paintLever(g, w, h, true), 4),
    shrine: makeAnimSprite(SHRINE_FRAMES, 90, 120, 130, paintShrine, 3, paintShrineGlow, 1.6),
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
    const near = rowDist < NEAR_DETAIL, fT = near && floorTex.hi ? floorTex.hi : floorTex, cT = near && ceilTex.hi ? ceilTex.hi : ceilTex;
    const fs = fT === floorTex ? 64 : HI_RES, cs = cT === ceilTex ? 64 : HI_RES;
    for (let x = 0; x < w; x++) {
      const t = ((((fy * 64) | 0) & 63) * 64 + (((fx * 64) | 0) & 63)) * 3;
      const tf = fs === 64 ? t : ((((fy * fs) | 0) & (fs - 1)) * fs + (((fx * fs) | 0) & (fs - 1))) * 3;
      const tc = cs === 64 ? t : ((((fy * cs) | 0) & (cs - 1)) * cs + (((fx * cs) | 0) & (cs - 1))) * 3;
      if (glowMap) {
        const g = glowMap[t / 3] / 255;
        data[fi] = floorTex[t] * Math.max(lr, g); data[fi + 1] = floorTex[t + 1] * Math.max(lg, g * 0.9); data[fi + 2] = floorTex[t + 2] * Math.max(lb, g * 0.8);
      } else { data[fi] = fT[tf] * lr; data[fi + 1] = fT[tf + 1] * lg; data[fi + 2] = fT[tf + 2] * lb; }
      data[fi + 3] = 255;
      data[ci] = cT[tc] * lr; data[ci + 1] = cT[tc + 1] * lg; data[ci + 2] = cT[tc + 2] * lb; data[ci + 3] = 255;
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

    let perp, tx, tex, shade, glow = null, ts = 64, u = -1;             // ts: the texture's size (finer up close); u: where along the face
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
      u = (side === 0 && rdx > 0) || (side === 1 && rdy < 0) ? 1 - wallX : wallX;
      // the side walls of a doorway show the groove the door slides in
      const jamb = cameFrom && ((cameFrom.axis === 'x' && side === 1) || (cameFrom.axis === 'y' && side === 0));
      tex = jamb ? textures.jamb : cell === MAP.LOCKED ? lockTexture(textures, mx, my) : textures[cell] || textures[MAP.WALL];
      shade = side ? 0.72 : 1;
      // the face the ray struck: 0 north, 1 east, 2 south, 3 west
      const decor = !jamb && mx >= 0 && my >= 0 && mx < n && my < n && decorMap.get((my * n + mx) * 4 + (side === 0 ? (stepX > 0 ? 3 : 1) : (stepY > 0 ? 0 : 2)));
      if (isStairsTile(cell) && !jamb) {
        const d = stairsFace(textures, cell === MAP.STAIRS_UP, Math.floor(now / 110) % STAIRS_FRAMES);
        tex = d.tex; glow = d.glow; ts = d.size;
        tx = Math.min(ts - 1, (u * ts) | 0);
      } else if (decor) {
        const frames = WALL_DECOR[decor.id].frames || 1;
        const d = decoratedTexture(textures, cell, decor, (torchTick + decor.phase) % frames, true);
        tex = d.tex; glow = d.glow; ts = d.size;
        tx = (wallX * ts) | 0;
        if ((side === 0 && rdx > 0) || (side === 1 && rdy < 0)) tx = ts - 1 - tx;
      }
    }
    zbuf[x] = perp;

    const lineH = h / perp, top = half - lineH / 2;
    if (ts === 64 && u >= 0 && tex.hi && lineH > NEAR_WALL_PX) { tex = tex.hi; ts = HI_RES; tx = Math.min(ts - 1, (u * ts) | 0); }
    const step = ts / lineH, tm = ts - 1;
    const y0 = Math.max(0, Math.floor(top)), y1 = Math.min(h, Math.ceil(top + lineH));
    let texPos = (y0 - top) * step;
    const L = torchLight(perp) * flicker * shade, lr = L * tr, lg = L * tg, lb = L * tb;
    if (glow) {
      // a lit torch, candle or rune shines by its own light, so it shows from far down a dark corridor
      for (let y = y0; y < y1; y++) {
        const p = (((texPos | 0) & tm) * ts) + tx, t = p * 3, i = (y * w + x) * 4, gv = glow[p] * flicker / 255;
        data[i] = tex[t] * Math.max(lr, gv); data[i + 1] = tex[t + 1] * Math.max(lg, gv * 0.92); data[i + 2] = tex[t + 2] * Math.max(lb, gv * 0.85); data[i + 3] = 255;
        texPos += step;
      }
    } else for (let y = y0; y < y1; y++) {
      const t = ((((texPos | 0) & tm) * ts) + tx) * 3, i = (y * w + x) * 4;
      data[i] = tex[t] * lr; data[i + 1] = tex[t + 1] * lg; data[i + 2] = tex[t + 2] * lb; data[i + 3] = 255;
      texPos += step;
    }

    // Panels in front of the wall (a gate lifted by how far it has opened), far to near, on the overlay layer.
    if (gateHit) panels.push({ t: gateHit.t, frac: gateHit.frac, tex: textures.gate, shade: gateHit.door.axis === 'x' ? 1 : 0.72, lift: gateHit.door.open || 0 });
    if (panels.length > 1) panels.sort((a, b) => b.t - a.t);
    for (const p of panels) {
      if (p.t >= perp) continue;
      const lift = p.lift, pH = h / p.t, pTop = half - pH / 2;
      const pt = pH > NEAR_WALL_PX && p.tex.hi ? p.tex.hi : p.tex, ps = pt.size || 64, pm = ps - 1;   // the fine panel up close
      const px = clamp((p.frac * ps) | 0, 0, pm);
      const visible = pH * (1 - lift);                                 // the part still below the ceiling
      const py0 = Math.max(0, Math.floor(pTop)), py1 = Math.min(h, Math.ceil(pTop + visible));
      const PL = torchLight(p.t) * flicker * p.shade;
      for (let y = py0; y < py1; y++) {
        const v = (y - pTop) / pH + lift;                              // lifting slides a gate's bars upward
        const t = (((((v * ps) | 0) & pm) * ps) + px) * 3;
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
    if (entity.hidden || entity.landing) continue;                  // stairs blocks are drawn as walls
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
    visible.push({ entity: t, sprite: torchArt[(torchTick + t.phase) % TORCH_FRAMES], depth, across: invDet * (dirY * sx - dirX * sy) });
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
