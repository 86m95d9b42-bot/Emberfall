'use strict';
/* =========================================================================
   11. RENDERING: FIGURES & BOARD
   ========================================================================= */

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = CONFIG.width * CONFIG.pixelRatio;
canvas.height = CONFIG.height * CONFIG.pixelRatio;

const font = (size, weight = 600) => `${weight} ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
const shade = (rgb, f) => `rgb(${Math.round(rgb[0] * f)},${Math.round(rgb[1] * f)},${Math.round(rgb[2] * f)})`;

function drawArrow(g, x, y, angle) {
  g.save(); g.translate(x, y); g.rotate(angle);
  g.strokeStyle = '#e8d9a8'; g.lineWidth = 2.5;
  g.beginPath(); g.moveTo(-14, 0); g.lineTo(8, 0); g.stroke();
  g.fillStyle = '#ccd'; g.beginPath(); g.moveTo(12, 0); g.lineTo(5, -3.5); g.lineTo(5, 3.5); g.fill();
  g.restore();
}

function drawGlow(g, x, y, radius, mid, edge) {
  const grad = g.createRadialGradient(x, y, 1, x, y, radius);
  grad.addColorStop(0, '#fff'); grad.addColorStop(0.4, mid); grad.addColorStop(1, edge);
  g.fillStyle = grad; g.beginPath(); g.arc(x, y, radius, 0, TAU); g.fill();
}

function roundRectPath(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/**
 * Character figures: small full-body people drawn with their feet at (0, 0),
 * facing right (the caller mirrors them to face left). Designed at 1 unit = 1 px
 * for a standard-sized character about 46 px tall; the caller scales them.
 *
 * Each LOOK describes colours plus optional hooks that add gear:
 *   back(g)      behind everything (cape, quiver)
 *   torso(g)     details on the body (belt, ribs, belly)
 *   face(g)      replaces the default eyes
 *   hat(g)       drawn over the head (helmet, hood, ears, horns)
 *   front(g)     in front of the body (shield)
 *   weapon(g)    in the front hand; the hand is at (0, 0) and the arm swings when attacking
 *   offhand(g)   in the back hand, at (0, 0)
 */
const FIGURE = { headX: 1, headY: -37, headR: 8, shoulderY: -26, handDrop: 10 };

function shadeHex(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const ch = s => Math.round(((n >> s) & 255) * f);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

function limb(g, x1, y1, x2, y2, width, color) {
  g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'round';
  g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
}

function ball(g, x, y, r, color) {
  g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
}

function polygon(g, points, fill, stroke = null, width = 1) {
  g.beginPath(); g.moveTo(...points[0]);
  for (let i = 1; i < points.length; i++) g.lineTo(...points[i]);
  g.closePath();
  g.fillStyle = fill; g.fill();
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = width; g.stroke(); }
}

const OUTLINE = 'rgba(15,10,20,.55)';

function drawBow(g, wood) {
  g.strokeStyle = wood; g.lineWidth = 2.4; g.lineCap = 'round';
  g.beginPath(); g.arc(-10, 0, 10, -1.15, 1.15); g.stroke();
  const top = [-10 + Math.cos(-1.15) * 10, Math.sin(-1.15) * 10];
  const bottom = [-10 + Math.cos(1.15) * 10, Math.sin(1.15) * 10];
  limb(g, ...top, ...bottom, '#eee', 0.8);
}

const LOOKS = {
  merchant: {
    skin: '#e8b890', tunic: '#7a5a2a', sleeve: '#6a4a22', legs: '#4a3a2a', boots: '#3a2416', top: -56,
    back(g) { roundRectPath(g, -15, -32, 11, 20, 3); g.fillStyle = '#8a5a2c'; g.fill(); g.strokeStyle = OUTLINE; g.lineWidth = 1; g.stroke(); limb(g, -14, -26, -5, -26, 1.5, '#5a3a1a'); },
    torso(g) { limb(g, -7, -20, 7, -20, 2, '#3a2416'); ball(g, 4, -16, 2.5, '#e0b33c'); },
    hat(g) { g.fillStyle = '#5a3a5a'; g.beginPath(); g.ellipse(1, -44, 13, 3.5, 0, 0, TAU); g.fill(); roundRectPath(g, -5, -53, 12, 10, 3); g.fill(); limb(g, -5, -45, 7, -45, 1.6, '#c03a3a'); },
    face(g) { ball(g, 3.2, -37.5, 1.15, '#20140c'); ball(g, 6.6, -37.5, 1.15, '#20140c'); g.strokeStyle = '#c8c8c8'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(2, -33); g.quadraticCurveTo(5, -29, 8.5, -33); g.stroke(); },
    weapon(g) { limb(g, 0, 10, 0, -6, 1.6, '#5a3a1a'); ball(g, 0, -8, 3.5, '#ffd35a'); },
  },

  fighter: {
    skin: '#f1c7a0', tunic: '#3f6fb5', sleeve: '#8c9bb0', legs: '#4a4a5a', boots: '#4a3424', top: -49,
    torso(g) {
      g.fillStyle = '#8c9bb0'; g.fillRect(-7, -29, 14, 4);                       // mail collar
      g.fillStyle = '#6b4a2a'; g.fillRect(-7, -17, 14, 2.6);                     // belt
      g.fillStyle = '#e0b33c'; g.fillRect(-1.5, -17.4, 3, 3.4);
    },
    hat(g) {
      g.fillStyle = '#c8d0dc'; g.beginPath(); g.arc(1, -38, 9, Math.PI, 0); g.fill();   // helmet
      g.strokeStyle = OUTLINE; g.lineWidth = 1; g.stroke();
      g.fillStyle = '#9aa6b6'; g.fillRect(-8.5, -39, 19, 2.6);
      g.fillStyle = '#9aa6b6'; g.fillRect(5, -38, 1.8, 5);                       // nose guard
      g.strokeStyle = '#d23c3c'; g.lineWidth = 3; g.lineCap = 'round';           // plume
      g.beginPath(); g.moveTo(1, -46); g.quadraticCurveTo(-6, -50, -10, -42); g.stroke();
    },
    front(g) {
      roundRectPath(g, -4, -27, 10, 13, 3);                                      // shield
      g.fillStyle = '#9fb4d6'; g.fill(); g.strokeStyle = '#32455f'; g.lineWidth = 1.6; g.stroke();
      g.fillStyle = '#e0b33c'; g.fillRect(0.2, -25.5, 1.6, 10); g.fillRect(-2.2, -22, 6.4, 1.6);
    },
    weapon(g) {
      limb(g, 0, 0, 5, -17, 2.6, '#e8eef5');                                     // blade
      limb(g, -2.5, 0.8, 2.5, -0.8, 2, '#c9a24a');                               // crossguard
      ball(g, -0.6, 2.2, 1.4, '#c9a24a');
    },
  },

  rogue: {
    skin: '#e0b896', tunic: '#4b2f78', sleeve: '#3b2563', legs: '#2a2238', boots: '#1a1420', top: -48,
    back(g) { polygon(g, [[-6, -28], [-1, -28], [-4, -4], [-13, -6]], '#2d1b4e'); },   // cape
    torso(g) {
      g.fillStyle = '#2a1a40'; g.fillRect(-7, -17, 14, 2.4);
      limb(g, -6, -27, 5, -17, 1.6, '#6b4a2a');                                  // strap
    },
    hat(g) {
      g.beginPath(); g.arc(1, -38, 9.6, Math.PI * 0.75, Math.PI * 2.15); g.lineTo(-7, -29); g.closePath();
      g.fillStyle = '#3b2563'; g.fill(); g.strokeStyle = OUTLINE; g.lineWidth = 1; g.stroke();
      g.fillStyle = '#1a1028'; g.beginPath(); g.ellipse(4, -36, 4.8, 5.4, 0, 0, TAU); g.fill();   // shadowed face
      ball(g, 3, -36.5, 1.1, '#ffe38a'); ball(g, 6, -36.5, 1.1, '#ffe38a');
    },
    face() {},
    weapon(g) { limb(g, 0, 0, 6, -6, 2, '#dfe6ee'); limb(g, -1, 1, 1, -1, 2.4, '#5a3a20'); },
    offhand(g) { limb(g, 0, 0, -2, -7, 2, '#dfe6ee'); },
  },

  ranger: {
    skin: '#e8bf98', tunic: '#3c7a46', sleeve: '#2f6238', legs: '#5a4630', boots: '#3a2a1e', top: -48,
    back(g) {
      g.save(); g.translate(-8, -30); g.rotate(-0.35);                           // quiver
      g.fillStyle = '#6b4a2a'; g.fillRect(-2.5, 0, 5, 14);
      g.fillStyle = '#eee'; for (let i = -1; i <= 1; i++) polygon(g, [[i * 1.6 - 0.8, 0], [i * 1.6 + 0.8, 0], [i * 1.6, -4]], '#e8e2d0');
      g.restore();
    },
    torso(g) {
      g.fillStyle = '#6b4a2a'; g.fillRect(-7, -17, 14, 2.6);
      limb(g, 6, -28, -6, -17, 1.6, '#6b4a2a');
    },
    hat(g) {
      g.beginPath(); g.arc(1, -38, 9.4, Math.PI * 0.85, Math.PI * 1.98); g.lineTo(4, -41.5); g.lineTo(-2, -38); g.lineTo(-9, -29); g.closePath();
      g.fillStyle = '#2b6e3d'; g.fill(); g.strokeStyle = OUTLINE; g.lineWidth = 1; g.stroke();
    },
    weapon(g) { drawBow(g, '#8a5a2c'); },
  },

  mage: {
    skin: '#f0c8a8', tunic: '#5a2c8c', sleeve: '#4a2276', robe: true, top: -61,
    torso(g) {
      limb(g, -9.5, -2, 9.5, -2, 1.8, '#ffd35a');                                // hem trim
      limb(g, 0, -28, 0, -3, 1.4, 'rgba(255,211,90,.6)');
      g.fillStyle = '#ffd35a'; g.fillRect(-7, -17, 14, 2);
    },
    face(g) {
      ball(g, 3, -37.5, 1.1, '#2a1a10'); ball(g, 6.4, -37.5, 1.1, '#2a1a10');
      polygon(g, [[-2, -34.5], [8.5, -34.5], [4, -23]], '#f2f0ea', 'rgba(0,0,0,.25)');   // beard
    },
    hat(g) {
      g.fillStyle = '#3e1d66'; g.beginPath(); g.ellipse(1, -42, 11, 3, 0, 0, TAU); g.fill();
      polygon(g, [[-6, -42], [8, -42], [-3, -60]], '#5a2c8c', OUTLINE);
      ball(g, 0.5, -49, 1.6, '#ffd35a');
    },
    weapon(g) {
      limb(g, 0, 12, 1, -26, 2.6, '#8a5a2c');                                    // staff
      drawGlow(g, 1, -28, 6, '#ff9a3c', 'rgba(255,100,20,0)');
    },
  },

  goblin: {
    skin: '#7bc043', tunic: '#6b4a2a', sleeve: '#7bc043', legs: '#7bc043', boots: null, top: -46,
    eyes: '#c01818', eyeSize: 1.6,
    torso(g) {
      for (let x = -7; x < 7; x += 3.5) polygon(g, [[x, -13], [x + 3.5, -13], [x + 1.75, -9]], '#6b4a2a');   // ragged hem
    },
    hat(g) {
      polygon(g, [[-5, -39], [-15, -45], [-6, -33]], '#6aa83a', OUTLINE);       // ears
      polygon(g, [[7, -39], [16, -44], [7, -34]], '#7bc043', OUTLINE);
    },
    face(g) {
      ball(g, 3, -37.5, 1.6, '#c01818'); ball(g, 6.6, -37.5, 1.6, '#c01818');
      g.strokeStyle = '#2f5a12'; g.lineWidth = 1.2; g.beginPath(); g.arc(4, -33.5, 3, 0.2, Math.PI - 0.4); g.stroke();
    },
    weapon(g) { limb(g, 0, 0, 6, -5, 2, '#cfd6db'); },
  },

  archer: {
    skin: '#e8e4d0', tunic: null, sleeve: '#e8e4d0', legs: '#e8e4d0', boots: null, limbWidth: 2.6, top: -47,
    torso(g) {
      limb(g, 0, -29, 0, -14, 2, '#e8e4d0');                                     // spine
      g.strokeStyle = '#e8e4d0'; g.lineWidth = 1.6;
      for (let i = 0; i < 4; i++) { g.beginPath(); g.ellipse(0, -26 + i * 3.2, 6 - i * 0.5, 1.4, 0, Math.PI, TAU); g.stroke(); }
      polygon(g, [[-5, -15], [5, -15], [3, -11], [-3, -11]], '#d8d4c0', OUTLINE);   // pelvis
    },
    face(g) {
      g.fillStyle = '#1a1a1a';
      g.beginPath(); g.ellipse(2.8, -37.5, 1.8, 2.3, 0, 0, TAU); g.fill();
      g.beginPath(); g.ellipse(6.6, -37.5, 1.8, 2.3, 0, 0, TAU); g.fill();
      polygon(g, [[4.7, -35], [3.9, -33], [5.5, -33]], '#1a1a1a');
      g.strokeStyle = '#1a1a1a'; g.lineWidth = 0.8;
      for (let x = 1; x <= 7; x += 1.5) { g.beginPath(); g.moveTo(x, -31.5); g.lineTo(x, -30); g.stroke(); }
    },
    weapon(g) { drawBow(g, '#5a3a20'); },
  },

  orc: {
    skin: '#6f8a45', tunic: '#5a3e26', sleeve: '#6f8a45', legs: '#3e3428', boots: '#2a2018', build: 1.3, top: -49,
    torso(g) {
      g.fillStyle = '#3a2818'; g.fillRect(-9, -17, 18, 3);
      polygon(g, [[4, -30], [12, -29], [11, -24], [4, -25]], '#8a8a8a', OUTLINE);   // shoulder plate
    },
    hat(g) { polygon(g, [[-6, -44], [-2, -47], [-1, -43]], '#1a1a1a'); },       // topknot
    face(g) {
      limb(g, 1.5, -40, 7.5, -38.5, 1.8, '#2a3818');                             // brow
      ball(g, 3.2, -37, 1.2, '#ffe08a'); ball(g, 6.6, -37, 1.2, '#ffe08a');
      polygon(g, [[2.5, -31], [4, -31], [3.2, -34.5]], '#f4efe0');               // tusks
      polygon(g, [[6.5, -31], [8, -31], [7.2, -34.5]], '#f4efe0');
    },
    weapon(g) {
      limb(g, 0, 4, 3, -17, 2.5, '#6b4a2a');
      polygon(g, [[2.5, -17], [10, -20], [9, -10], [2.5, -12.5]], '#9aa3aa', OUTLINE);   // axe head
    },
  },

  ogre: {
    skin: '#a8774f', tunic: '#a8774f', sleeve: '#a8774f', legs: '#a8774f', boots: '#3d2412', build: 1.45, top: -50,
    torso(g) {
      g.fillStyle = '#b9875c'; g.beginPath(); g.ellipse(1, -19, 9, 8, 0, 0, TAU); g.fill();   // belly
      g.strokeStyle = OUTLINE; g.lineWidth = 1; g.stroke();
      limb(g, -9, -28, 8, -17, 2.4, '#5a3a1e');                                  // strap
      polygon(g, [[-10, -14], [11, -14], [9, -7], [-8, -7]], '#5a3a1e', OUTLINE); // loincloth
    },
    hat(g) {
      g.strokeStyle = '#e9e2cc'; g.lineWidth = 2.4; g.lineCap = 'round';
      g.beginPath(); g.moveTo(-5, -43); g.quadraticCurveTo(-10, -46, -9, -51); g.stroke();
      g.beginPath(); g.moveTo(6, -43); g.quadraticCurveTo(11, -46, 10, -51); g.stroke();
    },
    face(g) {
      limb(g, 1, -40.5, 8, -39, 2.2, '#3d2412');
      ball(g, 3.2, -37.2, 1.2, '#ffcf5a'); ball(g, 6.8, -37.2, 1.2, '#ffcf5a');
      polygon(g, [[2.2, -31], [3.8, -31], [3, -35]], '#f4efe0');
      polygon(g, [[6.6, -31], [8.2, -31], [7.4, -35]], '#f4efe0');
    },
    weapon(g) {
      polygon(g, [[-1, 3], [1.5, 3], [7, -20], [1, -21]], '#6b4a2a', OUTLINE);   // club
      for (const [x, y] of [[2, -17], [5.5, -15], [3.5, -11]]) ball(g, x, y, 1.1, '#cfc4a8');
    },
  },

  cleric: {
    skin: '#e8bf98', tunic: '#ece6d6', sleeve: '#9aa6b6', legs: '#5a5a6a', boots: '#4a3424', top: -48,
    torso(g) {
      limb(g, 0, -28, 0, -19, 2.4, '#d8b040'); limb(g, -3.5, -25, 3.5, -25, 2.4, '#d8b040');
      g.fillStyle = '#6b4a2a'; g.fillRect(-7, -17, 14, 2.4);
    },
    hat(g) {
      g.beginPath(); g.arc(1, -38, 9.4, Math.PI * 0.85, Math.PI * 1.98); g.lineTo(4, -41.5); g.lineTo(-2, -38); g.lineTo(-9, -29); g.closePath();
      g.fillStyle = '#9aa6b6'; g.fill(); g.strokeStyle = OUTLINE; g.lineWidth = 1; g.stroke();
    },
    weapon(g) {
      limb(g, 0, 2, 4, -11, 2.4, '#6b4a2a'); ball(g, 4.6, -13.5, 3.6, '#9aa6b6');
      for (const [dx, dy] of [[0, -4.6], [3.4, -2], [-3.4, -2]]) ball(g, 4.6 + dx, -13.5 + dy, 1.2, '#c8d0dc');
    },
  },

  paladin: {
    skin: '#f0c8a8', tunic: '#c8d0dc', sleeve: '#b0bac8', legs: '#8c96a6', boots: '#5a5f6a', build: 1.1, top: -50,
    back(g) { polygon(g, [[-6, -28], [-1, -28], [-4, -3], [-14, -5]], '#2e4a8a'); },
    torso(g) { g.fillStyle = '#e0b33c'; g.fillRect(-7.5, -17, 15, 2.4); },
    hat(g) {
      g.fillStyle = '#d8dee8'; g.beginPath(); g.arc(1, -38, 9.2, Math.PI, 0); g.fill(); g.strokeStyle = OUTLINE; g.lineWidth = 1; g.stroke();
      g.fillStyle = '#e0b33c'; g.fillRect(-8.6, -39, 19.2, 2.4); g.fillRect(0, -47.5, 2, 9);
    },
    front(g) {
      polygon(g, [[-4, -28], [7, -28], [7, -19], [1.5, -12], [-4, -19]], '#f0f0f4', '#8a7a3a', 1.4);
      limb(g, 1.5, -26, 1.5, -16, 1.8, '#e0b33c'); limb(g, -1.5, -22, 4.5, -22, 1.8, '#e0b33c');
    },
    weapon(g) { limb(g, 0, 0, 5, -17, 2.6, '#f4f6fa'); limb(g, -2.5, 0.8, 2.5, -0.8, 2, '#e0b33c'); ball(g, -0.6, 2.2, 1.4, '#e0b33c'); },
  },

  barbarian: {
    skin: '#d9a27a', tunic: '#d9a27a', sleeve: '#d9a27a', legs: '#6a4a2a', boots: '#4a3020', build: 1.25, top: -50,
    torso(g) {
      limb(g, -8, -28, 7, -17, 2.4, '#5a3a1e');
      g.strokeStyle = 'rgba(90,50,30,.45)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, -27); g.lineTo(0, -20); g.stroke();
      polygon(g, [[-9, -17], [9, -17], [8, -10], [4, -8], [0, -10], [-4, -8], [-8, -10]], '#8a6a4a', OUTLINE);
    },
    hat(g) { for (const [x, y, r] of [[-5, -44, 4.5], [0, -46, 4.5], [5, -45, 4], [-8, -39, 4], [-7, -34, 3.5]]) ball(g, x, y, r, '#c0502a'); },
    face(g) {
      limb(g, 1.5, -40, 7.5, -38.5, 1.8, '#7a2a12');
      ball(g, 3.2, -37, 1.1, '#20140c'); ball(g, 6.6, -37, 1.1, '#20140c');
      polygon(g, [[0, -33.5], [9, -33.5], [7, -28], [2, -28]], '#c0502a');
    },
    weapon(g) {
      limb(g, 0, 6, 3, -18, 2.6, '#6b4a2a');
      polygon(g, [[3, -22], [11, -25], [12, -12], [3, -15]], '#a0a8b0', OUTLINE);
      polygon(g, [[3, -22], [-5, -25], [-6, -12], [3, -15]], '#8c96a0', OUTLINE);
    },
  },

  monk: {
    skin: '#e0b088', tunic: '#e0802a', sleeve: '#e0b088', legs: '#c86a1a', boots: null, top: -46,
    torso(g) { limb(g, -7, -28, 6, -15, 3, '#b8401a'); g.fillStyle = '#8a2a10'; g.fillRect(-7, -17, 14, 2.6); },
    hat(g) { for (let i = 0; i < 5; i++) ball(g, -4 + i * 2.4, -29.5, 1, '#6b3a1a'); },
    face(g) { limb(g, 2, -37.5, 4.4, -37, 1.1, '#20140c'); limb(g, 5.6, -37, 8, -37.5, 1.1, '#20140c'); },
    weapon(g) { ball(g, 0, 0, 3, '#f0e8d8'); },
  },

  bard: {
    skin: '#f0c8a8', tunic: '#b03a7a', sleeve: '#8a2a62', legs: '#3a2a4a', boots: '#4a3020', top: -51,
    back(g) {
      g.save(); g.translate(-8, -22); g.rotate(0.5);
      g.fillStyle = '#b07a3a'; g.beginPath(); g.ellipse(0, 5, 5, 7, 0, 0, TAU); g.fill(); g.strokeStyle = OUTLINE; g.lineWidth = 1; g.stroke();
      ball(g, 0, 4, 1.6, '#3a2010'); limb(g, 0, -2, 0, -15, 2, '#6b4a2a');
      g.restore();
    },
    torso(g) { for (const y of [-26, -22, -19]) ball(g, 0, y, 0.9, '#e0b33c'); g.fillStyle = '#3a2010'; g.fillRect(-7, -17, 14, 2.2); },
    hat(g) {
      g.fillStyle = '#2a6a4a'; g.beginPath(); g.ellipse(1, -43, 11, 3, -0.15, 0, TAU); g.fill();
      g.beginPath(); g.arc(1, -43, 6.4, Math.PI, 0); g.fill();
      g.strokeStyle = '#f0e060'; g.lineWidth = 2; g.beginPath(); g.moveTo(-4, -46); g.quadraticCurveTo(-12, -56, -16, -47); g.stroke();
    },
    weapon(g) { limb(g, 0, 0, 7, -15, 1.6, '#e8eef5'); g.strokeStyle = '#e0b33c'; g.lineWidth = 1.4; g.beginPath(); g.arc(0.6, -1, 2.6, 0, TAU); g.stroke(); },
  },

  druid: {
    skin: '#e0b896', tunic: '#5a6a3a', sleeve: '#4a5a2e', robe: true, top: -56,
    torso(g) {
      limb(g, -7, -17, 7, -17, 1.8, '#c8b888');
      for (const [x, y] of [[-6, -6], [-2, -4], [3, -5], [7, -7]]) ball(g, x, y, 1.6, '#7a9a4a');
    },
    face(g) {
      ball(g, 3.2, -37.5, 1.1, '#20140c'); ball(g, 6.6, -37.5, 1.1, '#20140c');
      polygon(g, [[-1, -34.5], [9, -34.5], [6, -27], [2, -27]], '#8a6a4a');
    },
    hat(g) {
      g.strokeStyle = '#c8b888'; g.lineWidth = 1.8; g.lineCap = 'round';
      for (const s of [-1, 1]) {
        g.beginPath(); g.moveTo(1 + s * 3, -45); g.lineTo(1 + s * 8, -53); g.moveTo(1 + s * 6, -49.5); g.lineTo(1 + s * 10, -50); g.stroke();
      }
      for (const x of [-5, -1, 3, 7]) ball(g, x, -45.5, 1.8, '#6aa84a');
    },
    weapon(g) {
      limb(g, 0, 12, 1, -24, 2.8, '#6b4a2a'); limb(g, 1, -22, 4, -27, 1.6, '#6b4a2a');
      softGlow(g, 1, -27, 7, 'rgba(140,255,120,.8)');
      for (const [x, y] of [[-1.5, -27], [3, -29], [1, -25]]) ball(g, x, y, 1.8, '#6aa84a');
    },
  },

shaman: {
    skin: '#7bc043', tunic: '#5a3a7a', sleeve: '#7bc043', robe: true, top: -58, eyes: '#ffe060', eyeSize: 1.5,
    torso(g) { for (const [x, y] of [[-4, -22], [3, -15], [-2, -8], [5, -5]]) ball(g, x, y, 1.2, '#e8e4d0'); },
    hat(g) {
      polygon(g, [[-5, -39], [-14, -44], [-6, -33]], '#6aa83a', OUTLINE);
      polygon(g, [[7, -39], [15, -43], [7, -34]], '#7bc043', OUTLINE);
      for (const [x, c] of [[-4, '#d23c3c'], [0, '#ffd35a'], [4, '#3f8be0']]) polygon(g, [[x - 2, -44], [x + 2, -44], [x, -55]], c);
    },
    face(g) {
      ball(g, 3.2, -37.5, 1.5, '#ffe060'); ball(g, 6.6, -37.5, 1.5, '#ffe060');
      limb(g, 1.5, -34.5, 8, -34.5, 1, '#d23c3c'); limb(g, 2, -32.5, 7, -32.5, 1, '#d23c3c');
    },
    weapon(g) {
      limb(g, 0, 12, 1, -24, 2.4, '#6b4a2a');
      softGlow(g, 1, -27, 8, 'rgba(140,255,120,.7)');
      ball(g, 1, -27, 3.2, '#e8e4d0'); ball(g, -0.2, -27.6, 0.8, '#1a1a1a'); ball(g, 2.2, -27.6, 0.8, '#1a1a1a');
    },
  },

  ghost: {
    top: -50,
    custom(g, pose) {
      g.save();
      const sway = Math.sin(pose.breathe * 2) * 1.5;
      g.translate(0, Math.sin(pose.breathe * 1.3) * 1 - 2);                        // floats a little above the floor
      softGlow(g, 1, -28, 24, 'rgba(170,210,255,.22)');
      g.globalAlpha *= 0.86;
      const shape = () => {
        g.beginPath();
        g.arc(1, -36, 10, Math.PI, 0);
        g.lineTo(11, -22);
        g.quadraticCurveTo(9 + sway, -10, 5, -4); g.quadraticCurveTo(2, -10, -1, -3);
        g.quadraticCurveTo(-4, -10, -7 + sway, -5); g.quadraticCurveTo(-10, -14, -9, -24);
        g.closePath();
      };
      const grad = g.createLinearGradient(0, -48, 0, -2);
      grad.addColorStop(0, '#ffffff'); grad.addColorStop(0.4, '#dbe9fa'); grad.addColorStop(1, 'rgba(168,200,232,0.04)');
      shape(); g.fillStyle = grad; g.fill();
      const inner = g.createRadialGradient(-3, -38, 1, 4, -26, 18);                // the lit side and the hollow inside
      inner.addColorStop(0, 'rgba(255,255,255,.55)'); inner.addColorStop(0.6, 'rgba(255,255,255,0)'); inner.addColorStop(1, 'rgba(60,90,150,.3)');
      g.fillStyle = inner; g.fill();
      g.strokeStyle = 'rgba(230,242,255,.45)'; g.lineWidth = 0.8; g.stroke();
      g.strokeStyle = 'rgba(200,225,255,.35)'; g.lineWidth = 1; g.lineCap = 'round';   // wisps trailing off the hem
      for (const [x, d] of [[-6, -1], [0, 1], [6, -1]]) { g.beginPath(); g.moveTo(x, -10); g.quadraticCurveTo(x + d * 3 + sway, -4, x + d * 2 - 2, 2); g.stroke(); }
      limb(g, 8, -24, 15 + sway, -20, 3.4, 'rgba(230,240,255,.75)');              // reaching arm
      for (const d of [-1.2, 0, 1.2]) limb(g, 15 + sway, -20, 17.5 + sway, -20 + d * 1.4, 0.9, 'rgba(230,240,255,.7)');
      g.fillStyle = '#1a2a3a';
      g.beginPath(); g.ellipse(3, -37, 1.9, 2.7, 0, 0, TAU); g.fill();
      g.beginPath(); g.ellipse(7, -37, 1.9, 2.7, 0, 0, TAU); g.fill();
      ball(g, 3.3, -36.6, 0.7, '#9adfff'); ball(g, 7.3, -36.6, 0.7, '#9adfff');        // cold pinpoints
      g.fillStyle = '#1a2a3a'; g.beginPath(); g.ellipse(5, -30.5, 1.7, 2.5, 0, 0, TAU); g.fill();
      g.restore();
    },
  },

  bloat: {
    top: -42,
    custom(g, pose) {
      const r = 15 + pose.breathe * 0.8;
      for (const s of [-1, 1]) shadedLimb(g, s * 6, -8, s * 7 + pose.walk * s * 0.4, -1, 5, '#5a6a2a', s < 0 ? 0.75 : 1);
      ball(g, 0, -21, r + 0.9, OUTLINE);
      const body = g.createRadialGradient(-5, -28, 2, 0, -21, r);
      body.addColorStop(0, '#d4ea8a'); body.addColorStop(0.5, '#8aa84a'); body.addColorStop(1, '#4e6a24');
      ball(g, 0, -21, r, body);
      const belly = g.createRadialGradient(3, -14, 1, 2, -16, r * 0.62);
      belly.addColorStop(0, 'rgba(220,236,160,.75)'); belly.addColorStop(1, 'rgba(168,200,106,0)');
      g.fillStyle = belly; g.beginPath(); g.ellipse(2, -16, r * 0.62, r * 0.48, 0, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(110,40,70,.35)'; g.lineWidth = 0.8; g.lineCap = 'round';        // veins
      g.beginPath(); g.moveTo(-12, -16); g.quadraticCurveTo(-8, -20, -9, -26); g.moveTo(-9, -21); g.lineTo(-5, -22);
      g.moveTo(9, -10); g.quadraticCurveTo(12, -14, 13, -20); g.stroke();
      for (const [x, y, s] of [[-8, -28, 2.6], [6, -31, 2], [-4, -12, 1.8], [10, -18, 2.2], [-11, -19, 1.5]]) {
        ball(g, x, y, s + 0.7, '#5e7a2a');
        const pus = g.createRadialGradient(x - s * 0.3, y - s * 0.3, 0.2, x, y, s);
        pus.addColorStop(0, '#fbffc0'); pus.addColorStop(1, '#b8d040');
        ball(g, x, y, s, pus); ball(g, x - s * 0.35, y - s * 0.35, s * 0.3, '#fff');
      }
      for (const ex of [5, 10]) {                                                       // droopy eyes
        ball(g, ex, -27, 1.9, '#e8e8a0'); ball(g, ex + 0.3, -26.6, 1, '#3a1a1a');
        g.fillStyle = '#6e8a34'; g.beginPath(); g.arc(ex, -27, 2.1, Math.PI, TAU); g.fill();
      }
      g.fillStyle = '#3a1a1a'; g.beginPath(); g.arc(8, -21, 3.2, 0.15, Math.PI - 0.15); g.fill();   // gaping mouth
      limb(g, 9, -18.5, 9.4, -15.5, 1.2, 'rgba(190,230,90,.8)');                       // drool
      shadedLimb(g, 12, -16, 17, -11, 3, '#7a983a');
      for (let i = 0; i < 2; i++) {                                                     // flies
        const a = pose.breathe * 3 + i * 3;
        ball(g, Math.cos(a) * 14, -38 + Math.sin(a * 1.7) * 3, 0.9, '#1a1a1a');
      }
    },
  },

  spider: { top: -34, custom: (g, pose) => drawSpider(g, pose, '#8a4aa8', '#9a5ab8', false) },

  rat: {
    top: -26,
    custom(g, pose) {
      g.lineCap = 'round';
      g.strokeStyle = OUTLINE; g.lineWidth = 2.6;                                          // tail
      const tail = () => { g.beginPath(); g.moveTo(-11, -7); g.quadraticCurveTo(-20, -6 + pose.walk, -22, -14); };
      tail(); g.stroke(); g.strokeStyle = '#d8a090'; g.lineWidth = 1.7; tail(); g.stroke();
      for (const [x, y] of [[-14, -6.6], [-17.5, -7.6], [-20.4, -10]]) limb(g, x, y - 0.8, x + 0.4, y + 0.8, 0.6, '#a86a5a');
      for (const x of [-6, 5]) { shadedLimb(g, x, -6, x + pose.walk * 0.4, -1, 2.6, '#5a4a3e'); ball(g, x + 1 + pose.walk * 0.4, -0.6, 1.3, '#e0a898'); }
      g.fillStyle = OUTLINE; g.beginPath(); g.ellipse(-1, -11, 12.8, 7.8 + pose.breathe * 0.3, 0, 0, TAU); g.fill();
      const body = g.createRadialGradient(-4, -15, 1, -1, -11, 12);
      body.addColorStop(0, '#a89888'); body.addColorStop(0.55, '#7a6a5a'); body.addColorStop(1, '#4e4236');
      g.fillStyle = body; g.beginPath(); g.ellipse(-1, -11, 12, 7 + pose.breathe * 0.3, 0, 0, TAU); g.fill();
      g.fillStyle = 'rgba(200,184,168,.55)'; g.beginPath(); g.ellipse(1, -7, 8, 2.6, 0, 0, TAU); g.fill();   // pale belly
      g.strokeStyle = 'rgba(60,48,38,.6)'; g.lineWidth = 0.8;                               // fur along the back
      for (let i = 0; i < 9; i++) { const x = -10 + i * 2.2, y = -16.5 + Math.abs(i - 4) * 0.45; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 1.6, y - 1.6); g.stroke(); }
      const head = g.createLinearGradient(8, -15, 18, -8);
      head.addColorStop(0, '#8a7a6a'); head.addColorStop(1, '#5a4c40');
      polygon(g, [[7, -16], [18.5, -10.5], [17, -8.5], [7, -5.5]], head, OUTLINE);           // snout
      ball(g, 18.4, -10.2, 1.5, '#e89a9a'); ball(g, 18, -10.6, 0.5, '#fff');
      limb(g, 15.5, -7.8, 15.6, -6.4, 0.9, '#f4efe0');                                       // teeth
      g.strokeStyle = 'rgba(235,230,220,.6)'; g.lineWidth = 0.4;                             // whiskers
      for (const d of [-1.5, 0, 1.5]) { g.beginPath(); g.moveTo(16, -9.5); g.lineTo(22, -10 + d * 1.4); g.stroke(); }
      ball(g, 6, -17, 3.6, OUTLINE); ball(g, 6, -17, 3.2, '#9a8a7a'); ball(g, 6.2, -16.8, 1.7, '#e8a8a8');   // ear
      ball(g, 11, -12.5, 1.5, '#ff3a3a'); ball(g, 10.6, -12.9, 0.45, '#fff');                // beady eye
    },
  },

  sapper: {
    skin: '#9ac043', tunic: '#5a4a2a', sleeve: '#9ac043', legs: '#9ac043', boots: '#3a2a1a', top: -48,
    eyes: '#ffd35a', eyeSize: 1.5,
    back(g) { ball(g, -9, -20, 5.5, '#4a3a22'); limb(g, -9, -26, -9, -29, 1.4, '#c0a060'); ball(g, -9, -30, 1.4, '#ffd35a'); },   // satchel of bombs
    hat(g) {
      g.fillStyle = '#8a8a8a'; g.beginPath(); g.arc(1, -40, 8.5, Math.PI, 0); g.fill();           // dented pot helmet
      g.strokeStyle = OUTLINE; g.lineWidth = 1; g.stroke();
      polygon(g, [[7, -39], [15, -43], [7, -34]], '#9ac043', OUTLINE);
    },
    weapon(g) { limb(g, 0, 2, 2, -12, 2, '#6b4a2a'); polygon(g, [[-4, -12], [8, -14], [7, -11], [-3, -10]], '#9aa3aa', OUTLINE); },
  },

  gravehook: {
    skin: '#d8d4c0', tunic: '#3a3a40', sleeve: '#d8d4c0', legs: '#d8d4c0', boots: null, limbWidth: 2.8, top: -50,
    torso(g) { polygon(g, [[-7, -29], [7, -29], [9, -12], [-9, -12]], '#3a3a40', OUTLINE); limb(g, -7, -27, 7, -15, 1.4, '#8a8a8a'); },   // tattered shroud and chain
    face(g) {
      g.fillStyle = '#1a1a1a';
      g.beginPath(); g.ellipse(2.8, -37.5, 1.8, 2.3, 0, 0, TAU); g.fill();
      g.beginPath(); g.ellipse(6.6, -37.5, 1.8, 2.3, 0, 0, TAU); g.fill();
      ball(g, 2.8, -37.5, 0.7, '#9affd0'); ball(g, 6.6, -37.5, 0.7, '#9affd0');
    },
    hat(g) { g.fillStyle = '#2a2a30'; g.beginPath(); g.arc(1, -38, 9.6, Math.PI * 0.85, Math.PI * 2.1); g.fill(); },        // hood
    weapon(g) {
      limb(g, 0, 4, 0, -10, 1.4, '#8a8a8a');
      g.strokeStyle = '#b8b8b8'; g.lineWidth = 2.4; g.lineCap = 'round';
      g.beginPath(); g.arc(4, -12, 4.5, Math.PI, Math.PI * 2.4); g.stroke();                                               // the hook
    },
  },

  lurker: {
    top: -40,
    custom(g, pose) {
      const sway = Math.sin(pose.breathe * 2) * 1.2;
      for (const s of [-1, 1]) shadedLimb(g, s * 5, -10, s * 7 + pose.walk * s * 0.4, -1, 4.5, '#3a6a5a', s < 0 ? 0.75 : 1);
      for (const s of [-1, 1]) for (const d of [-1.4, 0, 1.4]) limb(g, s * 7 + pose.walk * s * 0.4, -1, s * 7 + pose.walk * s * 0.4 + 2 + d, 0.4, 0.9, '#1e3a30');   // webbed toes
      for (let i = 0; i < 5; i++) {                                                          // back fin, a membrane on spines
        const x = -10 + i * 3, y = -30 + i * 1.6;
        polygon(g, [[x, y], [x + 1.5, y - 8 + sway], [x + 3.5, y - 6.5 + sway], [x + 3, y + 1]], i % 2 ? '#2a5a4a' : '#326a58', OUTLINE, 0.8);
        limb(g, x + 0.6, y, x + 1.5, y - 8 + sway, 0.7, '#1e3a30');
      }
      g.fillStyle = OUTLINE; g.beginPath(); g.ellipse(0, -20, 11.8, 13.8, 0.1, 0, TAU); g.fill();
      const body = g.createRadialGradient(-4, -27, 1, 0, -20, 14);
      body.addColorStop(0, '#7ab8a6'); body.addColorStop(0.5, '#4a8a7a'); body.addColorStop(1, '#244a40');
      g.fillStyle = body; g.beginPath(); g.ellipse(0, -20, 11, 13, 0.1, 0, TAU); g.fill();
      g.save(); g.clip();
      g.strokeStyle = 'rgba(20,50,40,.45)'; g.lineWidth = 0.7;                               // scales
      for (let row = 0; row < 6; row++) for (let col = 0; col < 5; col++) {
        const x = -9 + col * 4 + (row % 2) * 2, y = -30 + row * 4;
        g.beginPath(); g.arc(x, y, 2, 0.2, Math.PI - 0.2); g.stroke();
      }
      g.restore();
      const belly = g.createLinearGradient(2, -22, 2, -8);
      belly.addColorStop(0, '#a8d8c0'); belly.addColorStop(1, '#6aa890');
      g.fillStyle = belly; g.beginPath(); g.ellipse(2, -15, 6, 7, 0, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(40,90,70,.5)'; g.lineWidth = 0.7;
      for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(-3, -19 + i * 3); g.lineTo(7, -19 + i * 3); g.stroke(); }
      g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 1; g.lineCap = 'round';          // wet sheen
      g.beginPath(); g.arc(-2, -22, 8, Math.PI * 1.1, Math.PI * 1.45); g.stroke();
      softGlow(g, 6, -26, 5, 'rgba(232,255,138,.5)');
      ball(g, 6, -26, 2.2, '#e8ff8a'); g.fillStyle = '#1a1a1a'; g.beginPath(); g.ellipse(6.4, -26, 0.6, 1.8, 0, 0, TAU); g.fill();   // slit pupil
      g.fillStyle = '#1a3a30'; g.beginPath(); g.moveTo(2.5, -21.5); g.quadraticCurveTo(7, -18.5, 10.5, -22); g.quadraticCurveTo(7, -20, 2.5, -21.5); g.fill();
      for (const x of [4.5, 6.5, 8.5]) polygon(g, [[x - 0.6, -20.6], [x + 0.6, -20.6], [x, -19]], '#f0f0e0');   // needle teeth
      shadedLimb(g, 9, -18, 15, -12 + sway, 3.2, '#3a7a6a');                                 // grasping arm
      for (const d of [-2, 0, 2]) limb(g, 15, -12 + sway, 17.5, -10 + d + sway, 1, '#1e3a30');
    },
  },

  imp: {
    skin: '#e0502a', tunic: null, sleeve: '#e0502a', legs: '#c0401a', boots: null, top: -44, eyes: '#ffe08a', eyeSize: 1.4, limbWidth: 3.4,
    back(g) {                                                                        // bat wings
      for (const s of [1, -1]) polygon(g, [[-2, -28], [-2 - 14 * s, -40], [-2 - 11 * s, -30], [-2 - 15 * s, -24], [-4, -20]], '#8a2a1a', OUTLINE);
    },
    torso(g) { softGlow(g, 0, -20, 7, 'rgba(255,180,60,.5)'); },
    hat(g) {
      polygon(g, [[-4, -43], [-7, -51], [-1, -45]], '#3a1a10');                     // horns
      polygon(g, [[5, -44], [7, -52], [8, -43]], '#3a1a10');
    },
    weapon(g) { for (const d of [-2.5, 0, 2.5]) limb(g, 0, 0, 3 + d * 0.3, -4 + d, 1.1, '#2a1a10'); },                   // claws
  },

  bat: {
    top: -40,
    custom(g, pose) {
      const flap = Math.sin(pose.breathe * 4) * 6, y = -24 + pose.breathe;                   // hovers above the floor
      for (const s of [-1, 1]) {
        const wrist = [s * 9, y - 10 - flap], tips = [[s * 17, y - 5 - flap], [s * 14, y + 1], [s * 8, y], [s * 4, y + 3]];
        g.beginPath(); g.moveTo(0, y - 2); g.lineTo(...wrist); g.lineTo(...tips[0]);
        for (let i = 1; i < tips.length; i++) {                                               // scalloped trailing edge
          const [px, py] = tips[i - 1], [qx, qy] = tips[i];
          g.quadraticCurveTo((px + qx) / 2 - s * 0.5, (py + qy) / 2 - 2.5, qx, qy);
        }
        g.closePath();
        const wing = g.createLinearGradient(0, y - 12, s * 16, y + 2);
        wing.addColorStop(0, s < 0 ? '#3a2230' : '#5a3446'); wing.addColorStop(1, s < 0 ? '#22141c' : '#3a2230');
        g.fillStyle = wing; g.fill(); g.strokeStyle = OUTLINE; g.lineWidth = 0.9; g.stroke();
        for (const t of tips.slice(0, 3)) limb(g, ...wrist, ...t, 0.7, '#7a5a6a');          // finger bones
        limb(g, 0, y - 2, ...wrist, 1.4, '#6a4a5a');
        ball(g, ...wrist, 0.9, '#b8a0a8');                                                     // claw
      }
      g.fillStyle = OUTLINE; g.beginPath(); g.ellipse(0, y, 5.8, 6.8, 0, 0, TAU); g.fill();
      const body = g.createRadialGradient(-1.5, y - 3, 0.5, 0, y, 6.5);
      body.addColorStop(0, '#8a6a7a'); body.addColorStop(0.6, '#5a3a4a'); body.addColorStop(1, '#2e1e26');
      g.fillStyle = body; g.beginPath(); g.ellipse(0, y, 5, 6, 0, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(30,18,24,.5)'; g.lineWidth = 0.6;                                 // fur
      for (const [fx, fy] of [[-3, 1], [-1, 3], [1.5, 2], [3, -1], [-3.5, -2]]) { g.beginPath(); g.moveTo(fx, y + fy); g.lineTo(fx - 0.6, y + fy + 1.4); g.stroke(); }
      for (const s of [-1, 1]) {                                                              // ears
        polygon(g, [[s * 3, y - 5], [s * 4.4, y - 12], [s * 0.5, y - 6]], '#5a3a4a', OUTLINE, 0.7);
        polygon(g, [[s * 2.8, y - 6], [s * 3.8, y - 10], [s * 1.2, y - 6.4]], '#c88898');
      }
      softGlow(g, 2.3, y - 2, 4, 'rgba(255,60,60,.5)');
      ball(g, 1, y - 2, 1.2, '#ff3a3a'); ball(g, 3.6, y - 2, 1.2, '#ff3a3a');
      ball(g, 0.7, y - 2.4, 0.35, '#fff'); ball(g, 3.3, y - 2.4, 0.35, '#fff');
      ball(g, 2.3, y + 0.4, 0.8, '#c88898');                                                  // snout
      polygon(g, [[1.2, y + 1.8], [2, y + 1.8], [1.6, y + 4.2]], '#f6f2e6');                  // fangs
      polygon(g, [[2.8, y + 1.8], [3.6, y + 1.8], [3.2, y + 4.2]], '#f6f2e6');
      for (const s of [-1, 1]) limb(g, s * 1.6, y + 5.5, s * 2, y + 7.5, 0.8, '#2e1e26');    // tucked feet
    },
  },

  troll: {
    skin: '#6a7a5a', tunic: '#5a4a30', sleeve: '#6a7a5a', legs: '#5a6a4a', boots: null, build: 1.3, limbWidth: 5, top: -54, eyes: '#ffd35a', eyeSize: 1.3,
    torso(g) { limb(g, -8, -16, 8, -16, 2, '#3a2a1a'); for (const [x, y] of [[-4, -25], [4, -22]]) ball(g, x, y, 1.6, '#4a5a3a'); },   // warts and rope belt
    hat(g) {
      g.fillStyle = '#3a3a2a'; for (const x of [-5, -1, 3]) polygon(g, [[x, -44], [x + 3, -44], [x + 1, -50]], '#3a3a2a');       // tufts
      polygon(g, [[4, -36], [11, -34], [6, -32]], '#5a6a4a', OUTLINE);                                                    // big nose
    },
    face(g) { ball(g, 2.6, -38.5, 1.3, '#ffd35a'); ball(g, 6.4, -38.5, 1.3, '#ffd35a'); polygon(g, [[3, -30], [4.5, -30], [3.6, -27]], '#e8e4d0'); polygon(g, [[7, -30], [8.5, -30], [7.6, -27]], '#e8e4d0'); },
    weapon(g) { limb(g, 0, 6, 3, -16, 3.4, '#6b4a2a'); ball(g, 3.4, -17, 5, '#7a5a3a'); },                              // a knotted club
  },

  zombie: {
    skin: '#8a9a7a', tunic: '#4a4a3e', sleeve: '#8a9a7a', legs: '#3a3a34', boots: null, top: -49, eyes: '#e8f0a0',
    torso(g) {
      polygon(g, [[-7, -14], [-3, -12], [-6, -10]], '#4a4a3e');                                                           // torn hem
      limb(g, -4, -24, 2, -20, 1, '#6a2a2a'); limb(g, 3, -27, 6, -22, 1, '#6a2a2a');                                    // old wounds
    },
    hat(g) { for (const x of [-4, 0, 4]) limb(g, x, -44, x - 2, -47, 1, '#4a3a2a'); },                                // stringy hair
    face(g) { ball(g, 3.2, -37.5, 1.5, '#e8f0a0'); ball(g, 6.6, -37.5, 1, '#e8f0a0'); limb(g, 2, -32, 8, -31, 1.6, '#3a1a1a'); },
    weapon(g) { for (const d of [-2, 0, 2]) limb(g, 0, 0, 4, -1 + d, 1.4, '#7a8a6a'); },                               // grasping fingers
  },

  siren: {
    skin: '#9ad0d8', tunic: '#2a6a7a', sleeve: '#9ad0d8', robe: true, top: -56, eyes: '#e8ffff', eyeSize: 1.3,
    torso(g) { for (const [x, y] of [[-6, -6], [-2, -10], [3, -6], [6, -12], [0, -18]]) ball(g, x, y, 1.3, '#5ab8c8'); },     // scales
    hat(g) {
      g.strokeStyle = '#2a8a7a'; g.lineWidth = 3; g.lineCap = 'round';                                                    // long weedy hair
      for (const [x, d] of [[-6, -3], [-3, -2], [0, -1]]) { g.beginPath(); g.moveTo(x, -44); g.quadraticCurveTo(x - 6, -34, x + d - 4, -20); g.stroke(); }
      polygon(g, [[-4, -46], [-1, -51], [2, -46]], '#f0e0d0'); ball(g, -1, -47, 1.2, '#e8ffff');                          // shell comb
    },
    weapon(g) { softGlow(g, 2, -4, 7, 'rgba(120,230,255,.7)'); for (const d of [0, 3]) { g.strokeStyle = '#c8f8ff'; g.lineWidth = 1; g.beginPath(); g.arc(2, -4, 2 + d, -0.8, 0.8); g.stroke(); } },
  },

  golem: {
    top: -54,
    custom(g, pose) {
      const glow = 0.75 + 0.25 * Math.sin(pose.breathe * 3);
      const rock = (pts, light = 0.15, dark = 0.6, base = '#5a3a30') => {                    // a slab of stone lit from the upper left
        const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
        const grad = g.createLinearGradient(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
        grad.addColorStop(0, lightHex(base, light)); grad.addColorStop(0.5, base); grad.addColorStop(1, shadeHex(base, dark));
        polygon(g, pts, grad, OUTLINE, 1.3);
      };
      for (const s of [-1, 1]) {
        const x = s * 6 + pose.walk * s * 0.4;
        rock([[x - 4.5, -15], [x + 4, -15], [x + 5.5, 0], [x - 5.5, 0]], 0.1, 0.55, s < 0 ? '#3e2a24' : '#4a3430');
        limb(g, x - 3, -7, x + 3, -8, 0.8, 'rgba(0,0,0,.35)');
      }
      g.save(); g.translate(0, pose.breathe);
      softGlow(g, 0, -24, 18, `rgba(255,120,40,${0.35 * glow})`);
      rock([[-18, -35], [-12, -37], [-13, -15], [-19.5, -17]], 0.05, 0.5, '#3e2a24');      // far fist
      rock([[-13, -36], [-2, -39], [12, -38], [15, -14], [3, -11], [-12, -12]], 0.18, 0.55);  // trunk
      g.fillStyle = 'rgba(255,255,255,.08)'; polygon(g, [[-12, -35], [-2, -38], [-3, -30], [-11, -28]], 'rgba(255,255,255,.08)');
      for (const [x, y, r] of [[-8, -20, 1.2], [6, -14, 1], [9, -30, 0.9], [-5, -34, 0.8], [11, -22, 1.1]]) {   // chips and pits
        ball(g, x, y, r, 'rgba(0,0,0,.3)'); ball(g, x - r * 0.3, y - r * 0.3, r * 0.45, 'rgba(255,220,200,.12)');
      }
      g.strokeStyle = `rgba(255,${150 + 60 * glow | 0},60,${glow})`; g.lineWidth = 3.2; g.lineCap = 'round'; g.lineJoin = 'round';
      const seams = () => { g.beginPath(); g.moveTo(-8, -32); g.lineTo(-3, -25); g.lineTo(-7, -17); g.moveTo(6, -34); g.lineTo(2, -26); g.lineTo(8, -18); g.moveTo(-3, -25); g.lineTo(2, -26); g.stroke(); };
      g.globalAlpha *= 0.35; seams(); g.globalAlpha /= 0.35;                                 // the seams' glow
      g.lineWidth = 1.5; g.strokeStyle = '#ffb040'; seams();
      g.lineWidth = 0.6; g.strokeStyle = '#fff0a0'; seams();
      ball(g, 0, -25.5, 2.4 * glow, '#ffd35a');                                              // molten heart
      rock([[-5, -47], [7, -47], [9.5, -37], [-6, -37]], 0.22, 0.55, '#4a3430');             // head
      polygon(g, [[-5.5, -44], [9, -44.5], [9.3, -42], [-5, -41.5]], '#2e201c');              // brow ridge
      for (const ex of [1.5, 5.8]) { softGlow(g, ex, -40, 4, `rgba(255,200,80,${0.6 * glow})`); ball(g, ex, -40, 1.3, '#ffe07a'); }
      limb(g, 0, -38.2, 6.5, -38.4, 0.9, `rgba(255,140,40,${glow})`);                         // a glowing mouth crack
      rock([[13, -36], [19.5, -32], [21.5, -14], [14, -13.5]], 0.15, 0.5);                     // near fist
      for (const y of [-19, -16]) limb(g, 15, y, 20.5, y + 0.4, 0.7, 'rgba(0,0,0,.35)');      // knuckles
      softGlow(g, 17, -18, 4, `rgba(255,140,40,${0.7 * glow})`); ball(g, 17, -18, 1.6, '#ff9a30');
      if (Math.sin(pose.breathe * 2) > 0) ball(g, 18.5, -11 + (pose.breathe % 1) * 4, 0.9, '#ff8a30');   // a molten drip
      g.restore();
    },
  },
  spiderQueen: { top: -40, custom: (g, pose) => drawSpider(g, pose, '#7a2a9a', '#8a3aa8', true) },

  lich: {
    skin: '#d8d4c0', tunic: '#3a2a5a', sleeve: '#2e2248', robe: true, top: -60,
    torso(g) { limb(g, -9.5, -2, 9.5, -2, 1.8, '#e0b33c'); for (let i = 0; i < 3; i++) limb(g, -4, -26 + i * 3, 4, -26 + i * 3, 1, 'rgba(216,212,192,.6)'); },
    face(g) {
      g.fillStyle = '#1a1a1a';
      g.beginPath(); g.ellipse(2.8, -37.5, 1.9, 2.4, 0, 0, TAU); g.fill();
      g.beginPath(); g.ellipse(6.6, -37.5, 1.9, 2.4, 0, 0, TAU); g.fill();
      ball(g, 2.8, -37.5, 0.9, '#c08aff'); ball(g, 6.6, -37.5, 0.9, '#c08aff');
      g.strokeStyle = '#1a1a1a'; g.lineWidth = 0.8;
      for (let x = 1; x <= 7; x += 1.5) { g.beginPath(); g.moveTo(x, -31.5); g.lineTo(x, -30); g.stroke(); }
    },
    hat(g) {
      g.fillStyle = '#e0b33c';
      g.fillRect(-7, -46, 16, 3);
      for (const x of [-6, -1.5, 3, 7.5]) polygon(g, [[x - 1.6, -46], [x + 1.6, -46], [x, -52]], '#e0b33c');
      ball(g, 1, -44.5, 1.2, '#c08aff');
    },
    weapon(g) {
      limb(g, 0, 12, 1, -26, 2.4, '#2a1a2a');
      softGlow(g, 1, -29, 9, 'rgba(192,138,255,.8)');
      ball(g, 1, -29, 3, '#e8d8ff');
    },
  },

  emberKing: {
    skin: '#4a3430', tunic: '#2e2220', sleeve: '#4a3430', legs: '#3a2a26', boots: '#1e1412', build: 1.6, top: -64, eyes: '#ffb020', eyeSize: 1.5,
    torso(g) {
      softGlow(g, 0, -21, 10, 'rgba(255,120,40,.55)');
      g.strokeStyle = '#ff8a30'; g.lineWidth = 1.4; g.lineCap = 'round';           // molten cracks
      g.beginPath(); g.moveTo(-6, -27); g.lineTo(-2, -21); g.lineTo(-5, -15); g.moveTo(5, -28); g.lineTo(2, -22); g.lineTo(6, -16); g.stroke();
      ball(g, 0, -21, 2.6, '#ffd35a');
    },
    hat(g) {                                                                        // a crown of flame
      softGlow(g, 1, -50, 14, 'rgba(255,140,40,.6)');
      g.fillStyle = '#e0b33c'; g.fillRect(-7, -47, 16, 3);
      for (const [x, h] of [[-6, 7], [-1.5, 10], [3, 8], [7.5, 6]]) polygon(g, [[x - 2, -47], [x + 2, -47], [x, -47 - h]], '#ff7a20');
    },
    weapon(g) {                                                                     // a molten maul
      limb(g, 0, 6, 2, -18, 2.6, '#2a1a14');
      polygon(g, [[-3, -18], [8, -21], [9, -13], [-2, -11]], '#5a3a30', OUTLINE);
      softGlow(g, 3, -16, 8, 'rgba(255,120,40,.7)');
    },
  },

  necromancer: {
    skin: '#c8c8b8', tunic: '#2a2234', sleeve: '#1e1828', robe: true, top: -50,
    torso(g) { limb(g, -9.5, -2, 9.5, -2, 1.8, '#7a4ab8'); ball(g, 0, -17, 1.8, '#e8e4d0'); },
    hat(g) {
      g.beginPath(); g.arc(1, -38, 9.8, Math.PI * 0.75, Math.PI * 2.15); g.lineTo(-8, -28); g.closePath();
      g.fillStyle = '#1e1828'; g.fill(); g.strokeStyle = OUTLINE; g.lineWidth = 1; g.stroke();
      g.fillStyle = '#c8c8b8'; g.beginPath(); g.ellipse(4, -36, 4.6, 5.4, 0, 0, TAU); g.fill();
      ball(g, 3, -37, 1, '#8aff8a'); ball(g, 6, -37, 1, '#8aff8a');
    },
    face() {},
    weapon(g) {
      limb(g, 0, 12, 1, -24, 2.4, '#3a2a2a');
      softGlow(g, 1, -27, 8, 'rgba(140,255,140,.6)');
      ball(g, 1, -27, 3.6, '#e8e4d0'); ball(g, -0.3, -27.5, 0.9, '#1a1a1a'); ball(g, 2.3, -27.5, 0.9, '#1a1a1a');
    },
  },
};

/** Spiders: eight jointed legs, a hairy bulbous abdomen, a cluster of eyes and fangs; the queen wears a crown. */
function drawSpider(g, pose, abdomenColor, headColor, queen) {
  g.save(); g.scale(1.35, 1.35);
  g.lineCap = 'round'; g.lineJoin = 'round';
  const legW = queen ? 2.6 : 2.2;
  for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
    const lift = (i % 2 ? pose.walk : -pose.walk) * 0.5;
    const hip = [side * 2 + 2, -10], knee = [side * (9 + i * 1.6) + 2, -17 + i * 2.6 + lift], foot = [side * (12 + i * 2.2) + 2, 0];
    const dim = side < 0 ? 0.7 : 1, color = dim < 1 ? shadeHex('#6a4a78', 0.7) : '#6a4a78';
    for (const [a, b] of [[hip, knee], [knee, foot]]) { limb(g, ...a, ...b, legW + 1.2, OUTLINE); limb(g, ...a, ...b, legW, color); }
    limb(g, knee[0] - 0.4, knee[1] - 0.5, (knee[0] + hip[0]) / 2, (knee[1] + hip[1]) / 2 - 0.5, 0.6, `rgba(220,190,240,${0.35 * dim})`);   // shine on the thigh
    ball(g, ...knee, legW * 0.55, shadeHex('#6a4a78', 0.6 * dim));                                // joint
    g.strokeStyle = `rgba(30,15,40,${0.5 * dim})`; g.lineWidth = 0.4;                             // bristles
    for (const t of [0.35, 0.6]) {
      const x = knee[0] + (foot[0] - knee[0]) * t, y = knee[1] + (foot[1] - knee[1]) * t;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + side * 1.4, y - 1); g.stroke();
    }
  }
  // Abdomen.
  g.fillStyle = OUTLINE; g.beginPath(); g.ellipse(-6, -13, 10.2, 8.2, -0.2, 0, TAU); g.fill();
  const abd = g.createRadialGradient(-9, -17, 1, -6, -13, 10);
  abd.addColorStop(0, lightHex(abdomenColor, 0.3)); abd.addColorStop(0.55, abdomenColor); abd.addColorStop(1, shadeHex(abdomenColor, 0.5));
  g.fillStyle = abd; g.beginPath(); g.ellipse(-6, -13, 9.5, 7.5, -0.2, 0, TAU); g.fill();
  g.strokeStyle = shadeHex(abdomenColor, 0.45); g.lineWidth = 0.5;                                 // hairs round the edge
  for (let a = 0.4; a < TAU; a += 0.45) {
    const x = -6 + Math.cos(a) * 9.3, y = -13 + Math.sin(a) * 7.3;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 1.4, y + Math.sin(a) * 1.4); g.stroke();
  }
  polygon(g, [[-8, -17], [-4, -17], [-6, -13], [-4, -9], [-8, -9], [-6, -13]], queen ? '#ffd35a' : '#c03a3a');   // hourglass
  if (queen) for (const [x, y] of [[-11, -14], [-1.5, -14], [-9, -9.5], [-3, -18.5]]) ball(g, x, y, 0.9, '#ffd35a');
  g.fillStyle = 'rgba(255,255,255,.22)'; g.beginPath(); g.ellipse(-9, -17.5, 3.4, 1.6, -0.5, 0, TAU); g.fill();   // gloss
  // Head.
  g.fillStyle = OUTLINE; g.beginPath(); g.ellipse(5, -11, 6.2, 5.2, 0, 0, TAU); g.fill();
  const hd = g.createRadialGradient(3.5, -13, 0.5, 5, -11, 6);
  hd.addColorStop(0, lightHex(headColor, 0.3)); hd.addColorStop(1, shadeHex(headColor, 0.6));
  g.fillStyle = hd; g.beginPath(); g.ellipse(5, -11, 5.6, 4.6, 0, 0, TAU); g.fill();
  for (const [x, y, r] of [[7, -13, 1.1], [9, -11.5, 1.1], [6.5, -10.5, 0.9], [5, -13.6, 0.7], [8.4, -14, 0.7]]) {   // eye cluster
    ball(g, x, y, r, '#ff3a3a'); ball(g, x - r * 0.35, y - r * 0.35, r * 0.35, '#fff');
  }
  for (const d of [0, 2]) {                                                                          // fangs
    limb(g, 8.5 + d * 0.4, -8.2, 9 + d * 0.5, -5.4, 1.6, shadeHex(headColor, 0.5));
    limb(g, 9 + d * 0.5, -5.4, 8.2 + d * 0.5, -4, 1, '#e8e4d0');
  }
  if (queen) {                                                                                       // crown
    for (const x of [1, 4, 7]) polygon(g, [[x - 1.5, -15], [x + 1.5, -15], [x, -20.5]], '#e0b33c', OUTLINE, 0.6);
    limb(g, -0.5, -15, 8.5, -15, 1.4, '#e0b33c');
    ball(g, 4, -16.6, 0.9, '#5ad8ff'); ball(g, 3.7, -16.9, 0.3, '#fff');
  }
  g.restore();
}

/** Mix a #rrggbb colour toward white by `amount` (0..1). */
function lightHex(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const ch = s => Math.round(((n >> s) & 255) + (255 - ((n >> s) & 255)) * amount);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

/**
 * A rounded limb with some volume: a dark outline, the colour, and a lit edge toward the light
 * (which comes from the upper left, in front of a figure facing right). `dim` darkens far limbs.
 */
function shadedLimb(g, x1, y1, x2, y2, width, color, dim = 1) {
  limb(g, x1, y1, x2, y2, width + 1.4, OUTLINE);
  limb(g, x1, y1, x2, y2, width, dim === 1 ? color : shadeHex(color, dim));
  const len = Math.hypot(x2 - x1, y2 - y1) || 1, nx = -(y2 - y1) / len, ny = (x2 - x1) / len;
  const side = nx > 0 ? -1 : 1, off = width * 0.24 * side;                 // the side facing up-left
  const alpha = g.globalAlpha;
  g.globalAlpha = alpha * 0.55 * dim;
  limb(g, x1 + nx * off, y1 + ny * off, x2 + nx * off, y2 + ny * off, Math.max(0.6, width * 0.3), lightHex(color, 0.35));
  g.globalAlpha = alpha;
}

/** A hand: a ball with a little shading. */
function drawHand(g, x, y, r, skin, dim = 1) {
  ball(g, x, y, r + 0.6, OUTLINE);
  const grad = g.createRadialGradient(x - r * 0.35, y - r * 0.35, 0.2, x, y, r);
  grad.addColorStop(0, dim === 1 ? lightHex(skin, 0.2) : shadeHex(skin, dim));
  grad.addColorStop(1, shadeHex(skin, 0.8 * dim));
  ball(g, x, y, r, grad);
}

/** pose: { walk: leg swing in px, breathe: px, swing: 0..1 attack arm swing } */
function drawFigure(g, look, pose = { walk: 0, breathe: 0, swing: 0 }) {
  if (look.custom) { look.custom(g, pose); return; }
  const build = look.build || 1;
  const shoulderX = 7 * build;
  const limbW = look.limbWidth || 4.5;
  const bony = limbW < 3;                                                    // skeletons: thin bones, no volume
  const arm = (x1, y1, x2, y2, w, color, dim) => (bony ? limb(g, x1, y1, x2, y2, w, dim === 1 ? color : shadeHex(color, dim)) : shadedLimb(g, x1, y1, x2, y2, w, color, dim));
  const hand = (x, y, r, dim) => (bony ? ball(g, x, y, r, dim === 1 ? look.skin : shadeHex(look.skin, dim)) : drawHand(g, x, y, r, look.skin, dim));

  look.back?.(g);

  // Legs (far leg darker), or feet peeking out under a robe.
  for (const side of [-1, 1]) {
    const x = side * 3.4 * build + (look.robe ? 0 : pose.walk * side);
    const far = side < 0;
    if (look.robe) { ball(g, x + 1.5, -1.2, 2.6, far ? '#2a1a10' : '#3a2416'); continue; }
    arm(x, -14, x + pose.walk * side * 0.4, -3, (limbW + 0.5) * build, look.legs, far ? 0.72 : 1);
    if (look.boots) {
      roundRectPath(g, x - 3 * build, -4.6, 7 * build, 4.6, 1.8);
      g.fillStyle = far ? shadeHex(look.boots, 0.72) : look.boots; g.fill();
      g.strokeStyle = OUTLINE; g.lineWidth = 0.9; g.stroke();
      limb(g, x - 2 * build, -4, x + 2.6 * build, -4, 0.9, lightHex(look.boots, far ? 0.1 : 0.25));   // cuff
      ball(g, x + 2.4 * build, -2.6, 0.9, `rgba(255,255,255,${far ? 0.08 : 0.18})`);                  // toe shine
    } else {
      ball(g, x + 1.2, -1.6, 2.4 * build, far ? shadeHex(look.skin, 0.75) : look.skin);
    }
  }

  g.save();
  g.translate(0, pose.breathe);

  // Far arm.
  const farHand = [-shoulderX - 1, FIGURE.shoulderY + FIGURE.handDrop];
  arm(-shoulderX, FIGURE.shoulderY, ...farHand, limbW * build, look.sleeve, 0.72);
  hand(...farHand, 2.3 * build, 0.8);
  if (look.offhand) { g.save(); g.translate(...farHand); look.offhand(g); g.restore(); }

  // Body, lit from the front-left and darker toward the back and the hem.
  if (look.robe) {
    const grad = g.createLinearGradient(-10, -29, 10, -2);
    grad.addColorStop(0, lightHex(look.tunic, 0.18)); grad.addColorStop(0.45, look.tunic); grad.addColorStop(1, shadeHex(look.tunic, 0.6));
    polygon(g, [[-shoulderX, -29], [shoulderX, -29], [10, -2], [-10, -2]], grad, OUTLINE, 1.2);
    g.strokeStyle = shadeHex(look.tunic, 0.62); g.lineWidth = 0.9; g.lineCap = 'round';             // folds
    g.beginPath(); g.moveTo(-3, -16); g.quadraticCurveTo(-4.5, -9, -5.5, -3); g.moveTo(4, -15); g.quadraticCurveTo(5, -9, 6.5, -3); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.moveTo(-1, -14); g.quadraticCurveTo(-1.5, -8, -2, -3); g.stroke();
  } else if (look.tunic) {
    roundRectPath(g, -shoulderX, -29.5, shoulderX * 2, 17, 4.5);
    const grad = g.createLinearGradient(-shoulderX, -29.5, shoulderX, -12.5);
    grad.addColorStop(0, lightHex(look.tunic, 0.2)); grad.addColorStop(0.5, look.tunic); grad.addColorStop(1, shadeHex(look.tunic, 0.68));
    g.fillStyle = grad; g.fill(); g.strokeStyle = OUTLINE; g.lineWidth = 1.2; g.stroke();
    g.save(); g.clip();
    g.fillStyle = 'rgba(0,0,0,.14)'; g.fillRect(-shoulderX, -16, shoulderX * 2, 4);                // hem shade
    g.strokeStyle = 'rgba(0,0,0,.16)'; g.lineWidth = 0.8;                                         // a crease
    g.beginPath(); g.moveTo(2 * build, -27); g.quadraticCurveTo(3 * build, -21, 1.5 * build, -14); g.stroke();
    g.restore();
  }
  look.torso?.(g);

  // Neck, with the head's shadow falling on the chest.
  if (look.tunic || look.robe) { g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.ellipse(1.2, -28.6, 4.6, 1.7, 0, 0, TAU); g.fill(); }
  limb(g, 0.5, -31, 0.5, -28, 4, shadeHex(look.skin, 0.8));

  // Head: shaded like a ball, with an ear, a nose and proper eyes unless the look draws its own face.
  const { headX: hx, headY: hy, headR: hr } = FIGURE;
  ball(g, hx, hy, hr + 0.7, OUTLINE);
  const head = g.createRadialGradient(hx - 2.6, hy - 3, 0.5, hx, hy, hr);
  head.addColorStop(0, lightHex(look.skin, 0.22)); head.addColorStop(0.55, look.skin); head.addColorStop(1, shadeHex(look.skin, 0.74));
  ball(g, hx, hy, hr, head);
  if (!look.face && !bony) {
    ball(g, hx - 2.6, hy + 0.6, 1.9, shadeHex(look.skin, 0.82));                                    // ear
    ball(g, hx - 2.4, hy + 0.6, 0.9, shadeHex(look.skin, 0.62));
    ball(g, hx + 7.4, hy + 1.8, 1.25, shadeHex(look.skin, 0.86));                                   // nose
    ball(g, 2.8, -33.6, 1.1, 'rgba(230,90,90,.18)');                                                // cheek
    limb(g, 4.6, -32.6, 7, -32.8, 0.8, shadeHex(look.skin, 0.55));                                  // mouth
  }
  if (look.face) look.face(g);
  else {
    const size = look.eyeSize || 1.15, color = look.eyes;
    for (const ex of [3.2, 6.6]) {
      if (color) {                                                                                  // monsters: glowing eyes
        if (color.length === 7) ball(g, ex, -37.5, size + 1, `${color}44`);
        ball(g, ex, -37.5, size, color);
      } else {
        g.fillStyle = '#f6f2ea'; g.beginPath(); g.ellipse(ex, -37.5, size * 0.95, size * 1.15, 0, 0, TAU); g.fill();
        ball(g, ex + 0.3, -37.4, size * 0.72, '#2a1a10');
      }
      ball(g, ex - 0.35, -37.9, Math.max(0.3, size * 0.28), 'rgba(255,255,255,.9)');               // catch-light
    }
    limb(g, 2, -39.4, 4.4, -39.9, 0.8, 'rgba(40,24,14,.55)');                                       // brows
    limb(g, 5.6, -39.9, 8, -40.2, 0.8, 'rgba(40,24,14,.55)');
  }
  g.fillStyle = 'rgba(255,255,255,.16)'; g.beginPath(); g.ellipse(-1.6, -40.8, 3.4, 2, -0.5, 0, TAU); g.fill();  // shine
  look.hat?.(g);
  look.front?.(g);

  // Near arm with weapon; it swings forward while attacking.
  g.save();
  g.translate(shoulderX, FIGURE.shoulderY);
  g.rotate(-pose.swing * 1.1);
  arm(0, 0, 1, FIGURE.handDrop, limbW * build, look.sleeve, 1);
  g.translate(1, FIGURE.handDrop);
  look.weapon?.(g);
  hand(0, 0, 2.3 * build, 1);
  g.restore();

  g.restore();
}

/** Floor, pits and tile edges never change during a battle, so draw them once. */
function buildTerrainCache() {
  const layer = document.createElement('canvas');
  layer.width = CONFIG.width * CONFIG.pixelRatio;
  layer.height = CONFIG.height * CONFIG.pixelRatio;
  const g = layer.getContext('2d');
  g.scale(CONFIG.pixelRatio, CONFIG.pixelRatio);

  const cells = [...Hex.all].sort((a, b) => Hex.center(a).y - Hex.center(b).y || a.c - b.c);
  for (const cell of cells) {
    const { x: cx, y: cy } = Hex.center(cell);
    const tile = tileAt(cell);
    if (tile === TILE.PIT) drawPitTile(g, cx, cy);
    else drawFloorTile(g, cell, cx, cy, tile === TILE.WALL);
    if (tile === TILE.WATER) drawWaterTile(g, cell, cx, cy);
    if (tile === TILE.LAVA) drawLavaTile(g, cell, cx, cy);
    if (tile === TILE.FLOOR) drawFloorDecor(g, cell, cx, cy);
  }
  return layer;
}

function drawPitTile(g, cx, cy) {
  Hex.tracePath(g, cx, cy, 1, 2); g.fillStyle = '#060509'; g.fill();
  const grad = g.createRadialGradient(cx, cy, 2, cx, cy, Hex.S * 0.9);
  grad.addColorStop(0, '#000'); grad.addColorStop(1, '#1c1722');
  Hex.tracePath(g, cx, cy, 0.92, 2); g.fillStyle = grad; g.fill();
  const v = Hex.corners(cx, cy, 1, 2);                         // lit far rim
  g.strokeStyle = 'rgba(125,105,145,.55)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(...v[3]); g.lineTo(...v[4]); g.lineTo(...v[5]); g.lineTo(...v[0]); g.stroke();
  g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 4; Hex.tracePath(g, cx, cy, 0.8, 4); g.stroke();
}

/** Battle colours for the current dungeon theme (menu battles use the cellars). */
const battleTheme = () => themeById(battle && battle.encounter.theme).battle;

/* ---- battle tiles in the look of the dungeon floor ----
   A fight met in the dungeon is drawn with that floor's own floor and wall textures (the ones the
   explore view uses), toned to battle brightness and tinted by the floor's light. Other battles use
   the theme's plain colours. */

const BATTLE_LOOKS = {};

const textureAverage = tex => {
  const sum = [0, 0, 0];
  for (let i = 0; i < tex.length; i += 3) { sum[0] += tex[i]; sum[1] += tex[i + 1]; sum[2] += tex[i + 2]; }
  return sum.map(v => v / (tex.length / 3));
};

/** How much to brighten or darken a texture so its average sits near `target`, keeping some of its own lightness. */
const toneFor = (rgb, target, lo, hi) => clamp(Math.pow(target / Math.max(1, rgb[0] * 0.3 + rgb[1] * 0.59 + rgb[2] * 0.11), 0.6), lo, hi);

/** A 64 × 64 texture as a canvas, each channel multiplied by `mult`. */
function textureCanvas(tex, mult) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d'), img = g.createImageData(64, 64);
  for (let p = 0, i = 0; p < 64 * 64; p++, i += 3) {
    img.data[p * 4] = tex[i] * mult[0]; img.data[p * 4 + 1] = tex[i + 1] * mult[1]; img.data[p * 4 + 2] = tex[i + 2] * mult[2];
    img.data[p * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return canvas;
}

function texturePattern(canvas, sx, sy) {
  const pattern = canvas.getContext('2d').createPattern(canvas, 'repeat');
  if (pattern && pattern.setTransform && typeof DOMMatrix === 'function') pattern.setTransform(new DOMMatrix().scale(sx, sy));
  return pattern;
}

/** The floor's battle look, or null for battles away from the dungeon. */
function battleLook() {
  if (!battle) return null;
  if (battle.look !== undefined) return battle.look;
  const { theme: themeId, depth } = battle.encounter;
  if (!themeId || !depth || battle.context !== 'dungeon') return (battle.look = null);
  const theme = themeById(themeId), styleId = wallStyleFor(depth), key = `${theme.id}:${styleId}`;
  if (BATTLE_LOOKS[key]) return (battle.look = BATTLE_LOOKS[key]);

  const textures = texturesFor(theme, depth), style = WALL_STYLES[styleId];
  // A floor of lava would read as one big hazard, so molten floors fight on the cracked basalt around it.
  const floorTex = style.floor === 'lava' ? themedFloorTexture('ember', style.floorColor) : textures.floor;
  const wallTex = textures[MAP.WALL];
  const floorAvg = textureAverage(floorTex), wallAvg = textureAverage(wallTex);
  const floorK = toneFor(floorAvg, 78, 0.45, 1.15), wallK = toneFor(wallAvg, 60, 0.42, 1.1);
  const floorMult = theme.light.map(l => l * floorK), wallMult = theme.light.map(l => l * wallK);
  const floorCanvas = textureCanvas(floorTex, floorMult), wallCanvas = textureCanvas(wallTex, wallMult);
  return (battle.look = BATTLE_LOOKS[key] = {
    floor: texturePattern(floorCanvas, 1, BOARD.squash),             // laid flat, like the hex tops
    floorRgb: floorAvg.map((v, k) => v * floorMult[k]),
    wall: texturePattern(wallCanvas, 0.5, 0.5),                       // battle walls are short, so smaller blocks
    wallRgb: wallAvg.map((v, k) => v * wallMult[k]),
    wallTop: texturePattern(wallCanvas, 0.75, 0.75 * BOARD.squash),
    moss: theme.moss > 0.05,
    textures, wallMult, styleId, decor: {},
  });
}

/* ---- wall decorations on battle walls ----
   Some walls carry one of the dungeon's wall decorations (a torch, a banner, a carved face...) on the
   face toward the viewer, chosen with the same weights the floor's wall style uses in the explore view.
   Those walls stand a little taller, so the decoration has room. */

const BATTLE_DECOR = ['torch', 'banner', 'shield', 'mask', 'candles', 'skull', 'chains', 'rune', 'grate'];
const DECOR_WALL_HEIGHT = 42;
const DECOR_CROP = [10, 2, 44, 52];                 // the middle of the 64 × 64 painting, where the decoration is

/** The decoration on this battle wall, or null. Worked out once per battle, the same every frame. */
function battleDecor(cell) {
  const look = battleLook();
  if (!look) return null;
  if (!battle.decor) {
    battle.decor = new Map();
    const { depth, group } = battle.encounter, salt = depth * 97 + (group ? group.x * 7 + group.y * 131 : 0);
    const tilt = STYLE_DECOR[look.styleId] || {};
    const weights = BATTLE_DECOR.map(id => WALL_DECOR[id].room * (tilt[id] ?? 1)), total = weights.reduce((a, b) => a + b, 0);
    for (const c of Hex.all) {
      if (tileAt(c) !== TILE.WALL) continue;
      const front = Hex.neighbor(c, 5);                                   // the hex below: is the front face in view?
      if (Hex.inBounds(front) && tileAt(front) === TILE.WALL) continue;
      if (hash(c.c, c.r, salt) > 0.5) continue;
      let roll = hash(c.c, c.r, salt + 1) * total, pick = 0;
      while (pick < weights.length - 1 && roll >= weights[pick]) roll -= weights[pick++];
      battle.decor.set(Hex.key(c), { id: BATTLE_DECOR[pick], v: Math.floor(hash(c.c, c.r, salt + 2) * 6), phase: Math.floor(hash(c.c, c.r, salt + 3) * 3) });
    }
  }
  return battle.decor.get(Hex.key(cell)) || null;
}

/** A decorated wall face as a canvas toned like the battle walls, and what of it shines at full strength. */
function battleDecorArt(look, decor, frame) {
  const key = `${decor.id}:${decor.v}:${frame}`;
  if (look.decor[key]) return look.decor[key];
  const { tex, glow } = decoratedTexture(look.textures, MAP.WALL, decor, frame);
  let shine = null;
  if (glow) {
    shine = document.createElement('canvas');
    shine.width = shine.height = 64;
    const g = shine.getContext('2d'), img = g.createImageData(64, 64);
    for (let p = 0; p < 64 * 64; p++) {
      img.data[p * 4] = tex[p * 3]; img.data[p * 4 + 1] = tex[p * 3 + 1]; img.data[p * 4 + 2] = tex[p * 3 + 2]; img.data[p * 4 + 3] = glow[p];
    }
    g.putImageData(img, 0, 0);
  }
  return (look.decor[key] = { face: textureCanvas(tex, look.wallMult), shine });
}

const decorFrame = (decor, now) => (Math.floor(now / 110) + decor.phase) % (WALL_DECOR[decor.id].frames || 1);

/** Torches and candles throw a flickering warm light on the floor in front of their walls. */
function drawDecorLight(now) {
  if (!battleLook()) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const cell of Hex.all) {
    const decor = tileAt(cell) === TILE.WALL && battleDecor(cell);
    if (!decor || (decor.id !== 'torch' && decor.id !== 'candles')) continue;
    const { x, y } = Hex.center(cell), fy = y + Hex.S * Hex.K;
    const flicker = 0.85 + 0.15 * Math.sin(now / 90 + cell.c * 3.1) * Math.sin(now / 37 + cell.r);
    const radius = (decor.id === 'torch' ? 95 : 60) * (0.96 + 0.04 * flicker), strength = (decor.id === 'torch' ? 0.34 : 0.2) * flicker;
    const glow = ctx.createRadialGradient(x, fy, 4, x, fy, radius);
    glow.addColorStop(0, `rgba(255,150,60,${strength})`); glow.addColorStop(1, 'rgba(255,110,30,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.ellipse(x, fy, radius, radius * Hex.K, 0, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

/** The neighbour each hex edge (corner i to corner i + 1) looks onto, as a Hex direction. */
const EDGE_DIR = [0, 5, 4, 3, 2, 1];
const isWaterAt = cell => Hex.inBounds(cell) && tileAt(cell) === TILE.WATER;

/**
 * Shallow water: deep in the middle of a pool and pale where it laps the stone. Edges against
 * other water stay open, so neighbouring water hexes read as one pool, with a shore line and
 * foam only where the water meets dry ground.
 */
function drawWaterTile(g, cell, cx, cy) {
  const v = Hex.corners(cx, cy), ry = Hex.S * Hex.K;
  const shore = EDGE_DIR.map(dir => !isWaterAt(Hex.neighbor(cell, dir)));
  const open = shore.filter(s => !s).length;

  Hex.tracePath(g, cx, cy, 0.99);
  const deep = 0.55 + open * 0.06;                                      // pools look deeper in the middle
  const grad = g.createRadialGradient(cx, cy, 2, cx, cy, Hex.S * 1.05);
  grad.addColorStop(0, `rgba(18,58,88,${deep + 0.3})`); grad.addColorStop(1, `rgba(56,120,150,${0.82})`);
  g.fillStyle = grad; g.fill();

  g.save();
  Hex.tracePath(g, cx, cy, 0.99); g.clip();
  g.strokeStyle = 'rgba(150,210,235,.22)'; g.lineWidth = 1;            // light rippling across the bottom
  for (let i = 0; i < 3; i++) {
    const y = cy - ry * 0.55 + i * ry * 0.55 + (hash(cell.c, cell.r, 40 + i) - 0.5) * 6;
    g.beginPath();
    for (let x = cx - Hex.S; x <= cx + Hex.S; x += 4) g.lineTo(x, y + Math.sin(x / 7 + cell.c * 2 + i) * 2);
    g.stroke();
  }
  for (let i = 0; i < 6; i++) {
    if (!shore[i]) continue;
    const [a, b] = [v[i], v[(i + 1) % 6]];
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, nx = cx - mx, ny = cy - my;
    const band = g.createLinearGradient(mx, my, mx + nx * 0.35, my + ny * 0.35);   // shallows by the bank
    band.addColorStop(0, 'rgba(120,190,205,.55)'); band.addColorStop(1, 'rgba(120,190,205,0)');
    g.fillStyle = band;
    g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.lineTo(cx, cy); g.closePath(); g.fill();
  }
  g.restore();

  for (let i = 0; i < 6; i++) {
    if (!shore[i]) continue;
    const [a, b] = [v[i], v[(i + 1) % 6]];
    g.strokeStyle = 'rgba(8,20,26,.75)'; g.lineWidth = 2.2;               // the wet bank
    g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke();
    g.strokeStyle = 'rgba(225,245,255,.7)'; g.lineWidth = 1.3;            // a broken line of foam just inside it
    g.setLineDash([5 + hash(cell.c, cell.r, 50 + i) * 6, 3]);
    g.beginPath(); g.moveTo(lerp(a[0], cx, 0.1), lerp(a[1], cy, 0.1)); g.lineTo(lerp(b[0], cx, 0.1), lerp(b[1], cy, 0.1)); g.stroke();
    g.setLineDash([]);
  }
  Hex.tracePath(g, cx, cy); g.strokeStyle = 'rgba(190,230,255,.12)'; g.lineWidth = 1; g.stroke();   // keep the grid readable
}

/** Glints drifting over the water, drawn every frame. */
function drawWaterShimmer(now) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const cell of Hex.all) {
    if (tileAt(cell) !== TILE.WATER) continue;
    const { x: cx, y: cy } = Hex.center(cell);
    for (let i = 0; i < 3; i++) {
      const s = hash(cell.c, cell.r, 60 + i), t = (now / (2600 + s * 1800) + s) % 1;
      const x = cx + (s - 0.5) * Hex.S * 0.9 + Math.sin(t * TAU) * 6, y = cy + (hash(cell.c, cell.r, 63 + i) - 0.5) * Hex.S * Hex.K * 0.9;
      const a = 0.28 * Math.sin(t * Math.PI);
      ctx.strokeStyle = `rgba(200,240,255,${a})`; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(x - 6 - t * 4, y); ctx.quadraticCurveTo(x, y - 2, x + 6 + t * 4, y); ctx.stroke();
    }
  }
  ctx.restore();
}

/* ---- floor decorations: bones and cobwebs along the edges of the board and at the feet of walls ---- */

/** How often bones and webs turn up on each theme's battle floors. */
const FLOOR_DECOR = {
  cellars: { bones: 0.18, web: 0.26 },
  caves:   { bones: 0.3, web: 0.22 },
  crypt:   { bones: 0.4, web: 0.3 },
  flooded: { bones: 0.18, web: 0.1 },
  forge:   { bones: 0.28, web: 0.06 },
};

/** For a floor hex on an edge, the edges of it that face the board's rim, a wall or a pit. */
function edgeSides(cell) {
  const sides = [];
  for (let i = 0; i < 6; i++) {
    const n = Hex.neighbor(cell, EDGE_DIR[i]);
    if (!Hex.inBounds(n) || tileAt(n) === TILE.WALL || tileAt(n) === TILE.PIT) sides.push(i);
  }
  return sides;
}

function drawFloorDecor(g, cell, cx, cy) {
  const sides = edgeSides(cell);
  if (!sides.length) return;
  const rates = FLOOR_DECOR[battle.encounter.theme] || FLOOR_DECOR.cellars;
  const v = Hex.corners(cx, cy);
  g.save();
  Hex.tracePath(g, cx, cy, 0.97); g.clip();
  if (hash(cell.c, cell.r, 70) < rates.web) {                          // a web strung into a corner on the rim side
    const side = sides[Math.floor(hash(cell.c, cell.r, 71) * sides.length)];
    drawCornerWeb(g, v[hash(cell.c, cell.r, 72) < 0.5 ? side : (side + 1) % 6], cx, cy, hash(cell.c, cell.r, 73));
  }
  if (hash(cell.c, cell.r, 74) < rates.bones) {                        // bones lying up against that side
    const side = sides[Math.floor(hash(cell.c, cell.r, 75) * sides.length)], [a, b] = [v[side], v[(side + 1) % 6]];
    const t = 0.3 + hash(cell.c, cell.r, 76) * 0.4;
    const bx = lerp(lerp(a[0], b[0], t), cx, 0.3), by = lerp(lerp(a[1], b[1], t), cy, 0.3);
    drawBonePile(g, bx, by, hash(cell.c, cell.r, 77), battle.encounter.theme === 'forge');
  }
  g.restore();
}

/** A cobweb fanning out from a hex corner toward the middle of the hex. */
function drawCornerWeb(g, corner, cx, cy, s) {
  const [ox, oy] = corner, toward = Math.atan2((cy - oy) / Hex.K, cx - ox), reach = Hex.S * (0.7 + s * 0.3);
  const angles = [-0.75, -0.38, 0, 0.38, 0.75].map(a => toward + a + (s - 0.5) * 0.2);
  const at = (a, r) => [ox + Math.cos(a) * r, oy + Math.sin(a) * r * Hex.K];
  g.strokeStyle = 'rgba(225,225,235,.5)'; g.lineWidth = 0.9;
  for (const a of angles) { g.beginPath(); g.moveTo(ox, oy); g.lineTo(...at(a, reach)); g.stroke(); }
  g.strokeStyle = 'rgba(225,225,235,.38)';
  for (let k = 1; k <= 4; k++) {                                         // sagging threads between the strands
    const r = reach * k / 4.4;
    g.beginPath(); g.moveTo(...at(angles[0], r));
    for (let j = 1; j < angles.length; j++) {
      const mid = at((angles[j - 1] + angles[j]) / 2, r * 0.86);
      g.quadraticCurveTo(...mid, ...at(angles[j], r));
    }
    g.stroke();
  }
  g.fillStyle = 'rgba(200,200,215,.08)';                                 // the dusty haze of an old web
  g.beginPath(); g.moveTo(ox, oy); for (const a of angles) g.lineTo(...at(a, reach * 0.9)); g.closePath(); g.fill();
}

/** One bone: a shaft with knobbed ends. */
function drawBone(g, x, y, angle, len, color) {
  const dx = Math.cos(angle) * len / 2, dy = Math.sin(angle) * len / 2 * Hex.K;
  g.strokeStyle = color; g.lineCap = 'round'; g.lineWidth = 2.6;
  g.beginPath(); g.moveTo(x - dx, y - dy); g.lineTo(x + dx, y + dy); g.stroke();
  g.fillStyle = color;
  for (const k of [-1, 1]) {
    const ex = x + dx * k, ey = y + dy * k, px = -Math.sin(angle) * 1.6, py = Math.cos(angle) * 1.6 * Hex.K;
    g.beginPath(); g.arc(ex + px, ey + py, 1.9, 0, TAU); g.arc(ex - px, ey - py, 1.9, 0, TAU); g.fill();
  }
  g.lineCap = 'butt';
}

/** A few scattered bones, sometimes with a skull; charred in the forge. */
function drawBonePile(g, x, y, s, charred) {
  const bone = charred ? '#7a6c60' : '#d8ceb0', shadow = 'rgba(0,0,0,.35)';
  const count = 2 + Math.floor(s * 2);
  for (let i = 0; i < count; i++) {
    const a = hash(i, Math.floor(s * 1000), 78) * Math.PI, ox = (hash(i, Math.floor(s * 1000), 79) - 0.5) * 16, oy = (hash(i, Math.floor(s * 1000), 80) - 0.5) * 7;
    const len = 9 + hash(i, Math.floor(s * 1000), 81) * 6;
    drawBone(g, x + ox + 1, y + oy + 1.5, a, len, shadow);
    drawBone(g, x + ox, y + oy, a, len, bone);
  }
  if (s > 0.45) {                                                        // a skull
    const sx = x + (s - 0.7) * 14, sy = y - 2;
    g.fillStyle = shadow; g.beginPath(); g.ellipse(sx + 1, sy + 3, 6, 3, 0, 0, TAU); g.fill();
    g.fillStyle = bone; g.beginPath(); g.arc(sx, sy - 1, 5, 0, TAU); g.fill();
    g.fillRect(sx - 3, sy + 1, 6, 3.5);
    g.fillStyle = '#1a1412';
    g.beginPath(); g.arc(sx - 2, sy - 0.5, 1.4, 0, TAU); g.arc(sx + 2, sy - 0.5, 1.4, 0, TAU); g.fill();
    g.fillRect(sx - 0.5, sy + 1.5, 1, 1.5);
  }
}

function drawLavaTile(g, cell, cx, cy) {
  Hex.tracePath(g, cx, cy, 0.92);
  const grad = g.createRadialGradient(cx, cy, 2, cx, cy, Hex.S);
  grad.addColorStop(0, '#ffd35a'); grad.addColorStop(0.45, '#ff7a1a'); grad.addColorStop(1, '#8a1a08');
  g.fillStyle = grad; g.fill();
  g.strokeStyle = 'rgba(40,10,4,.85)'; g.lineWidth = 2;
  for (let i = 0; i < 3; i++) {                                         // floating crust
    const ox = (hash(cell.c, cell.r, 30 + i) - 0.5) * Hex.S * 1.1, oy = (hash(cell.c, cell.r, 33 + i) - 0.5) * Hex.S * Hex.K;
    g.fillStyle = 'rgba(50,20,12,.8)'; g.beginPath(); g.ellipse(cx + ox, cy + oy, 5 + i, 2.5, 0.3, 0, TAU); g.fill();
  }
}

function drawFloorTile(g, cell, cx, cy, underWall) {
  const n = hash(cell.c, cell.r), look = battleLook(), tint = look ? look.floorRgb : battleTheme().floor;
  const base = underWall ? tint.map(v => v * 0.62) : tint.map(v => v + n * 16);
  const v = Hex.corners(cx, cy);

  // Three visible side faces give the tile its thickness.
  const sideShade = [0.62, 0.46, 0.54];
  for (let i = 0; i < 3; i++) {
    g.beginPath();
    g.moveTo(...v[i]); g.lineTo(...v[i + 1]);
    g.lineTo(v[i + 1][0], v[i + 1][1] + BOARD.tileDepth); g.lineTo(v[i][0], v[i][1] + BOARD.tileDepth);
    g.closePath();
    g.fillStyle = shade(base, sideShade[i]); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 1; g.stroke();
  }

  Hex.tracePath(g, cx, cy);
  const grad = g.createLinearGradient(cx, cy - Hex.S * Hex.K, cx, cy + Hex.S * Hex.K);
  if (look) {                                    // the floor's own texture, lit from above, a little different per tile
    g.fillStyle = look.floor; g.fill();
    const lift = (n - 0.5) * 0.16;
    grad.addColorStop(0, `rgba(255,255,255,${0.1 + Math.max(0, lift)})`);
    grad.addColorStop(1, `rgba(0,0,0,${0.12 + Math.max(0, -lift) + (underWall ? 0.4 : 0)})`);
  } else {
    grad.addColorStop(0, shade(base, 1.18)); grad.addColorStop(1, shade(base, 0.9));
  }
  g.fillStyle = grad; g.fill();
  g.strokeStyle = 'rgba(0,0,0,.42)'; g.lineWidth = 1.3; g.stroke();
  if (underWall) return;

  g.strokeStyle = 'rgba(255,255,255,.1)'; g.lineWidth = 1.4;           // top-edge highlight
  g.beginPath(); g.moveTo(...v[2]); g.lineTo(...v[3]); g.lineTo(...v[4]); g.lineTo(...v[5]); g.stroke();

  if (hash(cell.c, cell.r, 1) > (look ? 0.88 : 0.7)) {                  // crack (textured floors have their own wear)
    g.strokeStyle = 'rgba(0,0,0,.32)'; g.lineWidth = 1; g.beginPath();
    let px = cx + (hash(cell.c, cell.r, 2) - 0.5) * Hex.S, py = cy + (hash(cell.c, cell.r, 3) - 0.5) * Hex.S * Hex.K;
    g.moveTo(px, py);
    for (let i = 0; i < 4; i++) {
      px += (hash(cell.c, cell.r, 4 + i) - 0.5) * 16;
      py += (hash(cell.c, cell.r, 9 + i) - 0.4) * 8;
      g.lineTo(px, py);
    }
    g.stroke();
  }
  if (hash(cell.c, cell.r, 3) > 0.86 && (!look || look.moss)) {         // moss (not on marble, tile or metal)
    const size = 8 + hash(cell.c, cell.r, 7) * 8;
    g.fillStyle = 'rgba(70,115,60,.24)'; g.beginPath();
    g.ellipse(cx + (hash(cell.c, cell.r, 5) - 0.5) * Hex.S, cy + (hash(cell.c, cell.r, 6) - 0.5) * Hex.S * Hex.K, size, size * Hex.K, 0, 0, TAU);
    g.fill();
  }
}

function drawWall(cell, now) {
  const { x: cx, y: cy } = Hex.center(cell);
  const decor = battleDecor(cell);
  const height = decor ? DECOR_WALL_HEIGHT : 20 + hash(cell.c, cell.r, 8) * 10;
  const v = Hex.corners(cx, cy);
  const look = battleLook(), faceShade = [0.97, decor ? 0.82 : 0.68, 0.84];
  const faceColors = faceShade.map(k => shade(battleTheme().wall, k));

  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(...v[i]); ctx.lineTo(...v[i + 1]);
    ctx.lineTo(v[i + 1][0], v[i + 1][1] - height); ctx.lineTo(v[i][0], v[i][1] - height);
    ctx.closePath();
    const art = decor && i === 1 && battleDecorArt(look, decor, decorFrame(decor, now));
    if (art) {                                                            // the front face, with its decoration
      const left = v[2][0], top = v[2][1] - height, w = v[1][0] - v[2][0];
      ctx.drawImage(art.face, ...DECOR_CROP, left, top, w, height);
      ctx.fillStyle = `rgba(0,0,0,${1 - faceShade[i]})`; ctx.fill();
      if (art.shine) ctx.drawImage(art.shine, ...DECOR_CROP, left, top, w, height);      // flames and runes shine through the shade
    } else if (look) {                                                    // the floor's wall texture, shaded per face
      ctx.fillStyle = look.wall; ctx.fill();
      ctx.fillStyle = `rgba(0,0,0,${1 - faceShade[i]})`; ctx.fill();
    } else { ctx.fillStyle = faceColors[i]; ctx.fill(); }
    ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = 1.2; ctx.stroke();
    if (look) continue;
    ctx.beginPath();                                                      // mortar line
    ctx.moveTo(v[i][0], v[i][1] - height / 2); ctx.lineTo(v[i + 1][0], v[i + 1][1] - height / 2);
    ctx.strokeStyle = 'rgba(0,0,0,.3)'; ctx.stroke();
  }

  Hex.tracePath(ctx, cx, cy, 1, -height);
  const grad = ctx.createLinearGradient(cx, cy - height - Hex.S * Hex.K, cx, cy - height + Hex.S * Hex.K);
  if (look) {                                                             // a capstone of the same stone, lit from above
    ctx.fillStyle = look.wallTop; ctx.fill();
    grad.addColorStop(0, 'rgba(255,255,255,.22)'); grad.addColorStop(1, 'rgba(0,0,0,.12)');
  } else {
    const [topLight, topDark] = battleTheme().wallTop;
    grad.addColorStop(0, topLight); grad.addColorStop(1, topDark);
  }
  ctx.fillStyle = grad; ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.lineWidth = 1.3; ctx.stroke();

  const top = Hex.corners(cx, cy, 1, -height);
  ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(...top[2]); ctx.lineTo(...top[3]); ctx.lineTo(...top[4]); ctx.lineTo(...top[5]); ctx.stroke();
}

function drawFire(fire, now) {
  const { x: cx, y: cy } = Hex.center(fire);
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, Hex.S * 0.95);
  glow.addColorStop(0, 'rgba(255,150,40,.4)'); glow.addColorStop(1, 'rgba(255,80,20,0)');
  ctx.fillStyle = glow; Hex.tracePath(ctx, cx, cy, 1.25); ctx.fill();

  for (let i = 0; i < 5; i++) {
    const s = hash(fire.c, fire.r, i), phase = now / (160 + s * 90) + s * 9;
    const h = Hex.S * (0.45 + 0.35 * Math.abs(Math.sin(phase)));
    const bx = cx + (s - 0.5) * Hex.S * 0.9, by = cy + Hex.S * Hex.K * (s - 0.5) * 0.8 + 4;
    ctx.fillStyle = i % 2 ? '#ffcf5a' : '#ff7a2a';
    ctx.beginPath(); ctx.moveTo(bx - 6, by);
    ctx.quadraticCurveTo(bx + Math.sin(phase * 1.3) * 5, by - h * 0.6, bx, by - h);
    ctx.quadraticCurveTo(bx + Math.sin(phase) * 4, by - h * 0.4, bx + 6, by);
    ctx.fill();
  }
  if (fire.roundsLeft === 1) { Hex.tracePath(ctx, cx, cy); ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fill(); }   // dying down
}

function drawTrap(trap) {
  const { x: cx, y: cy } = Hex.center(trap);
  Hex.tracePath(ctx, cx, cy, 0.55);
  ctx.fillStyle = '#3a3a46'; ctx.fill();
  ctx.strokeStyle = '#8c8c9c'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = '#d6d9e4';
  for (let i = -1; i <= 1; i++) {
    const x = cx + i * 9, y = cy + (i === 0 ? 3 : -1);
    ctx.beginPath(); ctx.moveTo(x - 3.5, y + 3); ctx.lineTo(x, y - 8); ctx.lineTo(x + 3.5, y + 3); ctx.fill();
  }
}

const FIGURE_SCALE = 1.15;   // overall size of characters on the board
const figureSize = unit => FIGURE_SCALE * (unit.def.size || 1) * unit.scale;

function drawUnit(unit, now) {
  const foot = footOf(unit);
  const size = figureSize(unit);
  const look = LOOKS[unit.type];
  const lift = unit.hop * Hex.S * 0.55;
  const isActive = battle.active === unit && !battle.outcome;

  ctx.save();
  ctx.globalAlpha = Math.max(0, unit.alpha);
  ctx.fillStyle = 'rgba(0,0,0,.45)';                                  // shadow
  ctx.beginPath(); ctx.ellipse(foot.x, foot.y + 1, 12 * size, 4.5 * size, 0, 0, TAU); ctx.fill();

  if (isActive) {                                                     // selection ring
    const pulse = 0.6 + 0.4 * Math.sin(now / 180);
    ctx.strokeStyle = unit.team === 'hero' ? `rgba(255,235,140,${pulse})` : `rgba(255,110,110,${pulse})`;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(foot.x, foot.y + 1, Hex.S * 0.78, Hex.S * 0.78 * Hex.K, 0, 0, TAU); ctx.stroke();
  }

  if (unit.rootedTurns > 0 || (unit.stuck && battle.active === unit)) {           // Entangle roots
    ctx.strokeStyle = '#4a8a2a'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const a = i * 1.26, x0 = foot.x + Math.cos(a) * 11 * size;
      ctx.beginPath(); ctx.moveTo(x0, foot.y + 2); ctx.quadraticCurveTo(x0 + 6, foot.y - 10 * size, foot.x + Math.cos(a + 1) * 5, foot.y - 18 * size); ctx.stroke();
    }
  }

  ctx.translate(foot.x, foot.y - lift);
  ctx.scale(size * unit.facing, size);
  drawFigure(ctx, look, {
    walk: unit.walking ? Math.sin(now / 45) * 3.5 : 0,
    breathe: Math.sin(now / 320 + unit.id * 1.7) * 0.7,
    swing: unit.swing,
  });
  ctx.restore();

  if (unit.flash > 0) {                                               // hit flash
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.max(0, unit.alpha) * unit.flash * 0.7;
    const cy = foot.y - lift - 22 * size;
    const glow = ctx.createRadialGradient(foot.x, cy, 2, foot.x, cy, 26 * size);
    glow.addColorStop(0, 'rgba(255,255,255,.9)'); glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow; ctx.fillRect(foot.x - 30 * size, cy - 30 * size, 60 * size, 60 * size);
    ctx.restore();
  }

  if (unit.dead || unit.alpha <= 0.5) return;

  // Health bar above the head, plus a gold dot when a hero's skill is ready.
  const barW = unit.def.large ? 64 : 40, barX = foot.x - barW / 2;
  const barY = foot.y - lift + look.top * size - 9;
  const frac = unit.hp / unit.maxHp;
  ctx.fillStyle = 'rgba(0,0,0,.7)'; ctx.fillRect(barX - 1, barY - 1, barW + 2, 7);
  ctx.fillStyle = unit.team === 'hero'
    ? COLOR.heroHp[frac > 0.5 ? 0 : frac > 0.25 ? 1 : 2]
    : COLOR.enemyHp;
  ctx.fillRect(barX, barY, barW * frac, 5);
  if (unit.team === 'hero' && unit.cooldown === 0) {
    ctx.fillStyle = '#ffd35a'; ctx.beginPath(); ctx.arc(barX + barW + 7, barY + 2.5, 2.6, 0, TAU); ctx.fill();
  }
  if (unit.poison) {                                                  // poison drop
    ctx.fillStyle = '#9aff5a';
    ctx.beginPath(); ctx.moveTo(barX - 8, barY - 4); ctx.quadraticCurveTo(barX - 3, barY + 2, barX - 8, barY + 6); ctx.quadraticCurveTo(barX - 13, barY + 2, barX - 8, barY - 4); ctx.fill();
  }
  drawStatusMarks(unit, foot, barX, barY, size, now);

  if (isActive && unit.team === 'hero') {                            // bouncing marker
    const y = barY - 16 + Math.sin(now / 200) * 3;
    ctx.fillStyle = COLOR.gold;
    ctx.beginPath(); ctx.moveTo(foot.x - 6, y); ctx.lineTo(foot.x + 6, y); ctx.lineTo(foot.x, y + 9); ctx.fill();
  }
}

/** Which statuses a unit shows right now (the active unit keeps showing what it started its turn with). */
function shownStatuses(unit) {
  return Object.keys(STATUS).filter(id => hasStatus(unit, id)
    || (battle.active === unit && ((id === 'slow' && unit.slowNow) || (id === 'weak' && unit.weakNow))));
}

const STATUS_GLYPH = { stun: '★', slow: '»', weak: '▼', ward: '◆', regen: '+' };

/** Little badges in a row above the health bar, stars round a stunned head, and a bubble round a warded body. */
function drawStatusMarks(unit, foot, barX, barY, size, now) {
  const shown = shownStatuses(unit);
  if (!shown.length) return;
  if (shown.includes('ward')) {
    const pulse = 0.55 + 0.2 * Math.sin(now / 260 + unit.id);
    const cy = foot.y - 22 * size, rx = 20 * size, ry = 30 * size;
    ctx.save();
    const glow = ctx.createRadialGradient(foot.x, cy, rx * 0.3, foot.x, cy, ry);
    glow.addColorStop(0, 'rgba(138,216,255,0)'); glow.addColorStop(1, `rgba(138,216,255,${0.22 * pulse})`);
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.ellipse(foot.x, cy, rx, ry, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = `rgba(160,225,255,${pulse})`; ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }
  if (shown.includes('stun')) {
    for (let i = 0; i < 3; i++) {
      const a = now / 320 + i * TAU / 3, x = foot.x + Math.cos(a) * 12 * size, y = barY + 1 + Math.sin(a) * 3.5;
      ctx.fillStyle = Math.sin(a) > 0 ? '#ffe05a' : 'rgba(255,224,90,.55)';
      ctx.beginPath();
      for (let k = 0; k < 10; k++) { const r = k % 2 ? 1.6 : 4, t = k * Math.PI / 5 - Math.PI / 2; ctx.lineTo(x + Math.cos(t) * r, y + Math.sin(t) * r); }
      ctx.fill();
    }
  }
  const r = 5.5, gap = 13, y = barY - 9, x0 = barX + 5;
  ctx.font = font(9, 900); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  shown.forEach((id, i) => {
    const x = x0 + i * gap;
    ctx.fillStyle = 'rgba(0,0,0,.75)'; ctx.beginPath(); ctx.arc(x, y, r + 1.2, 0, TAU); ctx.fill();
    ctx.fillStyle = STATUS[id].color; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.fillStyle = '#1a1420'; ctx.fillText(STATUS_GLYPH[id], x, y + 0.5);
  });
  ctx.textBaseline = 'alphabetic';
}

function fillHex(cell, color, scale = 0.93) {
  const { x, y } = Hex.center(cell);
  Hex.tracePath(ctx, x, y, scale); ctx.fillStyle = color; ctx.fill();
}

function strokeHex(cell, color, width = 2, scale = 0.9, dash = null) {
  const { x, y } = Hex.center(cell);
  Hex.tracePath(ctx, x, y, scale);
  ctx.strokeStyle = color; ctx.lineWidth = width;
  if (dash) ctx.setLineDash(dash);
  ctx.stroke(); ctx.setLineDash([]);
}

function drawHighlights(now) {
  const pulse = 0.5 + 0.5 * Math.sin(now / 220);
  const { targets, range, reach } = battle.highlights;
  const hover = battle.hover, unit = battle.active;
  const hoverIsTarget = hover && targets.has(Hex.key(hover));

  if (battle.command === 'move' && reach) {
    for (const k of targets) {
      const cell = Hex.fromKey(k);
      fillHex(cell, `rgba(80,160,255,${0.24 + 0.1 * pulse})`);
      strokeHex(cell, 'rgba(130,195,255,.7)', 1.5);
    }
    if (hoverIsTarget) {                                              // dashed path preview
      ctx.strokeStyle = '#bfe0ff'; ctx.lineWidth = 3; ctx.setLineDash([6, 5]);
      ctx.beginPath();
      const start = Hex.center(unit); ctx.moveTo(start.x, start.y);
      for (const cell of pathTo(reach, hover)) { const p = Hex.center(cell); ctx.lineTo(p.x, p.y); }
      ctx.stroke(); ctx.setLineDash([]);
    }
  }

  if (battle.command === 'item') {
    for (const k of targets) {
      const cell = Hex.fromKey(k);
      fillHex(cell, `rgba(90,230,130,${0.22 + 0.12 * pulse})`);
      strokeHex(cell, '#7dff9a', 2);
    }
  }

  if (battle.command === 'attack' || battle.command === 'skill' || battle.command === 'talent') {
    const isSkill = battle.command !== 'attack';
    for (const k of range) fillHex(Hex.fromKey(k), 'rgba(255,90,70,.11)');
    for (const k of targets) {
      const cell = Hex.fromKey(k);
      fillHex(cell, isSkill ? `rgba(255,170,60,${0.25 + 0.12 * pulse})` : `rgba(255,80,70,${0.27 + 0.14 * pulse})`);
      strokeHex(cell, isSkill ? '#ffb347' : '#ff6a5a', 2);
    }
    if (isSkill && hoverIsTarget) {                                   // area preview; warns about friendly fire
      for (const cell of abilityFor(unit, battle.command).area(unit, hover)) {
        fillHex(cell, 'rgba(255,120,30,.42)', 1);
        const occupant = unitAt(cell);
        if (occupant && occupant.team === 'hero') strokeHex(cell, '#ff3030', 3, 0.85);
      }
    }
  }

  if (battle.slamWarning) {
    for (const cell of battle.slamWarning) {
      fillHex(cell, `rgba(255,60,40,${0.26 + 0.2 * pulse})`, 1);
      strokeHex(cell, 'rgba(255,130,90,.85)', 2, 0.88, [6, 4]);
    }
  }

  if (hover) strokeHex(hover, 'rgba(255,255,255,.5)', 1.8, 0.97);
}

function drawBoard(now) {
  const v = BOARD.view;
  ctx.save();
  if (Fx.shake) ctx.translate(rand(-1, 1) * Fx.shake, rand(-1, 1) * Fx.shake);
  ctx.beginPath(); ctx.rect(v.x, v.y, v.w, v.h); ctx.clip();

  if (!battle.terrainCache) battle.terrainCache = buildTerrainCache();
  ctx.drawImage(battle.terrainCache, 0, 0, CONFIG.width, CONFIG.height);
  drawWaterShimmer(now);
  drawDecorLight(now);

  battle.fires.forEach(f => drawFire(f, now));
  battle.traps.forEach(drawTrap);
  drawHighlights(now);

  // Walls and units are drawn back to front so nearer things overlap farther ones.
  const drawables = [];
  for (const cell of Hex.all) {
    if (tileAt(cell) === TILE.WALL) drawables.push({ depth: Hex.center(cell).y, draw: () => drawWall(cell, now) });
  }
  for (const unit of battle.units) {
    if (!unit.dead) drawables.push({ depth: unit.y + 0.01, draw: () => drawUnit(unit, now) });
  }
  drawables.sort((a, b) => a.depth - b.depth).forEach(d => d.draw());

  Fx.drawEffects(ctx, now);
  Fx.drawParticles(ctx);
  if (battle.fires.length && Math.random() < 0.4) {                 // embers
    const pos = Hex.center(pick(battle.fires));
    Fx.particles.push({ x: pos.x + rand(-18, 18), y: pos.y + 4, vx: rand(-8, 8), vy: rand(-60, -30), life: 0.8, maxLife: 0.8, color: '#ffb347', size: 2.2, gravity: 0 });
  }

  const vignette = ctx.createRadialGradient(352, 340, 120, 352, 340, 400);
  vignette.addColorStop(0, 'rgba(0,0,0,0)'); vignette.addColorStop(1, 'rgba(4,2,10,.6)');
  ctx.fillStyle = vignette; ctx.fillRect(v.x, v.y, v.w, v.h);

  Fx.drawFloaters(ctx);
  ctx.restore();

  ctx.strokeStyle = COLOR.border; ctx.lineWidth = 2; ctx.strokeRect(v.x + 1, v.y, v.w - 1, v.h);
}
