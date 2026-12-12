'use strict';
/*
 * EMBERFALL — isometric hex tactics battle prototype
 *
 * The game is split into plain (non-module) scripts that share one global scope.
 * index.html loads them in this order, and the order matters:
 *
 *   01 config        Config & constants          12 render-ui       Rendering: battle UI
 *   02 utils         Utilities                   13 dungeon         Party, floors & exploration rules
 *   03 hex           Hex geometry                14 raycaster       First-person dungeon view
 *   04 units         Unit types & encounters     15 explore-ui      Exploration UI
 *   05 battle-state  Battle state & map          16 progression     Heroes, gear, quests, saving
 *   06 board-queries Board queries & paths       17 town            Town: Emberfall
 *   07 combat        Combat actions & skills     18 town-render     Town rendering
 *   08 enemy-ai      Enemy AI                    19 facilities      Facility screens
 *   09 turn-flow     Turn flow & commands        20 input           Mouse, touch & keyboard
 *   10 effects       Effects & animation         21 settings-audio  Settings, sound & music
 *   11 render-board  Rendering: figures & board  22 main            Main loop & start-up
 *                                                23 autoplay        Player AI & Watch the Computer Play
 *
 * Adding a file? Add a <script> tag in index.html AND its path in sw.js (APP_FILES).
 *
 * Game rules (files 04–09 and the rules half of 13) never touch the canvas, so they can
 * run headless (set window.EMBERFALL_HEADLESS = true before these scripts load).
 */

/* =========================================================================
   1. CONFIG & CONSTANTS
   ========================================================================= */

const CONFIG = {
  width: 1000,
  height: 640,
  pixelRatio: Math.min(2, window.devicePixelRatio || 1),
  headless: Boolean(window.EMBERFALL_HEADLESS),   // instant animations, no drawing
};

/** The version this copy of the game is. When you publish an update, raise it here AND in
    version.json to the same value; players running an older copy are then offered the update. */
const APP_VERSION = '1.3.14';

const BOARD = {
  cols: 10,
  rows: 7,
  hexSize: 43,       // centre-to-corner radius, px (sized so the board spans the same width as the old 12 × 9 one)
  squash: 0.72,      // vertical squash that gives the isometric tilt
  originX: 26,
  originY: 162,       // shorter board, so nudged down to stay centred in the view
  tileDepth: 11,     // height of a floor tile's raised edge
  view: { x: 0, y: 96, w: 704, h: 530 },
};

const PANEL = { x: 712, y: 80, w: 268, h: 536 };

const TILE = Object.freeze({ FLOOR: 0, WALL: 1, PIT: 2, WATER: 3, LAVA: 4 });
/** Floor, shallow water (costs 2 movement) and lava (burns at turn start) can all be walked on. */
const walkable = tile => tile === TILE.FLOOR || tile === TILE.WATER || tile === TILE.LAVA;

const RULES = {
  flankMultiplier: 1.5,   // default; the Rogue overrides it
  burnDamage: 3,
  fireRounds: 2,
  trapDamage: 6,
  crushDamage: 3,
  slamDamage: 7,
  reinforcements: 2,
  slowBy: 2,              // Slowed: this many fewer hexes of movement (never below 1)
  weakFactor: 0.65,       // Weakened: damage dealt is multiplied by this
};

/**
 * How much tougher monsters get on each floor below the first. Tuned with the balance
 * simulator (tools/sim): change a number, then run `node tools/sim/sim.js campaign`.
 */
const SCALING = {
  enemyHp: 0.4,        // +40% of base HP per depth
  enemyDmg: 1.5,       // +1.5 damage per depth (rounded down)
  bossHpBase: 22,      // boss HP = (base + perDepth × depth) × the boss's own multiplier
  bossHpPerDepth: 4,
};
/** Each Ascension (a replay after beating the Ember King) makes monsters this much tougher, cumulatively. */
const ASCENSION = { hp: 0.5, dmg: 1, gold: 0.25 };

/** Extra damage a monster deals at a depth (bosses and their danger zones included). */
const depthDamage = depth => Math.floor(Math.max(0, (depth || 1) - 1) * SCALING.enemyDmg);

const COLOR = {
  gold: '#ffe38a',
  title: '#f3e2b3',
  text: '#c9c2d8',
  muted: '#9a93ab',
  faint: '#6f6884',
  panel: '#151220',
  border: '#3a3248',
  danger: '#ff5a5a',
  heroHp: ['#58d27a', '#e8c04a', '#e85a4a'],
  enemyHp: '#e0564a',
};
