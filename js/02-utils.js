'use strict';
/* =========================================================================
   2. UTILITIES
   ========================================================================= */

const rand = (min, max) => min + Math.random() * (max - min);
const randInt = (min, max) => Math.floor(rand(min, max + 1));
const pick = list => list[randInt(0, list.length - 1)];
const takeRandom = list => list.splice(randInt(0, list.length - 1), 1)[0];
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const TAU = Math.PI * 2;

/** Stable 0..1 noise per tile, so decorations don't change between frames. */
function hash(x, y, salt = 0) {
  let h = (x * 374761393 + y * 668265263 + salt * 1274126177) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
