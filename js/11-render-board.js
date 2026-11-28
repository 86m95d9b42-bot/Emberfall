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
      g.globalAlpha *= 0.8;
      const sway = Math.sin(pose.breathe * 2) * 1.5;
      const grad = g.createLinearGradient(0, -48, 0, -2);
      grad.addColorStop(0, '#f0f8ff'); grad.addColorStop(1, 'rgba(168,200,232,0.15)');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(1, -36, 10, Math.PI, 0);
      g.lineTo(11, -22);
      g.quadraticCurveTo(9 + sway, -10, 5, -4); g.quadraticCurveTo(2, -10, -1, -3);
      g.quadraticCurveTo(-4, -10, -7 + sway, -5); g.quadraticCurveTo(-10, -14, -9, -24);
      g.closePath(); g.fill();
      limb(g, 8, -24, 15 + sway, -20, 3, 'rgba(230,240,255,.8)');
      g.fillStyle = '#1a2a3a';
      g.beginPath(); g.ellipse(3, -37, 1.8, 2.6, 0, 0, TAU); g.fill();
      g.beginPath(); g.ellipse(7, -37, 1.8, 2.6, 0, 0, TAU); g.fill();
      g.beginPath(); g.ellipse(5, -31, 1.6, 2.2, 0, 0, TAU); g.fill();
      g.restore();
    },
  },

  bloat: {
    top: -42,
    custom(g, pose) {
      const r = 15 + pose.breathe * 0.8;
      for (const s of [-1, 1]) limb(g, s * 6, -8, s * 7 + pose.walk * s * 0.4, -1, 5, '#5a6a2a');
      g.fillStyle = '#8aa84a'; g.beginPath(); g.arc(0, -21, r, 0, TAU); g.fill();
      g.strokeStyle = OUTLINE; g.lineWidth = 1.4; g.stroke();
      g.fillStyle = '#a8c86a'; g.beginPath(); g.ellipse(2, -16, r * 0.6, r * 0.45, 0, 0, TAU); g.fill();
      for (const [x, y, s] of [[-8, -28, 2.6], [6, -31, 2], [-4, -12, 1.8], [10, -18, 2.2]]) { ball(g, x, y, s, '#d8f05a'); ball(g, x - s * 0.3, y - s * 0.3, s * 0.4, '#fff'); }
      ball(g, 5, -27, 1.6, '#3a1a1a'); ball(g, 10, -26, 1.4, '#3a1a1a');
      g.strokeStyle = '#3a1a1a'; g.lineWidth = 1.4; g.beginPath(); g.arc(8, -21, 3, 0.2, Math.PI - 0.2); g.stroke();
      limb(g, 12, -16, 17, -11, 3, '#7a983a');
    },
  },

  spider: { top: -34, custom: (g, pose) => drawSpider(g, pose, '#8a4aa8', '#9a5ab8', false) },

  rat: {
    top: -26,
    custom(g, pose) {
      g.strokeStyle = '#c8a08a'; g.lineWidth = 1.6; g.lineCap = 'round';           // tail
      g.beginPath(); g.moveTo(-11, -7); g.quadraticCurveTo(-20, -6 + pose.walk, -22, -14); g.stroke();
      for (const x of [-6, 5]) limb(g, x, -6, x + pose.walk * 0.4, -1, 2.6, '#5a4a3e');
      g.fillStyle = '#7a6a5a'; g.beginPath(); g.ellipse(-1, -11, 12, 7 + pose.breathe * 0.3, 0, 0, TAU); g.fill();
      g.strokeStyle = OUTLINE; g.lineWidth = 1.1; g.stroke();
      polygon(g, [[8, -15], [18, -10], [8, -6]], '#7a6a5a', OUTLINE);               // snout
      ball(g, 18, -10, 1.4, '#e89a9a');
      ball(g, 6, -17, 3.2, '#9a8a7a'); ball(g, 6, -17, 1.6, '#e8a8a8');             // ear
      ball(g, 11, -12.5, 1.3, '#ff3a3a');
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
      for (const s of [-1, 1]) limb(g, s * 5, -10, s * 7 + pose.walk * s * 0.4, -1, 4.5, '#3a6a5a');
      g.fillStyle = '#4a8a7a'; g.beginPath(); g.ellipse(0, -20, 11, 13, 0.1, 0, TAU); g.fill();
      g.strokeStyle = OUTLINE; g.lineWidth = 1.2; g.stroke();
      g.fillStyle = '#7ab8a0'; g.beginPath(); g.ellipse(2, -15, 6, 7, 0, 0, TAU); g.fill();                                // pale belly
      for (let i = 0; i < 4; i++) polygon(g, [[-9 + i * 3, -31 + i * 1.5], [-6 + i * 3, -38 + i * 1.5 + sway], [-4 + i * 3, -30 + i * 1.5]], '#2a5a4a', OUTLINE);   // fin
      ball(g, 6, -26, 2, '#e8ff8a'); ball(g, 6.5, -26, 0.9, '#1a1a1a');
      g.strokeStyle = '#1a3a30'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(3, -21); g.quadraticCurveTo(7, -19, 10, -22); g.stroke();
      limb(g, 9, -18, 15, -12 + sway, 3.2, '#3a7a6a');                                                                     // grasping arm
      for (const d of [-2, 0, 2]) limb(g, 15, -12 + sway, 17, -10 + d + sway, 1, '#2a5a4a');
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

/** Spiders: eight legs, a bulbous abdomen and red eyes; the queen wears a crown. */
function drawSpider(g, pose, abdomenColor, headColor, queen) {
  g.save(); g.scale(1.35, 1.35);
  g.strokeStyle = '#6a4a78'; g.lineWidth = queen ? 2.6 : 2.2; g.lineCap = 'round'; g.lineJoin = 'round';
  for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
    const lift = (i % 2 ? pose.walk : -pose.walk) * 0.5;
    g.beginPath(); g.moveTo(side * 2 + 2, -10); g.lineTo(side * (9 + i * 1.6) + 2, -17 + i * 2.6 + lift); g.lineTo(side * (12 + i * 2.2) + 2, 0); g.stroke();
  }
  g.fillStyle = abdomenColor; g.beginPath(); g.ellipse(-6, -13, 9.5, 7.5, -0.2, 0, TAU); g.fill();
  g.strokeStyle = OUTLINE; g.lineWidth = 1.2; g.stroke();
  polygon(g, [[-8, -17], [-4, -17], [-6, -13], [-4, -9], [-8, -9], [-6, -13]], queen ? '#ffd35a' : '#c03a3a');
  g.fillStyle = headColor; g.beginPath(); g.ellipse(5, -11, 5.6, 4.6, 0, 0, TAU); g.fill(); g.stroke();
  for (const [x, y] of [[7, -13], [9, -11.5], [6.5, -10.5]]) ball(g, x, y, 1, '#ff3a3a');
  limb(g, 9, -8, 10, -5, 1.4, '#e8e4d0');
  if (queen) for (const x of [1, 4, 7]) polygon(g, [[x - 1.5, -15], [x + 1.5, -15], [x, -20]], '#e0b33c');
  g.restore();
}

/** pose: { walk: leg swing in px, breathe: px, swing: 0..1 attack arm swing } */
function drawFigure(g, look, pose = { walk: 0, breathe: 0, swing: 0 }) {
  if (look.custom) { look.custom(g, pose); return; }
  const build = look.build || 1;
  const shoulderX = 7 * build;
  const limbW = look.limbWidth || 4.5;

  look.back?.(g);

  // Legs (far leg darker), or feet peeking out under a robe.
  for (const side of [-1, 1]) {
    const x = side * 3.4 * build + (look.robe ? 0 : pose.walk * side);
    const far = side < 0;
    if (look.robe) { ball(g, x + 1.5, -1.2, 2.6, far ? '#2a1a10' : '#3a2416'); continue; }
    limb(g, x, -14, x + pose.walk * side * 0.4, -3, (limbW + 0.5) * build, far ? shadeHex(look.legs, 0.72) : look.legs);
    if (look.boots) {
      roundRectPath(g, x - 3 * build, -4.6, 7 * build, 4.6, 1.8);
      g.fillStyle = far ? shadeHex(look.boots, 0.72) : look.boots; g.fill();
    } else {
      ball(g, x + 1.2, -1.6, 2.4 * build, far ? shadeHex(look.skin, 0.75) : look.skin);
    }
  }

  g.save();
  g.translate(0, pose.breathe);

  // Far arm.
  const farHand = [-shoulderX - 1, FIGURE.shoulderY + FIGURE.handDrop];
  limb(g, -shoulderX, FIGURE.shoulderY, ...farHand, limbW * build, shadeHex(look.sleeve, 0.72));
  ball(g, ...farHand, 2.3 * build, shadeHex(look.skin, 0.8));
  if (look.offhand) { g.save(); g.translate(...farHand); look.offhand(g); g.restore(); }

  // Body.
  if (look.robe) {
    polygon(g, [[-shoulderX, -29], [shoulderX, -29], [10, -2], [-10, -2]], look.tunic, OUTLINE, 1.2);
  } else if (look.tunic) {
    roundRectPath(g, -shoulderX, -29.5, shoulderX * 2, 17, 4.5);
    g.fillStyle = look.tunic; g.fill(); g.strokeStyle = OUTLINE; g.lineWidth = 1.2; g.stroke();
  }
  look.torso?.(g);

  // Head.
  limb(g, 0.5, -31, 0.5, -28, 4, shadeHex(look.skin, 0.85));
  ball(g, FIGURE.headX, FIGURE.headY, FIGURE.headR, look.skin);
  g.strokeStyle = OUTLINE; g.lineWidth = 1.2; g.stroke();
  g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.ellipse(-1.5, -40.5, 3.6, 2.2, -0.5, 0, TAU); g.fill();
  if (look.face) look.face(g);
  else {
    const size = look.eyeSize || 1.15, color = look.eyes || '#20140c';
    ball(g, 3.2, -37.5, size, color); ball(g, 6.6, -37.5, size, color);
  }
  look.hat?.(g);
  look.front?.(g);

  // Near arm with weapon; it swings forward while attacking.
  g.save();
  g.translate(shoulderX, FIGURE.shoulderY);
  g.rotate(-pose.swing * 1.1);
  limb(g, 0, 0, 1, FIGURE.handDrop, limbW * build, look.sleeve);
  g.translate(1, FIGURE.handDrop);
  look.weapon?.(g);
  ball(g, 0, 0, 2.3 * build, look.skin);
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

function drawWaterTile(g, cell, cx, cy) {
  Hex.tracePath(g, cx, cy, 0.9);
  const grad = g.createLinearGradient(cx, cy - Hex.S * Hex.K, cx, cy + Hex.S * Hex.K);
  grad.addColorStop(0, 'rgba(90,160,210,.75)'); grad.addColorStop(1, 'rgba(40,90,140,.75)');
  g.fillStyle = grad; g.fill();
  g.strokeStyle = 'rgba(200,235,255,.45)'; g.lineWidth = 1.2;
  for (let i = 0; i < 2; i++) {
    const ox = (hash(cell.c, cell.r, 20 + i) - 0.5) * Hex.S, oy = (hash(cell.c, cell.r, 22 + i) - 0.5) * Hex.S * Hex.K * 0.8;
    g.beginPath(); g.ellipse(cx + ox, cy + oy, 7, 2.5, 0, 0, TAU); g.stroke();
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
  const n = hash(cell.c, cell.r), tint = battleTheme().floor;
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
  grad.addColorStop(0, shade(base, 1.18)); grad.addColorStop(1, shade(base, 0.9));
  g.fillStyle = grad; g.fill();
  g.strokeStyle = 'rgba(0,0,0,.42)'; g.lineWidth = 1.3; g.stroke();
  if (underWall) return;

  g.strokeStyle = 'rgba(255,255,255,.1)'; g.lineWidth = 1.4;           // top-edge highlight
  g.beginPath(); g.moveTo(...v[2]); g.lineTo(...v[3]); g.lineTo(...v[4]); g.lineTo(...v[5]); g.stroke();

  if (hash(cell.c, cell.r, 1) > 0.7) {                                  // crack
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
  if (hash(cell.c, cell.r, 3) > 0.86) {                                 // moss
    const size = 8 + hash(cell.c, cell.r, 7) * 8;
    g.fillStyle = 'rgba(70,115,60,.24)'; g.beginPath();
    g.ellipse(cx + (hash(cell.c, cell.r, 5) - 0.5) * Hex.S, cy + (hash(cell.c, cell.r, 6) - 0.5) * Hex.S * Hex.K, size, size * Hex.K, 0, 0, TAU);
    g.fill();
  }
}

function drawWall(cell) {
  const { x: cx, y: cy } = Hex.center(cell);
  const height = 20 + hash(cell.c, cell.r, 8) * 10;
  const v = Hex.corners(cx, cy);
  const wallBase = battleTheme().wall;
  const faceColors = [0.97, 0.68, 0.84].map(k => shade(wallBase, k));

  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(...v[i]); ctx.lineTo(...v[i + 1]);
    ctx.lineTo(v[i + 1][0], v[i + 1][1] - height); ctx.lineTo(v[i][0], v[i][1] - height);
    ctx.closePath();
    ctx.fillStyle = faceColors[i]; ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.beginPath();                                                      // mortar line
    ctx.moveTo(v[i][0], v[i][1] - height / 2); ctx.lineTo(v[i + 1][0], v[i + 1][1] - height / 2);
    ctx.strokeStyle = 'rgba(0,0,0,.3)'; ctx.stroke();
  }

  Hex.tracePath(ctx, cx, cy, 1, -height);
  const grad = ctx.createLinearGradient(cx, cy - height - Hex.S * Hex.K, cx, cy - height + Hex.S * Hex.K);
  const [topLight, topDark] = battleTheme().wallTop;
  grad.addColorStop(0, topLight); grad.addColorStop(1, topDark);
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

  if (isActive && unit.team === 'hero') {                            // bouncing marker
    const y = barY - 16 + Math.sin(now / 200) * 3;
    ctx.fillStyle = COLOR.gold;
    ctx.beginPath(); ctx.moveTo(foot.x - 6, y); ctx.lineTo(foot.x + 6, y); ctx.lineTo(foot.x, y + 9); ctx.fill();
  }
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

  battle.fires.forEach(f => drawFire(f, now));
  battle.traps.forEach(drawTrap);
  drawHighlights(now);

  // Walls and units are drawn back to front so nearer things overlap farther ones.
  const drawables = [];
  for (const cell of Hex.all) {
    if (tileAt(cell) === TILE.WALL) drawables.push({ depth: Hex.center(cell).y, draw: () => drawWall(cell) });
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
