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

/** A cape hanging from the far shoulder, its hem swaying (and streaming back while walking). */
function drawCape(g, pose, color, reach, trim = null) {
  const sway = clothSway(pose, 1.4, 1.6);
  const hem = [reach + sway, -5 + sway * 0.3], mid = [-4 + sway * 0.6, -3];
  g.beginPath(); g.moveTo(-6, -28); g.lineTo(-1, -28);
  g.quadraticCurveTo(-2, -15, mid[0], mid[1]);
  g.quadraticCurveTo((mid[0] + hem[0]) / 2, mid[1] + 1.5, hem[0], hem[1]);
  g.quadraticCurveTo(reach * 0.6, -16, -6, -28); g.closePath();
  const grad = g.createLinearGradient(-6, -28, reach, -4);
  grad.addColorStop(0, lightHex(color, 0.12)); grad.addColorStop(1, shadeHex(color, 0.65));
  g.fillStyle = grad; g.fill(); g.strokeStyle = OUTLINE; g.lineWidth = 1; g.stroke();
  g.strokeStyle = shadeHex(color, 0.55); g.lineWidth = 0.8;                      // folds
  g.beginPath(); g.moveTo(-4, -25); g.quadraticCurveTo(-6 + sway * 0.3, -15, -7 + sway * 0.7, -5); g.stroke();
  if (trim) { g.strokeStyle = trim; g.lineWidth = 1.1; g.beginPath(); g.moveTo(mid[0], mid[1]); g.quadraticCurveTo((mid[0] + hem[0]) / 2, mid[1] + 1.5, hem[0], hem[1]); g.stroke(); }
}

/** A quiver slung on the back, its arrows' fletching stirring. */
function drawQuiver(g, pose, color, fletch) {
  g.save(); g.translate(-8, -30); g.rotate(-0.35);
  roundRectPath(g, -2.8, 0, 5.6, 14, 1.4); g.fillStyle = color; g.fill(); g.strokeStyle = OUTLINE; g.lineWidth = 0.8; g.stroke();
  g.fillStyle = shadeHex(color, 0.6); g.fillRect(-2.8, 2, 5.6, 1.2); g.fillRect(-2.8, 11, 5.6, 1.2);
  const stir = clothSway(pose, 2.3, 0.5);
  fletch.forEach((c, i) => {
    const x = (i - (fletch.length - 1) / 2) * 1.7;
    limb(g, x, 0, x, -2.5, 0.6, '#8a6a4a');
    polygon(g, [[x - 0.9, -1.5], [x + 0.9, -1.5], [x + stir * (i + 1) * 0.4, -5]], c);
  });
  g.restore();
}

/** A little four-pointed star. */
function drawStar(g, x, y, r, color) {
  polygon(g, [[x, y - r], [x + r * 0.3, y - r * 0.3], [x + r, y], [x + r * 0.3, y + r * 0.3], [x, y + r], [x - r * 0.3, y + r * 0.3], [x - r, y], [x - r * 0.3, y - r * 0.3]], color);
}

/** A music note. */
function drawNote(g, x, y, color) {
  g.fillStyle = color; g.beginPath(); g.ellipse(x, y, 1.6, 1.15, -0.4, 0, TAU); g.fill();
  limb(g, x + 1.4, y - 0.3, x + 1.4, y - 6, 0.7, color);
  limb(g, x + 1.4, y - 6, x + 3.4, y - 4.6, 0.9, color);
}

/** A bow held at its grip (0, 0). While shooting, pose.draw (0..1) pulls the string back with an arrow nocked. */
function drawBow(g, wood, pose = null) {
  const pull = pose && pose.action === 'shoot' ? BOW_PULL * easeInOut(pose.draw || 0) : 0;
  const bend = 1.15 + pull * 0.012;                                                // the limbs flex as it draws
  g.strokeStyle = wood; g.lineWidth = 2.4; g.lineCap = 'round';
  g.beginPath(); g.arc(-10, 0, 10, -bend, bend); g.stroke();
  const top = [-10 + Math.cos(-bend) * 10, Math.sin(-bend) * 10];
  const bottom = [-10 + Math.cos(bend) * 10, Math.sin(bend) * 10];
  if (!pull) { limb(g, ...top, ...bottom, '#eee', 0.8); return; }
  const nock = [top[0] - pull, 0];
  limb(g, ...top, ...nock, '#eee', 0.8); limb(g, ...nock, ...bottom, '#eee', 0.8);
  limb(g, nock[0], 0, 3.5, 0, 1, '#8a6a4a');                                       // the arrow
  polygon(g, [[3, -1.4], [6, 0], [3, 1.4]], '#cfd6db', OUTLINE, 0.4);
  polygon(g, [[nock[0], 0], [nock[0] + 2.6, -1.3], [nock[0] + 2.6, 1.3]], '#c84a3a');
}
const BOW_PULL = 7;                                                                // how far back a full draw takes the string

const LOOKS = {
  merchant: {
    skin: '#e8b890', tunic: '#7a5a2a', sleeve: '#6a4a22', legs: '#4a3a2a', boots: '#3a2416', top: -56,
    back(g) { roundRectPath(g, -15, -32, 11, 20, 3); g.fillStyle = '#8a5a2c'; g.fill(); g.strokeStyle = OUTLINE; g.lineWidth = 1; g.stroke(); limb(g, -14, -26, -5, -26, 1.5, '#5a3a1a'); },
    torso(g) { limb(g, -7, -20, 7, -20, 2, '#3a2416'); ball(g, 4, -16, 2.5, '#e0b33c'); },
    hat(g) { g.fillStyle = '#5a3a5a'; g.beginPath(); g.ellipse(1, -44, 13, 3.5, 0, 0, TAU); g.fill(); roundRectPath(g, -5, -53, 12, 10, 3); g.fill(); limb(g, -5, -45, 7, -45, 1.6, '#c03a3a'); },
    face(g) { ball(g, 3.2, -37.5, 1.15, '#20140c'); ball(g, 6.6, -37.5, 1.15, '#20140c'); g.strokeStyle = '#c8c8c8'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(2, -33); g.quadraticCurveTo(5, -29, 8.5, -33); g.stroke(); },
    weapon(g, pose) {
      limb(g, 0, 10, 0, -6, 1.6, '#5a3a1a');
      if (idleClock(pose)) softGlow(g, 0, -8, 7 * glowPulse(pose, 4), 'rgba(255,210,90,.45)');
      ball(g, 0, -8, 3.5, '#ffd35a'); ball(g, -1, -9, 1.2, '#fff6c0');
    },
  },

  fighter: {
    skin: '#f1c7a0', tunic: '#3f6fb5', sleeve: '#8c9bb0', legs: '#4a4a5a', boots: '#4a3424', top: -49,
    torso(g) {
      g.fillStyle = '#8c9bb0'; g.fillRect(-7, -29, 14, 4);                       // mail collar
      g.strokeStyle = 'rgba(40,50,70,.45)'; g.lineWidth = 0.5;                   // its rings
      for (let x = -6; x < 7; x += 1.8) for (const y of [-28, -26.2]) { g.beginPath(); g.arc(x + (y < -27 ? 0 : 0.9), y, 0.7, 0, Math.PI); g.stroke(); }
      g.fillStyle = '#6b4a2a'; g.fillRect(-7, -17, 14, 2.6);                     // belt
      limb(g, -7, -16.3, 7, -16.3, 0.4, 'rgba(255,220,170,.25)');                // stitching
      g.fillStyle = '#e0b33c'; g.fillRect(-1.5, -17.4, 3, 3.4);
      g.fillStyle = '#fff6c0'; g.fillRect(-1, -17, 0.8, 1.2);                    // buckle shine
    },
    hat(g, pose) {
      const sway = clothSway(pose, 1.8, 1.4);
      g.strokeStyle = '#a82a2a'; g.lineWidth = 3.4; g.lineCap = 'round';         // plume, swaying
      g.beginPath(); g.moveTo(1, -46); g.quadraticCurveTo(-6, -50 + sway * 0.5, -10, -42 + sway); g.stroke();
      g.strokeStyle = '#e04848'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(1, -46.4); g.quadraticCurveTo(-6, -50.4 + sway * 0.5, -9.6, -42.6 + sway); g.stroke();
      const steel = g.createLinearGradient(-6, -47, 8, -38);
      steel.addColorStop(0, '#eef2f8'); steel.addColorStop(0.5, '#c8d0dc'); steel.addColorStop(1, '#8a96a8');
      g.fillStyle = steel; g.beginPath(); g.arc(1, -38, 9, Math.PI, 0); g.fill();   // helmet
      g.strokeStyle = OUTLINE; g.lineWidth = 1; g.stroke();
      limb(g, 1, -46.6, 1, -39.5, 1.2, '#aab4c4');                               // its ridge
      g.fillStyle = '#9aa6b6'; g.fillRect(-8.5, -39, 19, 2.6);
      for (const x of [-6.5, -2, 2.5, 7]) ball(g, x, -37.7, 0.5, '#e8eef5');      // rivets
      g.fillStyle = '#9aa6b6'; g.fillRect(5, -38, 1.8, 5);                       // nose guard
      g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.ellipse(-3, -43.5, 2.6, 1.2, -0.6, 0, TAU); g.fill();   // shine
    },
    front(g) {
      roundRectPath(g, -4, -27, 10, 13, 3);                                      // shield
      const face = g.createLinearGradient(-4, -27, 6, -14);
      face.addColorStop(0, '#c0d2ee'); face.addColorStop(0.5, '#9fb4d6'); face.addColorStop(1, '#6a80a6');
      g.fillStyle = face; g.fill(); g.strokeStyle = '#32455f'; g.lineWidth = 1.6; g.stroke();
      g.fillStyle = '#e0b33c'; g.fillRect(0.2, -25.5, 1.6, 10); g.fillRect(-2.2, -22, 6.4, 1.6);
      ball(g, 1, -21.2, 1.6, '#c9a24a'); ball(g, 0.6, -21.6, 0.6, '#fff4c0');    // boss
      for (const [x, y] of [[-2.6, -25.6], [4.6, -25.6], [-2.6, -15.4], [4.6, -15.4]]) ball(g, x, y, 0.45, '#d8e2f0');
      limb(g, -2.6, -26, -2.6, -18, 0.7, 'rgba(255,255,255,.4)');                // lit edge
    },
    weapon(g, pose) {
      polygon(g, [[-1.3, 0.4], [1.3, -0.4], [6.2, -16.6], [5, -18.4], [3.8, -16.8]], '#e8eef5', OUTLINE, 0.8);   // blade
      limb(g, 0.4, -1.5, 4.6, -15.5, 0.6, 'rgba(120,135,160,.8)');               // fuller
      limb(g, -0.6, -1, 3.9, -15.8, 0.5, 'rgba(255,255,255,.9)');                // bright edge
      bladeGlint(g, 0.5, -1, 5, -17, pose);
      limb(g, -2.5, 0.8, 2.5, -0.8, 2.2, '#c9a24a');                             // crossguard
      ball(g, -2.6, 0.9, 1, '#e0b33c'); ball(g, 2.6, -0.9, 1, '#e0b33c');
      limb(g, -0.3, 1, -0.9, 2.6, 1.6, '#5a3a20');                               // grip
      ball(g, -1, 3, 1.4, '#c9a24a'); ball(g, -1.3, 2.7, 0.5, '#fff4c0');        // pommel
    },
  },

  rogue: {
    skin: '#e0b896', tunic: '#4b2f78', sleeve: '#3b2563', legs: '#2a2238', boots: '#1a1420', top: -48,
    lid: '#1a1028', lidAfterHat: true, eyeX: [3, 6], eyeY: -36.5, eyeSize: 0.8,
    back(g, pose) { drawCape(g, pose, '#2d1b4e', -13); },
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
    weapon(g, pose) {
      polygon(g, [[0, -1], [1, 0.4], [7, -6.4]], '#dfe6ee', OUTLINE, 0.6); limb(g, 0.3, -0.6, 6.6, -6.2, 0.4, '#fff');
      bladeGlint(g, 1, -1, 6.5, -6.2, pose, 2.9);
      limb(g, -1.4, 1.4, 1, -1, 2.4, '#5a3a20'); limb(g, -0.8, -0.6, 1.4, 1.2, 1.4, '#8a8a9a');
    },
    offhand(g) { polygon(g, [[-0.8, 0], [0.8, 0], [-2.4, -7.4]], '#dfe6ee', OUTLINE, 0.6); limb(g, -1.6, 0.4, 1.6, 0.4, 1.2, '#8a8a9a'); },
  },

  ranger: {
    skin: '#e8bf98', tunic: '#3c7a46', sleeve: '#2f6238', legs: '#5a4630', boots: '#3a2a1e', top: -48,
    back(g) {
      g.save(); g.translate(-8, -30); g.rotate(-0.35);                           // quiver
      g.fillStyle = '#6b4a2a'; g.fillRect(-2.5, 0, 5, 14);
      g.fillStyle = '#4a3018'; g.fillRect(-2.5, 2, 5, 1.2); g.fillRect(-2.5, 11, 5, 1.2);       // bands
      for (let i = -1; i <= 1; i++) { limb(g, i * 1.6, 0, i * 1.6, -2.5, 0.6, '#8a6a4a'); polygon(g, [[i * 1.6 - 0.9, -1.5], [i * 1.6 + 0.9, -1.5], [i * 1.6, -5]], i ? '#e8e2d0' : '#c84a3a'); }
      g.restore();
    },
    torso(g) {
      g.fillStyle = '#6b4a2a'; g.fillRect(-7, -17, 14, 2.6);
      limb(g, 6, -28, -6, -17, 1.6, '#6b4a2a');
    },
    hat(g) {
      g.beginPath(); g.arc(1, -38, 9.4, Math.PI * 0.85, Math.PI * 1.98); g.lineTo(4, -41.5); g.lineTo(-2, -38); g.lineTo(-9, -29); g.closePath();
      g.fillStyle = '#2b6e3d'; g.fill(); g.strokeStyle = OUTLINE; g.lineWidth = 1; g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.14)'; g.lineWidth = 1; g.beginPath(); g.arc(1, -38, 8, Math.PI * 1.1, Math.PI * 1.45); g.stroke();
      polygon(g, [[-3, -46.5], [-9, -52], [-4.5, -45]], '#c84a3a');                  // a feather in the hood
    },
    weapon(g, pose) { drawBow(g, '#8a5a2c', pose); },
  },

  mage: {
    skin: '#f0c8a8', tunic: '#5a2c8c', sleeve: '#4a2276', robe: true, top: -61,
    eyeX: [3, 6.4],
    torso(g) {
      limb(g, -9.5, -2, 9.5, -2, 1.8, '#ffd35a');                                // hem trim
      limb(g, 0, -28, 0, -3, 1.4, 'rgba(255,211,90,.6)');
      for (const [x, y] of [[-5, -8], [5.5, -11], [-3, -22]]) drawStar(g, x, y, 1.3, 'rgba(255,220,120,.75)');   // embroidered stars
      g.fillStyle = '#ffd35a'; g.fillRect(-7, -17, 14, 2);
      ball(g, 0, -16, 1.2, '#5ad8ff');                                           // a gem on the sash
    },
    face(g, pose) {
      ball(g, 3, -37.5, 1.1, '#2a1a10'); ball(g, 6.4, -37.5, 1.1, '#2a1a10');
      ball(g, 2.7, -37.9, 0.35, '#fff'); ball(g, 6.1, -37.9, 0.35, '#fff');
      limb(g, 1.6, -39.6, 4.4, -39.2, 1.1, '#e8e4dc'); limb(g, 5.4, -39.2, 8, -39.6, 1.1, '#e8e4dc');   // bushy white brows
      const tip = clothSway(pose, 1.1, 0.8);
      polygon(g, [[-2, -34.5], [8.5, -34.5], [4 + tip, -23]], '#f2f0ea', 'rgba(0,0,0,.25)');   // beard
      g.strokeStyle = 'rgba(160,150,140,.5)'; g.lineWidth = 0.6;
      for (const x of [1, 3.5, 6]) { g.beginPath(); g.moveTo(x, -33.5); g.lineTo(4 + tip * 0.8 + (x - 3.5) * 0.3, -26); g.stroke(); }
      limb(g, 1.5, -34.6, 7.5, -34.6, 1.4, '#e8e4dc');                           // moustache
    },
    hat(g, pose) {
      const tip = clothSway(pose, 1.2, 1.2);
      g.fillStyle = '#3e1d66'; g.beginPath(); g.ellipse(1, -42, 11, 3, 0, 0, TAU); g.fill();
      const cone = g.createLinearGradient(-6, -60, 8, -42);
      cone.addColorStop(0, '#7a4ab0'); cone.addColorStop(1, '#4a2276');
      polygon(g, [[-6, -42], [8, -42], [-3 + tip, -60]], cone, OUTLINE);
      limb(g, -5.5, -43.5, 7.5, -43.5, 1.6, '#ffd35a');                          // band
      ball(g, 0.5, -49, 1.6, '#ffd35a');
      drawStar(g, 2, -52, 1.4, '#ffe9a0');
    },
    weapon(g, pose) {
      limb(g, 0, 12, 1, -26, 3.2, OUTLINE); limb(g, 0, 12, 1, -26, 2.6, '#8a5a2c');   // staff
      limb(g, -0.5, 10, 0.4, -24, 0.6, 'rgba(255,220,170,.35)');
      for (const y of [-6, -18]) limb(g, -0.8, y, 1.8, y - 0.6, 1.2, '#5a3a1a');  // bindings
      g.strokeStyle = '#6b4a2a'; g.lineWidth = 1.4;                              // claws holding the orb
      for (const s of [-1, 1]) { g.beginPath(); g.moveTo(1, -25); g.quadraticCurveTo(1 + s * 4, -27, 1 + s * 2, -31); g.stroke(); }
      const pulse = glowPulse(pose);
      drawGlow(g, 1, -28, 6 * pulse, '#ff9a3c', 'rgba(255,100,20,0)');
      ball(g, 1, -28, 2.2, '#ffd08a'); ball(g, 0.3, -28.7, 0.8, '#fff');
      magicMotes(g, 1, -30, '#ffc060', pose);
    },
  },

  goblin: {
    skin: '#7bc043', tunic: '#6b4a2a', sleeve: '#7bc043', legs: '#7bc043', boots: null, top: -46,
    eyes: '#c01818', eyeSize: 1.6, idle: { menace: 1.8, sway: 1.6, nod: 1.6 },               // twitchy and restless
    torso(g) {
      for (let x = -7; x < 7; x += 3.5) polygon(g, [[x, -13], [x + 3.5, -13], [x + 1.75, -9]], '#6b4a2a');   // ragged hem
      roundRectPath(g, -4, -26, 5, 4, 1); g.fillStyle = '#8a6a3a'; g.fill();      // a patch, roughly sewn on
      g.strokeStyle = '#2a1a0a'; g.lineWidth = 0.5; for (const x of [-3.4, -1.5, 0.4]) { g.beginPath(); g.moveTo(x, -26.6); g.lineTo(x + 0.6, -25.4); g.stroke(); }
      limb(g, -7, -15.5, 7, -15.5, 1.6, '#3a2810');                              // a rope belt
      ball(g, -4.5, -13, 2.2, '#5a3a1a'); ball(g, -5, -13.6, 0.7, '#e0b33c');     // a pouch with a stolen coin
    },
    eyeX: [3, 6.6],
    hat(g, pose) {
      const T = idleClock(pose), twitch = (T % 2.7) < 0.18 ? -2.5 : 0;           // the ears flick now and then
      polygon(g, [[-5, -39], [-15, -45 + twitch * 0.6], [-6, -33]], '#6aa83a', OUTLINE);       // ears
      polygon(g, [[-6, -38.5], [-12, -42.5 + twitch * 0.5], [-6.5, -35]], '#c88a8a');
      polygon(g, [[7, -39], [16, -44 + twitch], [7, -34]], '#7bc043', OUTLINE);
      polygon(g, [[7.6, -38.5], [13, -42.2 + twitch * 0.8], [7.6, -35.5]], '#d89a8a');
    },
    face(g) {
      ball(g, 3, -37.5, 2.6, 'rgba(192,24,24,.25)'); ball(g, 6.6, -37.5, 2.6, 'rgba(192,24,24,.25)');
      ball(g, 3, -37.5, 1.6, '#c01818'); ball(g, 6.6, -37.5, 1.6, '#c01818');
      ball(g, 2.6, -38, 0.5, '#ffd0d0'); ball(g, 6.2, -38, 0.5, '#ffd0d0');
      polygon(g, [[4.5, -32], [5.5, -32], [5, -30.4]], '#f4efe0');               // a snaggle tooth
      g.strokeStyle = '#2f5a12'; g.lineWidth = 1.2; g.beginPath(); g.arc(4, -33.5, 3, 0.2, Math.PI - 0.4); g.stroke();
    },
    weapon(g, pose) { polygon(g, [[0, -1], [0.8, 0.6], [7, -5.6], [5.4, -6]], '#cfd6db', OUTLINE, 0.6); limb(g, 0.6, -0.6, 6, -5.4, 0.4, '#fff'); bladeGlint(g, 1, -1, 6, -5.4, pose, 3.7); limb(g, -1.4, 1.2, 0.6, -0.4, 2, '#5a3a20'); },
  },

  archer: {
    skin: '#e8e4d0', tunic: null, sleeve: '#e8e4d0', legs: '#e8e4d0', boots: null, limbWidth: 2.6, top: -47,
    idle: { sway: 1.4, loll: 0.04 },
    back(g, pose) { drawQuiver(g, pose, '#4a3a2a', ['#8a8a7a', '#8a8a7a', '#6a2a2a']); },
    torso(g) {
      limb(g, 0, -29, 0, -14, 2, '#e8e4d0');                                     // spine
      for (let y = -28; y < -14; y += 2.4) limb(g, -0.8, y, 0.8, y, 0.5, 'rgba(120,110,90,.6)');   // its knuckles
      g.strokeStyle = '#e8e4d0'; g.lineWidth = 1.6;
      for (let i = 0; i < 4; i++) { g.beginPath(); g.ellipse(0, -26 + i * 3.2, 6 - i * 0.5, 1.4, 0, Math.PI, TAU); g.stroke(); }
      g.strokeStyle = 'rgba(120,110,90,.55)'; g.lineWidth = 0.6;                 // shading under each rib
      for (let i = 0; i < 4; i++) { g.beginPath(); g.ellipse(0, -25.4 + i * 3.2, 6 - i * 0.5, 1.4, 0, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
      polygon(g, [[-5, -15], [5, -15], [3, -11], [-3, -11]], '#d8d4c0', OUTLINE);   // pelvis
      ball(g, -1.8, -13.4, 0.9, 'rgba(60,50,40,.5)'); ball(g, 1.8, -13.4, 0.9, 'rgba(60,50,40,.5)');
      polygon(g, [[-6, -14], [6, -14], [5, -10], [-5, -9]], 'rgba(70,60,50,.7)');  // rags of an old belt
    },
    face(g, pose) {
      const T = idleClock(pose);
      g.fillStyle = '#1a1a1a';
      g.beginPath(); g.ellipse(2.8, -37.5, 1.8, 2.3, 0, 0, TAU); g.fill();
      g.beginPath(); g.ellipse(6.6, -37.5, 1.8, 2.3, 0, 0, TAU); g.fill();
      const ember = T ? 0.6 + 0.4 * Math.sin(T * 3.1) : 0.8;                     // a dim red light in each socket
      softGlow(g, 4.7, -37.5, 4.5, `rgba(255,60,40,${0.3 * ember})`);
      ball(g, 3, -37.3, 0.55 * ember + 0.2, '#ff5a3a'); ball(g, 6.8, -37.3, 0.55 * ember + 0.2, '#ff5a3a');
      polygon(g, [[4.7, -35], [3.9, -33], [5.5, -33]], '#1a1a1a');
      g.strokeStyle = 'rgba(60,50,40,.6)'; g.lineWidth = 0.5;                   // a crack in the skull
      g.beginPath(); g.moveTo(-1, -44); g.lineTo(0.5, -41.5); g.lineTo(-0.5, -40); g.lineTo(1, -38.5); g.stroke();
      const jaw = T ? Math.max(0, Math.sin(T * 9)) * (T % 3.3 < 0.8 ? 1.3 : 0) : 0;   // the jaw chatters now and then
      g.fillStyle = '#e8e4d0'; g.fillRect(0.5, -31.8 + jaw, 7.5, 2.2);
      g.strokeStyle = '#1a1a1a'; g.lineWidth = 0.8;
      for (let x = 1; x <= 7; x += 1.5) { g.beginPath(); g.moveTo(x, -31.5 + jaw); g.lineTo(x, -30 + jaw); g.stroke(); }
      limb(g, 0.5, -31.8, 8, -31.8, 0.5, '#1a1a1a');
    },
    weapon(g, pose) {
      drawBow(g, '#5a3a20', pose);
      limb(g, -10, 0, 2, 0, 0.9, '#8a7a5a');                                     // an arrow on the string
      polygon(g, [[2, -1.2], [4.4, 0], [2, 1.2]], '#9aa3aa');
      polygon(g, [[-10, 0], [-12, -1.6], [-11, 0], [-12, 1.6]], '#6a2a2a');
    },
  },

  orc: {
    skin: '#6f8a45', tunic: '#5a3e26', sleeve: '#6f8a45', legs: '#3e3428', boots: '#2a2018', build: 1.3, top: -49, eyeY: -37,
    idle: { breath: 1.5, menace: 1.6, ready: 0.12 },                               // heavy breathing, axe held ready
    torso(g) {
      g.strokeStyle = 'rgba(30,18,8,.55)'; g.lineWidth = 0.5; g.setLineDash([1, 1]);   // the leather's stitching
      g.beginPath(); g.moveTo(-8, -27); g.lineTo(-8, -18); g.moveTo(-2, -29); g.lineTo(-2, -18); g.stroke(); g.setLineDash([]);
      limb(g, -6, -25, 1, -21, 0.9, '#8aa060');                                   // an old scar across the chest
      g.fillStyle = '#3a2818'; g.fillRect(-9, -17, 18, 3);
      ball(g, 0, -15.5, 2, '#d8d4c0'); ball(g, -0.7, -15.9, 0.5, '#1a1a1a'); ball(g, 0.7, -15.9, 0.5, '#1a1a1a');   // a skull buckle
      const plate = g.createLinearGradient(4, -30, 12, -24);
      plate.addColorStop(0, '#c0c4c8'); plate.addColorStop(1, '#5a5e62');
      polygon(g, [[4, -30], [12, -29], [11, -24], [4, -25]], plate, OUTLINE);    // shoulder plate
      for (const [x, y] of [[5.5, -28.5], [10.5, -27.8], [10, -25.4]]) ball(g, x, y, 0.5, '#e0e4e8');
      polygon(g, [[8, -29.5], [9.5, -33], [10, -29.2]], '#c0c4c8', OUTLINE, 0.6);  // a spike
    },
    hat(g, pose) {
      const sway = clothSway(pose, 1.6, 1.2);                                     // the topknot swings
      polygon(g, [[-6, -44], [-2, -47], [-1, -43]], '#1a1a1a');
      g.strokeStyle = '#1a1a1a'; g.lineWidth = 2; g.lineCap = 'round';
      g.beginPath(); g.moveTo(-4, -46); g.quadraticCurveTo(-8 + sway, -48, -10 + sway, -42); g.stroke();
      ball(g, -4.6, -45.6, 1, '#c0a060');                                         // a bone ring
      ball(g, -1.6, -36, 1, shadeHex('#6f8a45', 0.6)); ball(g, -1.4, -34.5, 0.6, '#c0a060');   // ear with an earring
    },
    face(g, pose) {
      const T = idleClock(pose), snarl = T ? Math.max(0, Math.sin(T * 0.8)) ** 4 : 0;   // now and then the lip curls back
      limb(g, 1.5, -40 + snarl * 0.6, 7.5, -38.5 + snarl * 0.3, 1.8, '#2a3818');  // brow, lowering as it snarls
      limb(g, 4.5, -40.5, 5.5, -39, 0.6, 'rgba(30,40,20,.6)');                    // a furrow
      ball(g, 2, -36, 2.6, 'rgba(160,30,30,.25)');                                 // a stripe of war paint
      ball(g, 3.2, -37, 1.2, '#ffe08a'); ball(g, 6.6, -37, 1.2, '#ffe08a');
      ball(g, 3.4, -37, 0.5, '#3a1a08'); ball(g, 6.8, -37, 0.5, '#3a1a08');
      ball(g, 8.4, -34.6, 0.6, '#2a3818');                                         // nostril
      limb(g, 2, -31.6 - snarl, 8, -31.6 - snarl * 1.4, 1.2, '#3a2818');          // the mouth
      polygon(g, [[2.5, -31], [4, -31], [3.2, -34.5 - snarl]], '#f4efe0');         // tusks
      polygon(g, [[6.5, -31], [8, -31], [7.2, -34.5 - snarl]], '#f4efe0');
      limb(g, 2.9, -32, 2.9, -33.6, 0.4, '#fff');
    },
    weapon(g, pose) {
      limb(g, 0, 4, 3, -17, 3.1, OUTLINE); limb(g, 0, 4, 3, -17, 2.5, '#6b4a2a');
      for (const y of [-4, -2]) limb(g, -0.4, y + 2, 1.6, y + 1.4, 0.8, '#3a2818');      // grip wrapping
      polygon(g, [[2.5, -17], [10, -20], [9, -10], [2.5, -12.5]], '#9aa3aa', OUTLINE);   // axe head
      limb(g, 9.6, -19.4, 8.8, -10.6, 1, '#e0e6ea');                                     // honed edge
      ball(g, 5, -14.6, 0.8, '#6a7278');
      bladeGlint(g, 9.8, -19.6, 8.8, -10.4, pose, 4.1);
    },
  },

  ogre: {
    skin: '#a8774f', tunic: '#a8774f', sleeve: '#a8774f', legs: '#a8774f', boots: '#3d2412', build: 1.45, top: -50,
    idle: { breath: 1.8, sway: 1.5, menace: 1.3 },
    torso(g, pose) {
      const heave = Math.sin(idleClock(pose) * 1.5) * 0.7;                      // the belly heaves as it breathes
      g.fillStyle = OUTLINE; g.beginPath(); g.ellipse(1, -19, 9.6 + heave, 8.6 + heave * 0.6, 0, 0, TAU); g.fill();
      const belly = g.createRadialGradient(-2, -23, 1, 1, -19, 9);
      belly.addColorStop(0, '#d8a878'); belly.addColorStop(1, '#9a6a44');
      g.fillStyle = belly; g.beginPath(); g.ellipse(1, -19, 9 + heave, 8 + heave * 0.6, 0, 0, TAU); g.fill();
      ball(g, 2, -17, 0.9, '#7a4a2a');                                           // navel
      g.strokeStyle = 'rgba(80,50,30,.5)'; g.lineWidth = 0.5;                    // belly hair
      for (const [x, y] of [[-1, -22], [1.5, -23], [4, -21], [0, -19.5]]) { g.beginPath(); g.moveTo(x, y); g.lineTo(x - 0.5, y - 1.2); g.stroke(); }
      limb(g, -9, -28, 8, -17, 2.4, '#5a3a1e');                                  // strap
      ball(g, -1, -23, 1.4, '#9a9a8a'); ball(g, -1.3, -23.3, 0.5, '#e8e8d8');    // its buckle
      const flap = clothSway(pose, 1.2, 0.8);
      polygon(g, [[-10, -14], [11, -14], [9 + flap, -7], [-8 + flap, -7]], '#5a3a1e', OUTLINE); // loincloth
      g.strokeStyle = 'rgba(30,18,8,.5)'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(-6, -13); g.lineTo(-5 + flap, -8); g.moveTo(5, -13); g.lineTo(6 + flap, -8); g.stroke();
    },
    hat(g) {
      g.strokeStyle = OUTLINE; g.lineWidth = 3.2; g.lineCap = 'round';
      g.beginPath(); g.moveTo(-5, -43); g.quadraticCurveTo(-10, -46, -9, -51); g.stroke();
      g.beginPath(); g.moveTo(6, -43); g.quadraticCurveTo(11, -46, 10, -51); g.stroke();
      g.strokeStyle = '#e9e2cc'; g.lineWidth = 2.4;
      g.beginPath(); g.moveTo(-5, -43); g.quadraticCurveTo(-10, -46, -9, -51); g.stroke();
      g.beginPath(); g.moveTo(6, -43); g.quadraticCurveTo(11, -46, 10, -51); g.stroke();
      for (const [x, y] of [[-8.6, -46.5], [9.6, -46.5]]) limb(g, x - 1, y, x + 1, y, 0.6, 'rgba(120,100,80,.7)');   // horn rings
      ball(g, -1.8, -36, 1.8, shadeHex('#a8774f', 0.75)); ball(g, -1.6, -33.4, 0.9, '#e0b33c');   // a big ear with a gold ring
    },
    eyeX: [3.2, 6.8], eyeY: -37.2, eyeSize: 0.9,
    face(g, pose) {
      limb(g, 1, -40.5, 8, -39, 2.2, '#3d2412');
      ball(g, 3.2, -37.2, 1.2, '#ffcf5a'); ball(g, 6.8, -37.2, 1.2, '#ffcf5a');
      ball(g, 3.4, -37.1, 0.5, '#3a1a08'); ball(g, 7, -37.1, 0.5, '#3a1a08');
      const T = idleClock(pose), flare = T ? Math.max(0, Math.sin(T * 1.5)) * 0.4 : 0;   // nostrils flare with each breath
      ball(g, 9, -35.2, 1.8, shadeHex('#a8774f', 0.85));                         // a big flat nose
      ball(g, 9.6, -34.4, 0.5 + flare, '#3d2412');
      limb(g, 2, -31.6, 8.6, -31.6, 1.2, '#3d2412');
      polygon(g, [[2.2, -31], [3.8, -31], [3, -35]], '#f4efe0');
      polygon(g, [[6.6, -31], [8.2, -31], [7.4, -35]], '#f4efe0');
      if (T) { const d = (T * 0.45) % 1; limb(g, 5.2, -31, 5.2, -31 + d * 5, 0.8, `rgba(220,230,240,${0.7 * (1 - d)})`); }   // a string of drool
    },
    weapon(g, pose) {
      polygon(g, [[-1, 3], [1.5, 3], [7, -20], [1, -21]], '#6b4a2a', OUTLINE);   // club
      g.strokeStyle = 'rgba(40,24,10,.6)'; g.lineWidth = 0.6;                    // grain and cracks
      g.beginPath(); g.moveTo(1, 0); g.lineTo(3.5, -18); g.moveTo(4, -6); g.lineTo(5, -10); g.stroke();
      limb(g, 0, 1, 2.5, -19, 0.6, 'rgba(255,220,170,.25)');
      for (const [x, y] of [[2, -17], [5.5, -15], [3.5, -11]]) { ball(g, x, y, 1.1, '#cfc4a8'); polygon(g, [[x, y - 0.6], [x + 2.4, y - 1.2], [x, y + 0.6]], '#9aa3aa'); }   // nails
      limb(g, -0.6, 1, 1.4, -2, 1.6, '#3a2010');                                  // a rag round the grip
    },
  },

  cleric: {
    skin: '#e8bf98', tunic: '#ece6d6', sleeve: '#9aa6b6', legs: '#5a5a6a', boots: '#4a3424', top: -48,
    torso(g) {
      limb(g, 0, -28, 0, -19, 2.4, '#d8b040'); limb(g, -3.5, -25, 3.5, -25, 2.4, '#d8b040');
      limb(g, -0.5, -27.6, -0.5, -19.6, 0.6, '#fff2b0'); limb(g, -3, -25.5, 3, -25.5, 0.6, '#fff2b0');
      g.fillStyle = '#6b4a2a'; g.fillRect(-7, -17, 14, 2.4);
      limb(g, 5, -15, 5.5, -10, 1, '#c8b888'); ball(g, 5.6, -9.6, 1, '#d8b040');  // a hanging prayer cord
    },
    hat(g) {
      g.beginPath(); g.arc(1, -38, 9.4, Math.PI * 0.85, Math.PI * 1.98); g.lineTo(4, -41.5); g.lineTo(-2, -38); g.lineTo(-9, -29); g.closePath();
      g.fillStyle = '#9aa6b6'; g.fill(); g.strokeStyle = OUTLINE; g.lineWidth = 1; g.stroke();
    },
    weapon(g, pose) {
      limb(g, 0, 2, 4, -11, 3, OUTLINE); limb(g, 0, 2, 4, -11, 2.4, '#6b4a2a');
      for (const [dx, dy] of [[0, -4.6], [3.4, -2], [-3.4, -2], [2.8, 2.6], [-2.8, 2.6]]) ball(g, 4.6 + dx, -13.5 + dy, 1.5, '#8a96a6');   // flanges
      ball(g, 4.6, -13.5, 4, OUTLINE);
      const head = g.createRadialGradient(3.2, -15, 0.4, 4.6, -13.5, 3.6);
      head.addColorStop(0, '#eef2f8'); head.addColorStop(1, '#7a8696');
      ball(g, 4.6, -13.5, 3.6, head);
      for (const [dx, dy] of [[0, -4.6], [3.4, -2], [-3.4, -2]]) ball(g, 4.6 + dx, -13.5 + dy, 1.2, '#c8d0dc');
      ball(g, 3.4, -14.8, 0.9, 'rgba(255,255,255,.8)');
      const holy = 0.25 + 0.2 * Math.sin(idleClock(pose) * 2);                    // a faint holy light
      if (idleClock(pose)) softGlow(g, 4.6, -13.5, 9, `rgba(255,240,170,${holy})`);
    },
  },

  paladin: {
    skin: '#f0c8a8', tunic: '#c8d0dc', sleeve: '#b0bac8', legs: '#8c96a6', boots: '#5a5f6a', build: 1.1, top: -50,
    back(g, pose) { drawCape(g, pose, '#2e4a8a', -14, '#e0b33c'); },
    torso(g) {
      g.strokeStyle = 'rgba(60,70,90,.4)'; g.lineWidth = 0.7;                   // plate edges
      for (const y of [-24, -20.5]) { g.beginPath(); g.moveTo(-7, y); g.quadraticCurveTo(0, y + 1.4, 7, y); g.stroke(); }
      g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.ellipse(-3, -26, 2.4, 1, -0.3, 0, TAU); g.fill();
      polygon(g, [[4, -30.5], [11, -29], [10, -24.5], [4, -25.5]], '#d8dee8', OUTLINE);   // pauldron
      limb(g, 5, -29.6, 10, -28.4, 0.6, 'rgba(255,255,255,.7)');
      g.fillStyle = '#e0b33c'; g.fillRect(-7.5, -17, 15, 2.4);
    },
    hat(g) {
      const steel = g.createLinearGradient(-6, -47, 8, -38);
      steel.addColorStop(0, '#ffffff'); steel.addColorStop(0.5, '#d8dee8'); steel.addColorStop(1, '#98a2b4');
      g.fillStyle = steel; g.beginPath(); g.arc(1, -38, 9.2, Math.PI, 0); g.fill(); g.strokeStyle = OUTLINE; g.lineWidth = 1; g.stroke();
      g.fillStyle = '#e0b33c'; g.fillRect(-8.6, -39, 19.2, 2.4); g.fillRect(0, -47.5, 2, 9);
      limb(g, 3, -38.2, 9.6, -38.2, 1.2, 'rgba(20,20,30,.55)');                  // visor slit
      g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.ellipse(-3.4, -43.4, 2.4, 1.1, -0.6, 0, TAU); g.fill();
    },
    front(g) {
      const face = g.createLinearGradient(-4, -28, 7, -12);
      face.addColorStop(0, '#ffffff'); face.addColorStop(0.6, '#e4e6ee'); face.addColorStop(1, '#b0b4c4');
      polygon(g, [[-4, -28], [7, -28], [7, -19], [1.5, -12], [-4, -19]], face, '#8a7a3a', 1.4);
      limb(g, 1.5, -26, 1.5, -16, 1.8, '#e0b33c'); limb(g, -1.5, -22, 4.5, -22, 1.8, '#e0b33c');
      limb(g, 1.1, -26, 1.1, -16.4, 0.5, '#fff4c0');
      limb(g, -3, -27, -3, -19.5, 0.7, 'rgba(255,255,255,.7)');
    },
    weapon(g, pose) {
      polygon(g, [[-1.3, 0.4], [1.3, -0.4], [6.2, -16.6], [5, -18.4], [3.8, -16.8]], '#f4f6fa', OUTLINE, 0.8);
      limb(g, 0.4, -1.5, 4.6, -15.5, 0.6, 'rgba(150,160,190,.8)');
      limb(g, -0.6, -1, 3.9, -15.8, 0.5, '#fff');
      bladeGlint(g, 0.5, -1, 5, -17, pose, 3.1);
      if (idleClock(pose)) softGlow(g, 3, -9, 8, `rgba(255,240,180,${0.18 + 0.12 * Math.sin(idleClock(pose) * 1.7)})`);   // a holy sheen
      limb(g, -2.8, 0.9, 2.8, -0.9, 2.2, '#e0b33c'); ball(g, -2.9, 1, 1, '#ffd35a'); ball(g, 2.9, -1, 1, '#ffd35a');
      limb(g, -0.3, 1, -0.9, 2.6, 1.6, '#3a4a8a');
      ball(g, -1, 3, 1.4, '#e0b33c'); ball(g, -1.3, 2.7, 0.5, '#fff4c0');
    },
  },

  barbarian: {
    skin: '#d9a27a', tunic: '#d9a27a', sleeve: '#d9a27a', legs: '#6a4a2a', boots: '#4a3020', build: 1.25, top: -50,
    torso(g) {
      limb(g, -8, -28, 7, -17, 2.4, '#5a3a1e');
      g.strokeStyle = 'rgba(90,50,30,.45)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, -27); g.lineTo(0, -20); g.stroke();
      polygon(g, [[-9, -17], [9, -17], [8, -10], [4, -8], [0, -10], [-4, -8], [-8, -10]], '#8a6a4a', OUTLINE);
    },
    eyeY: -37,
    hat(g, pose) {
      const sway = clothSway(pose, 1.4, 0.8);
      for (const [x, y, r] of [[-5, -44, 4.5], [0, -46, 4.5], [5, -45, 4], [-8, -39, 4], [-7 + sway * 0.6, -34, 3.5], [-8.4 + sway, -29.5, 2.6]]) ball(g, x, y, r, '#c0502a');
      g.strokeStyle = '#8a3218'; g.lineWidth = 0.7;                              // strands
      for (const [x, y] of [[-4, -46], [1, -48], [-8, -41], [-7.5, -36]]) { g.beginPath(); g.arc(x, y, 2.4, 0.3, 1.8); g.stroke(); }
      ball(g, -1.5, -47.5, 1.4, 'rgba(255,190,140,.4)');
      ball(g, -8.4 + sway, -29.5, 1.2, '#e0b33c');                               // a bead in the braid
    },
    face(g) {
      limb(g, 1.5, -40, 7.5, -38.5, 1.8, '#7a2a12');
      ball(g, 3.2, -37, 1.1, '#20140c'); ball(g, 6.6, -37, 1.1, '#20140c');
      ball(g, 2.9, -37.3, 0.35, '#fff'); ball(g, 6.3, -37.3, 0.35, '#fff');
      limb(g, -1, -38, 1.5, -34, 0.9, 'rgba(60,60,160,.55)');                    // war paint
      polygon(g, [[0, -33.5], [9, -33.5], [7, -28], [2, -28]], '#c0502a');
      g.strokeStyle = '#8a3218'; g.lineWidth = 0.6;
      for (const x of [2.5, 4.5, 6.5]) { g.beginPath(); g.moveTo(x, -33); g.lineTo(x - 0.3, -29); g.stroke(); }
    },
    weapon(g, pose) {
      limb(g, 0, 6, 3, -18, 3.2, OUTLINE); limb(g, 0, 6, 3, -18, 2.6, '#6b4a2a');
      for (const y of [-2, 0, 2]) limb(g, -0.6, y + 1, 1.6, y, 0.8, '#3a2010');   // grip wrapping
      polygon(g, [[3, -22], [11, -25], [12, -12], [3, -15]], '#a0a8b0', OUTLINE);
      polygon(g, [[3, -22], [-5, -25], [-6, -12], [3, -15]], '#8c96a0', OUTLINE);
      limb(g, 11.2, -24.2, 11.8, -12.8, 1, '#eef2f4'); limb(g, -4.4, -24.2, -5.4, -12.8, 0.8, '#c8d0d6');   // honed edges
      ball(g, 3, -18.5, 1.3, '#5a646c');
      bladeGlint(g, 11.2, -24.4, 11.8, -12.6, pose, 3.8);
    },
  },

  monk: {
    skin: '#e0b088', tunic: '#e0802a', sleeve: '#e0b088', legs: '#c86a1a', boots: null, top: -46,
    torso(g) { limb(g, -7, -28, 6, -15, 3, '#b8401a'); g.fillStyle = '#8a2a10'; g.fillRect(-7, -17, 14, 2.6); },
    hat(g) {
      for (let i = 0; i < 7; i++) ball(g, -6 + i * 2.2, -29.2 + Math.abs(i - 3) * -0.3, 1, i === 3 ? '#e0b33c' : '#6b3a1a');   // prayer beads
      ball(g, 1, -45.5, 1.2, 'rgba(255,255,255,.3)');
      for (const x of [-0.5, 2.5]) ball(g, x, -42.6, 0.5, '#d08a50');            // devotion marks
    },
    face(g, pose) {
      // Eyes closed in calm meditation; now and then they open and glance about.
      const open = idleClock(pose) % 7 < 1.4;
      if (open) { ball(g, 3.2, -37.5, 1, '#20140c'); ball(g, 6.6, -37.5, 1, '#20140c'); }
      else { limb(g, 2, -37.5, 4.4, -37, 1.1, '#20140c'); limb(g, 5.6, -37, 8, -37.5, 1.1, '#20140c'); }
      limb(g, 4.6, -32.6, 7, -32.6, 0.8, '#8a5030');
    },
    blink: false,
    weapon(g, pose) {
      const chi = glowPulse(pose, 3);
      if (idleClock(pose)) softGlow(g, 0, 0, 7 * chi, 'rgba(255,220,150,.35)');
      ball(g, 0, 0, 3.6, OUTLINE); ball(g, 0, 0, 3, '#f0e8d8');                  // wrapped fist
      limb(g, -2.4, -0.8, 2.4, -0.8, 0.6, 'rgba(160,140,110,.7)'); limb(g, -2.4, 1, 2.4, 1, 0.6, 'rgba(160,140,110,.7)');
    },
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
    hat(g, pose) {
      const sway = clothSway(pose, 2, 1.6);
      g.fillStyle = '#2a6a4a'; g.beginPath(); g.ellipse(1, -43, 11, 3, -0.15, 0, TAU); g.fill();
      g.beginPath(); g.arc(1, -43, 6.4, Math.PI, 0); g.fill();
      g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.ellipse(-1.5, -46.5, 2.6, 1.2, -0.4, 0, TAU); g.fill();
      limb(g, -5, -43.4, 7, -43.4, 1.2, '#b03a7a');                              // hatband
      g.strokeStyle = '#f0e060'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(-4, -46); g.quadraticCurveTo(-12, -56 + sway * 0.4, -16, -47 + sway); g.stroke();
      g.strokeStyle = '#c8a830'; g.lineWidth = 0.5;                              // the feather's barbs
      for (const t of [0.3, 0.5, 0.7]) { const x = -4 - t * 12, y = -46 - Math.sin(t * Math.PI) * 6 + sway * t; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 1.4, y + 1.6); g.stroke(); }
    },
    weapon(g, pose) {
      polygon(g, [[-0.5, -0.5], [0.7, 0.2], [7.4, -15.2], [6.6, -15.6]], '#e8eef5', OUTLINE, 0.5); limb(g, 0.3, -0.6, 6.8, -15, 0.4, '#fff');
      bladeGlint(g, 0.6, -1, 7, -15, pose, 3.3);
      g.strokeStyle = '#e0b33c'; g.lineWidth = 1.4; g.beginPath(); g.arc(0.6, -1, 2.6, 0, TAU); g.stroke();
      // Music notes rise as the bard hums.
      const T = idleClock(pose);
      if (T) for (let i = 0; i < 2; i++) {
        const p = (T * 0.4 + i * 0.5) % 1, x = -12 + Math.sin(T * 1.5 + i * 3) * 3, y = -24 - p * 18;
        g.save(); g.globalAlpha *= Math.sin(p * Math.PI) * 0.8; drawNote(g, x, y, '#f0e060'); g.restore();
      }
    },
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
    weapon(g, pose) {
      limb(g, 0, 12, 1, -24, 3.4, OUTLINE); limb(g, 0, 12, 1, -24, 2.8, '#6b4a2a'); limb(g, 1, -22, 4, -27, 1.6, '#6b4a2a');
      limb(g, -0.5, 10, 0.4, -22, 0.6, 'rgba(255,220,170,.3)');
      for (const y of [-4, 4]) ball(g, 0.3 + y * 0.02, y, 0.9, '#4a3018');           // knots
      g.strokeStyle = '#4a8a3a'; g.lineWidth = 0.8;                                  // a vine round the staff
      g.beginPath(); for (let y = 8; y > -22; y -= 1) g.lineTo(0.5 + Math.sin(y * 0.6) * 1.6, y); g.stroke();
      softGlow(g, 1, -27, 7 * glowPulse(pose), 'rgba(140,255,120,.8)');
      for (const [x, y] of [[-1.5, -27], [3, -29], [1, -25]]) { ball(g, x, y, 1.8, '#6aa84a'); ball(g, x - 0.5, y - 0.5, 0.6, '#b8f08a'); }
      magicMotes(g, 1, -29, '#b8ff8a', pose, 3, 14);
    },
  },

shaman: {
    skin: '#7bc043', tunic: '#5a3a7a', sleeve: '#7bc043', robe: true, top: -58, eyes: '#ffe060', eyeSize: 1.5,
    torso(g) { for (const [x, y] of [[-4, -22], [3, -15], [-2, -8], [5, -5]]) ball(g, x, y, 1.2, '#e8e4d0'); },
    hat(g, pose) {
      polygon(g, [[-5, -39], [-14, -44], [-6, -33]], '#6aa83a', OUTLINE);
      polygon(g, [[7, -39], [15, -43], [7, -34]], '#7bc043', OUTLINE);
      [[-4, '#d23c3c'], [0, '#ffd35a'], [4, '#3f8be0']].forEach(([x, c], i) => {
        const sway = clothSway(pose, 1.7 + i * 0.3, 1.2);
        polygon(g, [[x - 2, -44], [x + 2, -44], [x + sway, -55]], c, OUTLINE, 0.6);
        limb(g, x, -44, x + sway * 0.9, -53, 0.5, 'rgba(255,255,255,.5)');
      });
      limb(g, -5, -43.5, 7, -43.5, 1.6, '#6b4a2a');                                  // headband
      ball(g, 1, -43.5, 1, '#e8e4d0');
    },
    face(g) {
      ball(g, 3.2, -37.5, 1.5, '#ffe060'); ball(g, 6.6, -37.5, 1.5, '#ffe060');
      limb(g, 1.5, -34.5, 8, -34.5, 1, '#d23c3c'); limb(g, 2, -32.5, 7, -32.5, 1, '#d23c3c');
    },
    weapon(g, pose) {
      limb(g, 0, 12, 1, -24, 3, OUTLINE); limb(g, 0, 12, 1, -24, 2.4, '#6b4a2a');
      const swing = clothSway(pose, 2.2, 1);                                         // charms on cords
      for (const [x, c] of [[-1, '#d23c3c'], [2.5, '#e8e4d0']]) { limb(g, x * 0.4 + 0.6, -22, x + swing, -16, 0.5, '#3a2818'); ball(g, x + swing, -15.4, 1, c); }
      softGlow(g, 1, -27, 8 * glowPulse(pose, 2.9), 'rgba(140,255,120,.7)');
      ball(g, 1, -27, 3.2, '#e8e4d0'); ball(g, -0.2, -27.6, 0.8, '#1a1a1a'); ball(g, 2.2, -27.6, 0.8, '#1a1a1a');
      limb(g, 0, -25.4, 2, -25.4, 0.5, '#1a1a1a');
      magicMotes(g, 1, -30, '#9aff8a', pose, 2);
    },
  },

  ghost: {
    top: -50,
    custom(g, pose) {
      g.save();
      const T = idleClock(pose) || pose.breathe;
      const sway = Math.sin(T * 1.8) * 1.5;
      g.translate(0, Math.sin(T * 1.2) * 1.6 - 2);                                  // floats a little above the floor, bobbing
      softGlow(g, 1, -28, 24 * (idleClock(pose) ? 1 + 0.12 * Math.sin(T * 2.2) : 1), 'rgba(170,210,255,.22)');
      if (idleClock(pose)) for (let i = 0; i < 4; i++) {                                    // mist curling off it
        const p = (T * 0.35 + i / 4) % 1;
        g.save(); g.globalAlpha *= (1 - p) * 0.45; ball(g, -6 + i * 4 + Math.sin(T + i) * 2, -6 - p * 22, 1.5 + p * 2.5, '#dbe9fa'); g.restore();
      }
      g.globalAlpha *= idleClock(pose) ? 0.8 + 0.1 * Math.sin(T * 3.1) : 0.86;              // fading in and out a little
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
      const flick = idleClock(pose) ? 0.7 + 0.3 * Math.sin(T * 5) : 1;
      ball(g, 3.3, -36.6, 0.7 * flick, '#9adfff'); ball(g, 7.3, -36.6, 0.7 * flick, '#9adfff');        // cold pinpoints
      const moan = idleClock(pose) ? 1 + 0.35 * Math.sin(T * 1.4) : 1;                    // the mouth stretches as it moans
      g.fillStyle = '#1a2a3a'; g.beginPath(); g.ellipse(5, -30.5, 1.7 / Math.sqrt(moan), 2.5 * moan, 0, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(60,90,130,.4)'; g.lineWidth = 0.6;                              // sorrowful brows
      g.beginPath(); g.moveTo(1, -41); g.lineTo(4, -40.4); g.moveTo(6, -40.4); g.lineTo(9, -41.2); g.stroke();
      g.strokeStyle = 'rgba(150,160,180,.7)'; g.lineWidth = 0.8;                            // a broken shackle on its wrist
      g.beginPath(); g.ellipse(13 + sway * 0.7, -21, 1.2, 1.8, 0.4, 0, TAU); g.stroke();
      for (let i = 1; i <= 2; i++) { g.beginPath(); g.ellipse(13 + sway * 0.7 - i * 1.6, -19 + i * 1.6, 0.6, 1, 0.8, 0, TAU); g.stroke(); }
      g.restore();
    },
  },

  bloat: {
    top: -42,
    custom(g, pose) {
      const T = idleClock(pose), r = 15 + (T ? Math.sin(T * 1.3) * 0.9 : pose.breathe * 0.8);   // swelling and sagging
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
      for (const [i, [x, y, s0]] of [[-8, -28, 2.6], [6, -31, 2], [-4, -12, 1.8], [10, -18, 2.2], [-11, -19, 1.5]].entries()) {
        const s = s0 * (T ? 1 + 0.12 * Math.sin(T * 2.6 + i * 1.3) : 1);                // pustules throbbing
        ball(g, x, y, s + 0.7, '#5e7a2a');
        const pus = g.createRadialGradient(x - s * 0.3, y - s * 0.3, 0.2, x, y, s);
        pus.addColorStop(0, '#fbffc0'); pus.addColorStop(1, '#b8d040');
        ball(g, x, y, s, pus); ball(g, x - s * 0.35, y - s * 0.35, s * 0.3, '#fff');
      }
      const roll = T ? Math.sin(T * 0.7) : 0;                                           // its eyes roll about, out of step
      for (const [k, ex] of [5, 10].entries()) {                                        // droopy eyes
        ball(g, ex, -27, 1.9, '#e8e8a0'); ball(g, ex + 0.3 + roll * (k ? -0.6 : 0.6), -26.6 + Math.abs(roll) * 0.3, 1, '#3a1a1a');
        g.strokeStyle = 'rgba(200,60,60,.5)'; g.lineWidth = 0.3; g.beginPath(); g.moveTo(ex - 1.6, -26.4); g.lineTo(ex - 0.6, -26.8); g.stroke();
        g.fillStyle = '#6e8a34'; g.beginPath(); g.arc(ex, -27, 2.1, Math.PI, TAU); g.fill();
      }
      g.fillStyle = '#3a1a1a'; g.beginPath(); g.arc(8, -21, 3.2, 0.15, Math.PI - 0.15); g.fill();   // gaping mouth
      limb(g, 9, -18.5, 9.4, -15.5, 1.2, 'rgba(190,230,90,.8)');                       // drool
      if (T) {
        const d = (T * 0.55) % 1; ball(g, 9.4, -15 + d * d * 14, 1.1 * (1 - d * 0.4), 'rgba(190,230,90,.8)');      // dripping
        for (let i = 0; i < 3; i++) {                                                   // and foul gas seeping from it
          const p = (T * 0.3 + i / 3) % 1;
          g.save(); g.globalAlpha *= (1 - p) * 0.4; ball(g, -6 + i * 5 + Math.sin(T * 1.4 + i) * 2, -36 - p * 14, 2 + p * 3, '#a8c860'); g.restore();
        }
      }
      shadedLimb(g, 12, -16, 17, -11, 3, '#7a983a');
      for (let i = 0; i < 3; i++) {                                                     // flies, buzzing round
        const a = (idleClock(pose) * (4 + i) || pose.breathe * 3) + i * 2.1;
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
      const T = idleClock(pose), swish = Math.sin(T * 2.2) * 2.5;
      const tail = () => { g.beginPath(); g.moveTo(-11, -7); g.quadraticCurveTo(-20, -6 + pose.walk + swish, -22 - swish * 0.4, -14 + swish); };
      tail(); g.stroke(); g.strokeStyle = '#d8a090'; g.lineWidth = 1.7; tail(); g.stroke();
      for (const [x, y] of [[-14, -6.6], [-17.5, -7.6], [-20.4, -10]]) limb(g, x, y - 0.8, x + 0.4, y + 0.8, 0.6, '#a86a5a');
      for (const x of [-6, 5]) { shadedLimb(g, x, -6, x + pose.walk * 0.4, -1, 2.6, '#5a4a3e'); ball(g, x + 1 + pose.walk * 0.4, -0.6, 1.3, '#e0a898'); }
      const puff = T ? Math.sin(T * 4.5) * 0.35 : pose.breathe * 0.3;                       // quick little breaths
      pose = { ...pose, breathe: puff / 0.3 };
      g.fillStyle = OUTLINE; g.beginPath(); g.ellipse(-1, -11, 12.8, 7.8 + pose.breathe * 0.3, 0, 0, TAU); g.fill();
      const body = g.createRadialGradient(-4, -15, 1, -1, -11, 12);
      body.addColorStop(0, '#a89888'); body.addColorStop(0.55, '#7a6a5a'); body.addColorStop(1, '#4e4236');
      g.fillStyle = body; g.beginPath(); g.ellipse(-1, -11, 12, 7 + pose.breathe * 0.3, 0, 0, TAU); g.fill();
      g.fillStyle = 'rgba(200,184,168,.55)'; g.beginPath(); g.ellipse(1, -7, 8, 2.6, 0, 0, TAU); g.fill();   // pale belly
      g.strokeStyle = 'rgba(60,48,38,.6)'; g.lineWidth = 0.8;                               // fur along the back
      for (let i = 0; i < 9; i++) { const x = -10 + i * 2.2, y = -16.5 + Math.abs(i - 4) * 0.45; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 1.6, y - 1.6); g.stroke(); }
      const head = g.createLinearGradient(8, -15, 18, -8);
      head.addColorStop(0, '#8a7a6a'); head.addColorStop(1, '#5a4c40');
      const sniff = T % 2.4 < 0.7 ? Math.sin(T * 30) * 0.5 : 0;                             // the nose twitches as it sniffs
      polygon(g, [[7, -16], [18.5, -10.5 + sniff], [17, -8.5], [7, -5.5]], head, OUTLINE);   // snout
      ball(g, 18.4, -10.2 + sniff, 1.5, '#e89a9a'); ball(g, 18, -10.6 + sniff, 0.5, '#fff');
      limb(g, 15.5, -7.8, 15.6, -6.4, 0.9, '#f4efe0');                                       // teeth
      g.strokeStyle = 'rgba(235,230,220,.6)'; g.lineWidth = 0.4;                             // whiskers
      for (const d of [-1.5, 0, 1.5]) { g.beginPath(); g.moveTo(16, -9.5 + sniff); g.lineTo(22, -10 + d * 1.4 + sniff * 2); g.stroke(); }
      const flick = T % 3.7 < 0.15 ? -1.2 : 0;                                              // the ear flicks
      ball(g, 6, -17 + flick, 3.6, OUTLINE); ball(g, 6, -17 + flick, 3.2, '#9a8a7a'); ball(g, 6.2, -16.8 + flick, 1.7, '#e8a8a8');   // ear
      polygon(g, [[4.6, -19.6 + flick], [5.6, -18.6 + flick], [4.2, -18.4 + flick]], '#7a6a5a');                        // with a notch bitten out
      ball(g, 11, -12.5, 2.2, 'rgba(255,58,58,.25)');
      ball(g, 11, -12.5, 1.5, '#ff3a3a'); ball(g, 10.6, -12.9, 0.45, '#fff');                // beady eye
      for (const x of [-4.4, 6.6]) for (const d of [-0.8, 0, 0.8]) limb(g, x + pose.walk * 0.4 + d + 1, -0.4, x + pose.walk * 0.4 + d + 1.6, 0.4, 0.4, '#3a2a2a');   // tiny claws
    },
  },

  sapper: {
    skin: '#9ac043', tunic: '#5a4a2a', sleeve: '#9ac043', legs: '#9ac043', boots: '#3a2a1a', top: -48,
    eyes: '#ffd35a', eyeSize: 1.5,
    back(g, pose) {                                                                  // satchel of bombs, its fuse fizzing
      ball(g, -9, -20, 6.2, OUTLINE); ball(g, -9, -20, 5.5, '#4a3a22'); ball(g, -11, -22, 1.6, 'rgba(255,255,255,.12)');
      limb(g, -9, -26, -9, -29, 1.4, '#c0a060');
      const f = idleClock(pose) ? 0.7 + 0.5 * Math.abs(Math.sin(idleClock(pose) * 13)) : 1;
      softGlow(g, -9, -30, 4 * f, 'rgba(255,200,80,.6)'); ball(g, -9, -30, 1.4 * f, '#ffd35a');
    },
    idle: { menace: 1.4, nod: 1.5 },
    torso(g) {
      for (const [x, y, r] of [[-3, -24, 1.8], [3, -19, 1.4]]) ball(g, x, y, r, 'rgba(20,20,20,.3)');   // soot smudges
      limb(g, -7, -16, 7, -16, 1.8, '#3a2a1a');
      for (const x of [-4, 0, 4]) { roundRectPath(g, x - 1.2, -17, 2.4, 3, 0.6); g.fillStyle = '#8a6a3a'; g.fill(); }   // tool loops
    },
    hat(g, pose) {
      const steel = g.createLinearGradient(-6, -48, 8, -40);
      steel.addColorStop(0, '#b8b8b8'); steel.addColorStop(1, '#5a5a5a');
      g.fillStyle = steel; g.beginPath(); g.arc(1, -40, 8.5, Math.PI, 0); g.fill();   // dented pot helmet
      g.strokeStyle = OUTLINE; g.lineWidth = 1; g.stroke();
      ball(g, 3, -45, 1.4, 'rgba(0,0,0,.25)'); ball(g, -3, -43.5, 1, 'rgba(0,0,0,.2)');   // dents
      ball(g, -2.5, -46, 1.2, 'rgba(255,255,255,.4)');
      for (const x of [-2.5, 3.5]) { ball(g, x, -41, 2, '#3a2a1a'); ball(g, x, -41, 1.4, '#ffd35a'); ball(g, x - 0.4, -41.4, 0.5, '#fff'); }   // goggles pushed up
      const T = idleClock(pose), twitch = (T % 3.1) < 0.15 ? -2 : 0;              // the ear flicks
      polygon(g, [[7, -39], [15, -43 + twitch], [7, -34]], '#9ac043', OUTLINE);
      polygon(g, [[7.6, -38.5], [12.5, -41.5 + twitch], [7.6, -35.5]], '#c88a8a');
    },
    weapon(g, pose) {
      limb(g, 0, 2, 2, -12, 2.6, OUTLINE); limb(g, 0, 2, 2, -12, 2, '#6b4a2a');
      polygon(g, [[-4, -12], [8, -14], [7, -11], [-3, -10]], '#9aa3aa', OUTLINE);  // pick
      limb(g, -3.4, -11.6, 7.4, -13.4, 0.5, '#e8eef2');
      bladeGlint(g, 7.6, -13.2, -3.6, -11, pose, 4.4);
    },
  },

  gravehook: {
    skin: '#d8d4c0', tunic: '#3a3a40', sleeve: '#d8d4c0', legs: '#d8d4c0', boots: null, limbWidth: 2.8, top: -50,
    idle: { loll: 0.05, sway: 1.3 },
    torso(g, pose) {                                                                 // tattered shroud and a swinging chain
      const sway = clothSway(pose, 1.1, 1.2);
      const pts = [[-7, -29], [7, -29], [9 + sway, -12]];
      for (let i = 0; i <= 6; i++) pts.push([9 + sway - i * 3, -12 + (i % 2 ? 3 : 0) + (i === 3 ? 1.5 : 0)]);
      const cloth = g.createLinearGradient(-7, -29, 9, -10);
      cloth.addColorStop(0, '#4a4a52'); cloth.addColorStop(1, '#24242a');
      polygon(g, pts, cloth, OUTLINE);
      g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 0.7; g.beginPath(); g.moveTo(-2, -26); g.lineTo(-3 + sway, -12); g.moveTo(4, -25); g.lineTo(5 + sway, -12); g.stroke();
      for (let i = 0; i <= 6; i++) {                                              // chain links
        const t = i / 6, x = -7 + t * 14, y = -27 + t * 12 + Math.sin(t * Math.PI) * 2;
        g.strokeStyle = i % 2 ? '#6a6a6a' : '#9a9a9a'; g.lineWidth = 0.7; g.beginPath(); g.ellipse(x, y, i % 2 ? 0.6 : 1.3, i % 2 ? 1.3 : 0.6, 0.7, 0, TAU); g.stroke();
      }
    },
    face(g, pose) {
      g.fillStyle = '#1a1a1a';
      g.beginPath(); g.ellipse(2.8, -37.5, 1.8, 2.3, 0, 0, TAU); g.fill();
      g.beginPath(); g.ellipse(6.6, -37.5, 1.8, 2.3, 0, 0, TAU); g.fill();
      const f = idleClock(pose) ? 0.7 + 0.3 * Math.sin(idleClock(pose) * 4.3) : 1;
      softGlow(g, 4.7, -37.5, 5, `rgba(154,255,208,${0.3 * f})`);
      ball(g, 2.8, -37.5, 0.7 * f, '#9affd0'); ball(g, 6.6, -37.5, 0.7 * f, '#9affd0');
      polygon(g, [[4.7, -35], [3.9, -33], [5.5, -33]], '#1a1a1a');
      g.strokeStyle = '#1a1a1a'; g.lineWidth = 0.7;
      for (let x = 1.5; x <= 7; x += 1.5) { g.beginPath(); g.moveTo(x, -31.5); g.lineTo(x, -30.2); g.stroke(); }
    },
    hat(g, pose) {
      const sway = clothSway(pose, 1.3, 0.8);
      g.fillStyle = '#2a2a30'; g.beginPath(); g.arc(1, -38, 9.6, Math.PI * 0.85, Math.PI * 2.1); g.fill();        // hood
      g.strokeStyle = OUTLINE; g.lineWidth = 1; g.stroke();
      polygon(g, [[-8, -33], [-10 + sway, -26], [-7, -29], [-6 + sway, -24], [-5, -31]], '#2a2a30');               // its ragged back
      g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = 1.2; g.beginPath(); g.arc(1, -38, 8.4, Math.PI * 1.05, Math.PI * 1.5); g.stroke();
    },
    weapon(g, pose) {
      limb(g, 0, 4, 0, -10, 1.4, '#8a8a8a');
      for (let y = 2; y > -10; y -= 2.4) { g.strokeStyle = '#6a6a6a'; g.lineWidth = 0.6; g.beginPath(); g.ellipse(0, y, 0.8, 1.2, 0, 0, TAU); g.stroke(); }
      g.strokeStyle = OUTLINE; g.lineWidth = 3.2; g.lineCap = 'round';
      g.beginPath(); g.arc(4, -12, 4.5, Math.PI, Math.PI * 2.4); g.stroke();
      g.strokeStyle = '#b8b8b8'; g.lineWidth = 2.4;
      g.beginPath(); g.arc(4, -12, 4.5, Math.PI, Math.PI * 2.4); g.stroke();                                               // the hook
      g.strokeStyle = '#eef2f4'; g.lineWidth = 0.6; g.beginPath(); g.arc(4, -12, 3.6, Math.PI * 1.2, Math.PI * 1.8); g.stroke();
      ball(g, 7.8, -9.8, 0.6, '#6a1a1a');                                          // old blood on the point
      bladeGlint(g, 0, -12, 8.4, -12, pose, 3.6);
    },
  },

  lurker: {
    top: -40,
    custom(g, pose) {
      const sway = Math.sin((idleClock(pose) || pose.breathe) * 1.6) * 1.4;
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
      const T = idleClock(pose);
      g.strokeStyle = 'rgba(20,50,40,.7)'; g.lineWidth = 0.7;                                // gills, fluttering
      for (let i = 0; i < 3; i++) { const o = T ? Math.sin(T * 5 + i) * 0.5 : 0; g.beginPath(); g.moveTo(-1 + i * 1.6, -27 + o); g.quadraticCurveTo(-2 + i * 1.6 - o, -24, -1 + i * 1.6, -21); g.stroke(); }
      softGlow(g, 6, -26, 5, 'rgba(232,255,138,.5)');
      ball(g, 6, -26, 2.2, '#e8ff8a'); g.fillStyle = '#1a1a1a'; g.beginPath(); g.ellipse(6.4, -26, 0.6, 1.8, 0, 0, TAU); g.fill();   // slit pupil
      ball(g, 5.4, -26.8, 0.5, '#fff');
      if (T && T % 4.2 < 0.25) { g.fillStyle = 'rgba(160,200,170,.85)'; g.beginPath(); g.ellipse(6, -26, 2.3, 2.3, 0, Math.PI * 0.5, Math.PI * 1.5); g.fill(); }   // a sideways blink of its inner lid
      if (T) for (let i = 0; i < 2; i++) { const d = (T * 0.45 + i * 0.5) % 1; ball(g, [-7, 9][i], -10 + d * 10, 0.7, `rgba(150,220,200,${0.8 * (1 - d)})`); }   // dripping wet
      g.fillStyle = '#1a3a30'; g.beginPath(); g.moveTo(2.5, -21.5); g.quadraticCurveTo(7, -18.5, 10.5, -22); g.quadraticCurveTo(7, -20, 2.5, -21.5); g.fill();
      for (const x of [4.5, 6.5, 8.5]) polygon(g, [[x - 0.6, -20.6], [x + 0.6, -20.6], [x, -19]], '#f0f0e0');   // needle teeth
      shadedLimb(g, 9, -18, 15, -12 + sway, 3.2, '#3a7a6a');                                 // grasping arm, its claws flexing
      const flex = T ? Math.sin(T * 2.7) * 0.8 : 0;
      for (const d of [-2, 0, 2]) { limb(g, 15, -12 + sway, 17.5 - flex * 0.5, -10 + d + sway + flex * 0.4, 1, '#1e3a30'); ball(g, 17.5 - flex * 0.5, -10 + d + sway + flex * 0.4, 0.4, '#d8e8d0'); }
    },
  },

  imp: {
    skin: '#e0502a', tunic: null, sleeve: '#e0502a', legs: '#c0401a', boots: null, top: -44, eyes: '#ffe08a', eyeSize: 1.4, limbWidth: 3.4,
    back(g, pose) {                                                                  // bat wings, beating slowly, and a tail
      const T = idleClock(pose), whip = Math.sin(T * 2.1) * 3;
      g.strokeStyle = OUTLINE; g.lineWidth = 2.4; g.lineCap = 'round';
      const tail = () => { g.beginPath(); g.moveTo(-3, -14); g.bezierCurveTo(-10, -12, -14 + whip, -4, -13 + whip, -18); };
      tail(); g.stroke(); g.strokeStyle = '#c0401a'; g.lineWidth = 1.5; tail(); g.stroke();
      polygon(g, [[-13 + whip, -21], [-15.5 + whip, -17], [-13 + whip, -18], [-10.5 + whip, -17]], '#3a1a10');
      const beat = Math.sin(T * 3.2) * 3;
      for (const s of [1, -1]) {
        polygon(g, [[-2, -28], [-2 - 14 * s, -40 - beat], [-2 - 11 * s, -30 - beat * 0.5], [-2 - 15 * s, -24 - beat * 0.3], [-4, -20]], s > 0 ? '#6a1e12' : '#8a2a1a', OUTLINE);
        limb(g, -2, -28, -2 - 14 * s, -40 - beat, 0.8, '#3a1008'); limb(g, -2 - 14 * s, -40 - beat, -2 - 11 * s, -30 - beat * 0.5, 0.6, '#3a1008');
      }
    },
    torso(g, pose) { softGlow(g, 0, -20, 7 * glowPulse(pose, 3.5), 'rgba(255,180,60,.5)'); ball(g, 0, -20, 1.4, '#ffd35a'); },
    idle: { menace: 1.6, sway: 1.8, nod: 1.5 },                                    // never quite still
    hat(g) {
      for (const [pts, tip] of [[[[-4, -43], [-7, -51], [-1, -45]], [-6.4, -50]], [[[5, -44], [7, -52], [8, -43]], [6.8, -51]]]) {
        polygon(g, pts, '#3a1a10', OUTLINE, 0.7);                                  // horns
        limb(g, pts[0][0] + 0.6, pts[0][1] - 1, tip[0], tip[1], 0.5, 'rgba(255,200,160,.35)');
      }
      ball(g, -2, -42, 1.6, 'rgba(255,255,255,.18)');
    },
    face(g, pose) {
      const T = idleClock(pose), grin = T ? 0.5 + 0.5 * Math.sin(T * 1.4) : 0.5;
      for (const ex of [3.2, 6.6]) { ball(g, ex, -37.5, 2.4, 'rgba(255,224,138,.3)'); ball(g, ex, -37.5, 1.4, '#ffe08a'); ball(g, ex + 0.2, -37.5, 0.5, '#8a1a08'); }
      limb(g, 1.8, -40.5, 4.4, -39.2, 0.9, '#6a1a08'); limb(g, 5.6, -39.2, 8.2, -40.5, 0.9, '#6a1a08');   // wicked brows
      g.fillStyle = '#3a0a04'; g.beginPath(); g.moveTo(2, -33.5); g.quadraticCurveTo(5, -30.5 - grin * 1.5, 8.6, -33.8); g.quadraticCurveTo(5, -32.5, 2, -33.5); g.fill();   // a sly grin
      polygon(g, [[3.4, -33], [4.2, -33], [3.8, -31.8]], '#fff'); polygon(g, [[6.4, -33.2], [7.2, -33.2], [6.8, -32]], '#fff');
      ball(g, 9, -35.8, 0.9, shadeHex('#e0502a', 0.8));
    },
    weapon(g, pose) {
      for (const d of [-2.5, 0, 2.5]) limb(g, 0, 0, 3 + d * 0.3, -4 + d, 1.1, '#2a1a10');                                  // claws
      const T = idleClock(pose);
      if (T) {                                                                     // a flame it plays with
        const f = 0.85 + 0.25 * Math.sin(T * 8);
        softGlow(g, 3, -8, 6 * f, 'rgba(255,160,40,.55)');
        polygon(g, [[1, -6], [5, -6], [3 + Math.sin(T * 6), -12 * f]], '#ff7a20');
        polygon(g, [[2, -6], [4, -6], [3 + Math.sin(T * 6) * 0.6, -9.5 * f]], '#ffd35a');
      }
    },
  },

  bat: {
    top: -40,
    custom(g, pose) {
      const T = idleClock(pose);
      const flap = T ? Math.sin(T * 9) * 6 : Math.sin(pose.breathe * 4) * 6, y = -24 + (T ? Math.sin(T * 9 + 1.2) * 1.6 : pose.breathe);   // hovers, rising on each beat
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
      for (const s of [-1, 1]) {                                                              // ears, swivelling
        const tw = T ? Math.sin(T * 3 + s) * 0.8 : 0;
        polygon(g, [[s * 3, y - 5], [s * 4.4 + tw, y - 12], [s * 0.5, y - 6]], '#5a3a4a', OUTLINE, 0.7);
        polygon(g, [[s * 2.8, y - 6], [s * 3.8 + tw * 0.8, y - 10], [s * 1.2, y - 6.4]], '#c88898');
      }
      softGlow(g, 2.3, y - 2, 4, 'rgba(255,60,60,.5)');
      ball(g, 1, y - 2, 1.2, '#ff3a3a'); ball(g, 3.6, y - 2, 1.2, '#ff3a3a');
      ball(g, 0.7, y - 2.4, 0.35, '#fff'); ball(g, 3.3, y - 2.4, 0.35, '#fff');
      ball(g, 2.3, y + 0.4, 0.8, '#c88898');                                                  // snout
      ball(g, 2, y + 0.2, 0.25, '#3a1a20'); ball(g, 2.6, y + 0.2, 0.25, '#3a1a20');
      const shriek = T && T % 2.9 < 0.35;                                                      // now and then it shrieks
      if (shriek) {
        g.fillStyle = '#3a0a14'; g.beginPath(); g.ellipse(2.3, y + 2.6, 1.6, 1.4, 0, 0, TAU); g.fill();
        g.strokeStyle = 'rgba(255,200,220,.5)'; g.lineWidth = 0.6;
        for (const r of [3, 5]) { g.beginPath(); g.arc(4, y + 2, r + (T % 2.9) * 6, -0.6, 0.6); g.stroke(); }
      }
      polygon(g, [[1.2, y + 1.8], [2, y + 1.8], [1.6, y + 4.2]], '#f6f2e6');                  // fangs
      polygon(g, [[2.8, y + 1.8], [3.6, y + 1.8], [3.2, y + 4.2]], '#f6f2e6');
      for (const s of [-1, 1]) limb(g, s * 1.6, y + 5.5, s * 2, y + 7.5, 0.8, '#2e1e26');    // tucked feet
    },
  },

  troll: {
    skin: '#6a7a5a', tunic: '#5a4a30', sleeve: '#6a7a5a', legs: '#5a6a4a', boots: null, build: 1.3, limbWidth: 5, top: -54, eyes: '#ffd35a', eyeSize: 1.3, eyeX: [2.6, 6.4], eyeY: -38.5,
    idle: { breath: 1.7, sway: 1.4, menace: 1.2, nod: 1.4 },
    torso(g) {
      for (const [x, y, r] of [[-5, -27, 2.4], [5, -20, 2], [-2, -18, 1.6]]) ball(g, x, y, r, 'rgba(80,120,50,.55)');   // patches of moss
      for (const [x, y] of [[-4, -25], [4, -22], [1, -27]]) { ball(g, x, y, 1.6, '#4a5a3a'); ball(g, x - 0.5, y - 0.5, 0.5, 'rgba(255,255,255,.3)'); }   // warts
      limb(g, -8, -16, 8, -16, 2.4, '#3a2a1a'); limb(g, -8, -16.6, 8, -16.6, 0.5, 'rgba(255,220,160,.25)');             // rope belt
      for (const x of [-5, -1, 3, 7]) limb(g, x, -17, x + 1, -15, 0.5, '#2a1a0a');
      ball(g, 6, -14, 1.4, '#e8e4d0'); ball(g, 6, -12, 1.2, '#e8e4d0');            // a string of bones
    },
    hat(g, pose) {
      const sway = clothSway(pose, 1.5, 1.2);
      for (const [i, x] of [-5, -1, 3].entries()) polygon(g, [[x, -44], [x + 3, -44], [x + 1 + sway * (0.6 + i * 0.2), -50]], '#3a3a2a');       // tufts
      polygon(g, [[-4, -38], [-12, -42 + sway * 0.4], [-5, -34]], '#5a6a4a', OUTLINE);                                    // a long pointed ear
      polygon(g, [[4, -36], [11, -34], [6, -32]], '#5a6a4a', OUTLINE);                                                    // big nose
      ball(g, 9, -34.6, 0.9, '#4a5a3a'); ball(g, 8.8, -34.9, 0.3, 'rgba(255,255,255,.4)');                                // with a wart
      ball(g, 7.4, -32.8, 0.5, '#2a3a1a');
    },
    face(g, pose) {
      ball(g, 2.6, -38.5, 2.2, 'rgba(255,211,90,.25)'); ball(g, 6.4, -38.5, 2.2, 'rgba(255,211,90,.25)');
      ball(g, 2.6, -38.5, 1.3, '#ffd35a'); ball(g, 6.4, -38.5, 1.3, '#ffd35a');
      ball(g, 2.8, -38.5, 0.5, '#3a2a08'); ball(g, 6.6, -38.5, 0.5, '#3a2a08');
      limb(g, 1, -40.6, 8, -40, 1.6, '#3a4a2a');                                    // a heavy brow
      limb(g, 2.4, -30.4, 9, -30.4, 1, '#2a3018');
      polygon(g, [[3, -30], [4.5, -30], [3.6, -27]], '#e8e4d0'); polygon(g, [[7, -30], [8.5, -30], [7.6, -27]], '#e8e4d0');
      const T = idleClock(pose);
      if (T) { const d = (T * 0.38) % 1; limb(g, 5.6, -30, 5.6, -30 + d * 4.5, 0.7, `rgba(200,220,180,${0.7 * (1 - d)})`); }   // drool
    },
    weapon(g) {
      limb(g, 0, 6, 3, -16, 4, OUTLINE); limb(g, 0, 6, 3, -16, 3.4, '#6b4a2a');
      limb(g, -0.6, 5, 2.2, -14, 0.7, 'rgba(255,220,170,.25)');
      ball(g, 3.4, -17, 5.6, OUTLINE);
      const head = g.createRadialGradient(1.8, -19, 0.5, 3.4, -17, 5);
      head.addColorStop(0, '#9a7a5a'); head.addColorStop(1, '#5a3a22');
      ball(g, 3.4, -17, 5, head);                                                                                     // a knotted club
      for (const [x, y] of [[1.5, -18.5], [5, -15], [4.5, -20]]) { ball(g, x, y, 1, '#4a2a14'); ball(g, x - 0.3, y - 0.3, 0.4, 'rgba(255,220,170,.3)'); }   // knots
      for (const [x, y, a] of [[7.5, -18, 0], [3, -22, -1.6], [7, -13.5, 0.7]]) { g.save(); g.translate(x, y); g.rotate(a); polygon(g, [[0, -0.6], [2.4, 0], [0, 0.6]], '#9aa3aa'); g.restore(); }   // and spikes
    },
  },

  zombie: {
    skin: '#8a9a7a', tunic: '#4a4a3e', sleeve: '#8a9a7a', legs: '#3a3a34', boots: null, top: -49, eyes: '#e8f0a0',
    idle: { loll: 0.12, sway: 2.2, breath: 0.4, menace: 2.2 },                     // the head hangs and rolls, the body sways
    torso(g, pose) {
      polygon(g, [[-7, -14], [-3, -12], [-6, -10]], '#4a4a3e');                                                           // torn hem
      polygon(g, [[2, -14], [5, -11], [6, -13.5]], '#4a4a3e');
      g.fillStyle = '#5a2a2a'; g.beginPath(); g.ellipse(-2, -21, 3, 3.6, 0, 0, TAU); g.fill();                             // a hole in the shirt
      for (let i = 0; i < 3; i++) limb(g, -4.2, -23 + i * 1.6, 0.2, -23 + i * 1.6, 0.8, '#d8d4b8');                         // and ribs through it
      limb(g, -4, -24, 2, -20, 1, '#6a2a2a'); limb(g, 3, -27, 6, -22, 1, '#6a2a2a');                                    // old wounds
      g.strokeStyle = '#2a2a1a'; g.lineWidth = 0.5;                                                                      // crude stitches
      for (let i = 0; i < 4; i++) { const x = 3.4 + i * 0.8, y = -26.4 + i * 1.3; g.beginPath(); g.moveTo(x - 0.7, y - 0.3); g.lineTo(x + 0.7, y + 0.3); g.stroke(); }
      const T = idleClock(pose);
      if (T) for (let i = 0; i < 2; i++) {                                                                               // flies drawn to it
        const a = T * (3.5 + i) + i * 2.6;
        ball(g, 1 + Math.cos(a) * 11, -42 + Math.sin(a * 1.6) * 4, 0.7, '#1a1a1a');
      }
    },
    hat(g) {
      g.lineCap = 'round';
      for (const x of [-4, 0, 4]) limb(g, x, -44, x - 2, -47, 1, '#4a3a2a');                                           // stringy hair
      limb(g, -6, -41, -9, -36, 0.9, '#4a3a2a');
      ball(g, -2, -42.5, 1.8, 'rgba(120,60,60,.4)');                                                                    // a bald, bruised patch
      ball(g, -1.4, -37.2, 1.6, shadeHex('#8a9a7a', 0.72));                                                             // a ragged ear
    },
    face(g, pose) {
      ball(g, 3.2, -37.5, 1.5, '#e8f0a0'); ball(g, 6.6, -37.5, 1, '#e8f0a0');
      const jaw = idleClock(pose) ? Math.max(0, Math.sin(idleClock(pose) * 1.3)) * 1.4 : 0;   // the jaw hangs and works
      polygon(g, [[2, -32], [8, -31], [7.4, -30.4 + jaw], [2.6, -31 + jaw]], '#3a1a1a');
      limb(g, 3.6, -31.6, 3.6, -30.8, 0.7, '#d8d4b0');
    },
    blink: false,
    weapon(g, pose) {                                                                                                 // grasping fingers, clutching at the air
      const T = idleClock(pose), grab = T ? Math.sin(T * 2.4) * 0.8 : 0;
      for (const d of [-2, 0, 2]) { limb(g, 0, 0, 3, -1 + d * 0.8, 1.4, '#7a8a6a'); limb(g, 3, -1 + d * 0.8, 4.4 - grab, -0.4 + d + grab, 1.2, '#7a8a6a'); ball(g, 4.4 - grab, -0.4 + d + grab, 0.5, '#3a3a2a'); }
    },
  },

  siren: {
    skin: '#9ad0d8', tunic: '#2a6a7a', sleeve: '#9ad0d8', robe: true, top: -56, eyes: '#e8ffff', eyeSize: 1.3,
    idle: { sway: 1.6, nod: 1.3 },
    torso(g, pose) {                                                                                                  // scales that shimmer
      const T = idleClock(pose);
      [[-6, -6], [-2, -10], [3, -6], [6, -12], [0, -18], [-5, -14], [4, -2]].forEach(([x, y], i) => {
        ball(g, x, y, 1.3, '#5ab8c8'); ball(g, x - 0.4, y - 0.4, 0.5, '#c8f8ff');
        if (T && Math.sin(T * 3 + i * 1.9) > 0.92) drawStar(g, x, y, 1.8, '#fff');
      });
      limb(g, -6, -27, 6, -27, 1.2, '#f0e0d0');                                                                        // a shell necklace
      for (const x of [-4, 0, 4]) polygon(g, [[x - 1, -26.6], [x + 1, -26.6], [x, -24.8]], '#f0d0c0');
      if (T) { const d = (T * 0.5) % 1; ball(g, -8, -10 + d * 10, 0.7, `rgba(150,220,255,${0.8 * (1 - d)})`); }      // water dripping off her
    },
    hat(g, pose) {
      g.lineCap = 'round';                                                                                                 // long weedy hair, drifting as if underwater
      [[-6, -3], [-3, -2], [0, -1]].forEach(([x, d], i) => {
        const drift = clothSway(pose, 0.9 + i * 0.25, 2);
        g.strokeStyle = '#1e6a5e'; g.lineWidth = 3.4; g.beginPath(); g.moveTo(x, -44); g.quadraticCurveTo(x - 6 + drift * 0.5, -34, x + d - 4 + drift, -20); g.stroke();
        g.strokeStyle = '#3aa08a'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x + 0.4, -44); g.quadraticCurveTo(x - 5.6 + drift * 0.5, -34, x + d - 3.6 + drift, -20); g.stroke();
      });
      polygon(g, [[-4, -46], [-1, -51], [2, -46]], '#f0e0d0'); ball(g, -1, -47, 1.2, '#e8ffff');                          // shell comb
    },
    weapon(g, pose) {
      softGlow(g, 2, -4, 7 * glowPulse(pose, 3.2), 'rgba(120,230,255,.7)');
      const ripple = (idleClock(pose) * 2) % 3;                                      // her song spreads in rings
      for (const d of [0, 3]) { g.strokeStyle = '#c8f8ff'; g.lineWidth = 1; g.beginPath(); g.arc(2, -4, 2 + d + ripple, -0.8, 0.8); g.stroke(); }
      const T = idleClock(pose);
      if (T) { const p = (T * 0.5) % 1; g.save(); g.globalAlpha *= Math.sin(p * Math.PI); drawNote(g, 8 + p * 6, -8 - p * 12, '#c8f8ff'); g.restore(); }
    },
  },

  golem: {
    top: -54,
    custom(g, pose) {
      const glow = 0.75 + 0.25 * Math.sin((idleClock(pose) * 1.8) || pose.breathe * 3);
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
      const look = idleClock(pose) ? Math.sin(idleClock(pose) * 0.5) * 0.8 : 0;               // its gaze drifts slowly
      for (const ex of [1.5, 5.8]) { softGlow(g, ex + look, -40, 4, `rgba(255,200,80,${0.6 * glow})`); ball(g, ex + look, -40, 1.3, '#ffe07a'); ball(g, ex + look - 0.3, -40.3, 0.4, '#fff'); }
      limb(g, 0, -38.2, 6.5, -38.4, 0.9, `rgba(255,140,40,${glow})`);                         // a glowing mouth crack
      rock([[13, -36], [19.5, -32], [21.5, -14], [14, -13.5]], 0.15, 0.5);                     // near fist
      for (const y of [-19, -16]) limb(g, 15, y, 20.5, y + 0.4, 0.7, 'rgba(0,0,0,.35)');      // knuckles
      softGlow(g, 17, -18, 4, `rgba(255,140,40,${0.7 * glow})`); ball(g, 17, -18, 1.6, '#ff9a30');
      if (idleClock(pose)) {
        const T = idleClock(pose);
        for (let i = 0; i < 3; i++) {                                                          // heat and smoke rising off it
          const p = (T * 0.4 + i / 3) % 1;
          g.save(); g.globalAlpha *= (1 - p) * 0.35; ball(g, -6 + i * 6 + Math.sin(T * 1.2 + i) * 2, -46 - p * 14, 1.5 + p * 3, '#6a5a58'); g.restore();
        }
        magicMotes(g, 0, -30, '#ffb040', pose, 3, 20);                                         // and sparks
        const fall = (T * 0.5) % 1;                                                             // grit trickling from its joints
        g.save(); g.globalAlpha *= 1 - fall; ball(g, -10, -14 + fall * 14, 0.6, '#7a5a4a'); ball(g, 12, -13 + ((fall + 0.4) % 1) * 13, 0.5, '#7a5a4a'); g.restore();
      }
      const drip = (idleClock(pose) * 0.7) % 1;
      if (idleClock(pose)) { ball(g, 18.5, -12 + drip * drip * 12, 0.9 * (1 - drip * 0.5), '#ff8a30'); ball(g, 18.5, -12, 0.7, '#ffb040'); }   // molten drips
      g.restore();
    },
  },
  spiderQueen: { top: -40, custom: (g, pose) => drawSpider(g, pose, '#7a2a9a', '#8a3aa8', true) },

  lich: {
    skin: '#d8d4c0', tunic: '#3a2a5a', sleeve: '#2e2248', robe: true, top: -60, blink: false,
    idle: { sway: 0.6, nod: 0.6 },
    torso(g, pose) {
      limb(g, -9.5, -2, 9.5, -2, 1.8, '#e0b33c');
      for (const x of [-7, -3, 1, 5]) polygon(g, [[x, -2], [x + 2, -2], [x + 1 + clothSway(pose, 1.3, 0.6), 1.2]], '#3a2a5a');   // a tattered hem
      g.fillStyle = 'rgba(20,10,30,.6)'; g.beginPath(); g.ellipse(0, -23, 4.6, 5, 0, 0, TAU); g.fill();               // an open chest
      for (let i = 0; i < 3; i++) limb(g, -4, -26 + i * 3, 4, -26 + i * 3, 1, 'rgba(216,212,192,.8)');
      limb(g, 0, -27, 0, -19, 1, '#d8d4c0');
      const T = idleClock(pose);
      if (T) {                                                                                                         // a soul flickering inside its ribs
        softGlow(g, 0, -23, 5 * glowPulse(pose, 3), 'rgba(192,138,255,.5)');
        for (let i = 0; i < 3; i++) {                                                                                  // and wisps circling it
          const a = T * 1.3 + i * TAU / 3;
          ball(g, Math.cos(a) * 13, -24 + Math.sin(a) * 4, 1, `rgba(200,160,255,${0.4 + 0.3 * Math.sin(a)})`);
        }
      }
      ball(g, -6, -16, 1.6, '#e8e4d0'); ball(g, -6.6, -16.4, 0.4, '#1a1a1a'); ball(g, -5.4, -16.4, 0.4, '#1a1a1a');   // a skull at its belt
    },
    face(g, pose) {
      g.fillStyle = '#1a1a1a';
      g.beginPath(); g.ellipse(2.8, -37.5, 1.9, 2.4, 0, 0, TAU); g.fill();
      g.beginPath(); g.ellipse(6.6, -37.5, 1.9, 2.4, 0, 0, TAU); g.fill();
      const flare = idleClock(pose) ? 0.8 + 0.35 * Math.sin(idleClock(pose) * 2.6) : 1;   // the soul-lights in its sockets flicker
      softGlow(g, 4.7, -37.5, 5 * flare, 'rgba(192,138,255,.35)');
      ball(g, 2.8, -37.5, 0.9 * flare, '#c08aff'); ball(g, 6.6, -37.5, 0.9 * flare, '#c08aff');
      g.strokeStyle = '#1a1a1a'; g.lineWidth = 0.8;
      for (let x = 1; x <= 7; x += 1.5) { g.beginPath(); g.moveTo(x, -31.5); g.lineTo(x, -30); g.stroke(); }
    },
    hat(g, pose) {
      g.fillStyle = '#e0b33c';
      g.fillRect(-7, -46, 16, 3);
      for (const x of [-6, -1.5, 3, 7.5]) polygon(g, [[x - 1.6, -46], [x + 1.6, -46], [x, -52]], '#e0b33c', OUTLINE, 0.5);
      limb(g, -7, -45.6, 9, -45.6, 0.5, '#fff0a0');
      ball(g, 1, -44.5, 1.2, '#c08aff'); ball(g, 0.7, -44.8, 0.4, '#fff');
      const T = idleClock(pose);
      if (T && Math.sin(T * 1.7) > 0.95) drawStar(g, 1, -44.5, 2.6, '#fff');                                         // the gem catches the light
      g.strokeStyle = 'rgba(60,50,40,.5)'; g.lineWidth = 0.5; g.beginPath(); g.moveTo(5, -42); g.lineTo(6, -40); g.lineTo(5.4, -39); g.stroke();   // a crack
    },
    weapon(g, pose) {
      limb(g, 0, 12, 1, -26, 3, OUTLINE); limb(g, 0, 12, 1, -26, 2.4, '#2a1a2a');
      for (const y of [-10, 0]) ball(g, 0.5, y, 1.1, '#d8d4c0');                     // bone knobs
      softGlow(g, 1, -29, 9 * glowPulse(pose, 2), 'rgba(192,138,255,.8)');
      ball(g, 1, -29, 3, '#e8d8ff'); ball(g, 0.2, -29.8, 1, '#fff');
      magicMotes(g, 1, -31, '#c08aff', pose, 4, 16);
    },
  },

  emberKing: {
    skin: '#4a3430', tunic: '#2e2220', sleeve: '#4a3430', legs: '#3a2a26', boots: '#1e1412', build: 1.6, top: -64, eyes: '#ffb020', eyeSize: 1.5,
    idle: { breath: 1.5, menace: 1.2, ready: 0.08 },
    back(g, pose) { drawCape(g, pose, '#5a1a10', -18, '#ff8a30'); },
    torso(g, pose) {
      const pulse = glowPulse(pose, 2.2);
      softGlow(g, 0, -21, 10 * pulse, 'rgba(255,120,40,.55)');
      g.lineCap = 'round';
      const cracks = () => { g.beginPath(); g.moveTo(-6, -27); g.lineTo(-2, -21); g.lineTo(-5, -15); g.moveTo(5, -28); g.lineTo(2, -22); g.lineTo(6, -16); g.moveTo(-2, -21); g.lineTo(2, -22); g.stroke(); };
      g.strokeStyle = 'rgba(255,120,40,.4)'; g.lineWidth = 3; cracks();             // molten cracks, glowing
      g.strokeStyle = '#ff8a30'; g.lineWidth = 1.4; cracks();
      g.strokeStyle = '#fff0a0'; g.lineWidth = 0.5; cracks();
      ball(g, 0, -21, 2.6 * pulse, '#ffd35a'); ball(g, -0.6, -21.6, 0.9, '#fff');
      for (const [x, y] of [[-8, -28], [8, -28]]) { ball(g, x, y, 2.6, '#3a2420'); ball(g, x, y, 1.2, '#ff7a20'); }    // pauldrons with ember studs
      const T = idleClock(pose);
      if (T) for (let i = 0; i < 3; i++) {                                                                             // embers falling from the cracks
        const p = (T * 0.7 + i / 3) % 1, x = [-5, 2, 6][i] + Math.sin(T * 3 + i) * 1.5;
        g.save(); g.globalAlpha *= 1 - p; ball(g, x, -16 + p * 16, 0.8, '#ffb040'); g.restore();
      }
    },
    hat(g, pose) {                                                                  // a crown of flame, flickering
      const T = idleClock(pose);
      softGlow(g, 1, -50, 14 * glowPulse(pose, 3), 'rgba(255,140,40,.6)');
      g.fillStyle = '#e0b33c'; g.fillRect(-7, -47, 16, 3);
      limb(g, -7, -46.6, 9, -46.6, 0.6, '#fff0a0');
      [[-6, 7], [-1.5, 10], [3, 8], [7.5, 6]].forEach(([x, h], i) => {
        const lick = T ? Math.sin(T * 7 + i * 1.9) * 1.6 : 0, lean = T ? Math.sin(T * 4.3 + i) * 0.9 : 0;
        polygon(g, [[x - 2, -47], [x + 2, -47], [x + lean, -47 - h - lick]], '#ff7a20');
        polygon(g, [[x - 1, -47], [x + 1, -47], [x + lean * 0.7, -47 - (h + lick) * 0.6]], '#ffd35a');
      });
      magicMotes(g, 1, -55, '#ffb040', pose, 4, 14);
    },
    weapon(g, pose) {                                                               // a molten maul
      limb(g, 0, 6, 2, -18, 3.2, OUTLINE); limb(g, 0, 6, 2, -18, 2.6, '#2a1a14');
      polygon(g, [[-3, -18], [8, -21], [9, -13], [-2, -11]], '#5a3a30', OUTLINE);
      g.strokeStyle = '#ff8a30'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, -17); g.lineTo(3, -15); g.lineTo(2, -13); g.moveTo(5, -19); g.lineTo(6, -16); g.stroke();
      softGlow(g, 3, -16, 8 * glowPulse(pose, 2.6), 'rgba(255,120,40,.7)');
      const T = idleClock(pose);
      if (T) { const d = (T * 0.6) % 1; ball(g, 4, -11 + d * d * 14, 1 * (1 - d * 0.5), '#ff8a30'); }              // molten drips off the maul
    },
  },

  necromancer: {
    skin: '#c8c8b8', tunic: '#2a2234', sleeve: '#1e1828', robe: true, top: -50, lid: '#a8a898', lidAfterHat: true, eyeX: [3, 6], eyeY: -37, eyeSize: 0.6,
    idle: { sway: 0.8 },
    torso(g, pose) {
      limb(g, -9.5, -2, 9.5, -2, 1.8, '#7a4ab8');
      const glow = idleClock(pose) ? 0.35 + 0.35 * Math.sin(idleClock(pose) * 2) : 0.5;                               // runes on the robe, glowing in turn
      g.strokeStyle = `rgba(140,255,140,${glow})`; g.lineWidth = 0.7;
      for (const [x, y] of [[-5, -8], [0, -6], [5, -8]]) { g.beginPath(); g.moveTo(x - 1, y - 1.5); g.lineTo(x + 1, y + 1.5); g.moveTo(x + 1, y - 1.5); g.lineTo(x - 1, y); g.stroke(); }
      limb(g, -7, -17, 7, -17, 1.4, '#3a2a2a');
      ball(g, 0, -17, 1.8, '#e8e4d0'); ball(g, -0.6, -17.4, 0.45, '#1a1a1a'); ball(g, 0.6, -17.4, 0.45, '#1a1a1a');     // skull clasp
      limb(g, 3, -16, 3.6, -11, 0.7, '#8a8a7a'); ball(g, 3.7, -10.5, 1, '#e8e4d0');                                     // a hanging finger bone
    },
    hat(g, pose) {
      const sway = clothSway(pose, 1.2, 0.8);
      g.beginPath(); g.arc(1, -38, 9.8, Math.PI * 0.75, Math.PI * 2.15); g.lineTo(-8 + sway, -28); g.closePath();
      const hood = g.createLinearGradient(-8, -48, 10, -30);
      hood.addColorStop(0, '#3a3048'); hood.addColorStop(1, '#141018');
      g.fillStyle = hood; g.fill(); g.strokeStyle = OUTLINE; g.lineWidth = 1; g.stroke();
      g.fillStyle = '#c8c8b8'; g.beginPath(); g.ellipse(4, -36, 4.6, 5.4, 0, 0, TAU); g.fill();
      g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(4, -39.5, 4.6, 2.2, 0, 0, TAU); g.fill();               // the hood's shadow on its face
      limb(g, 2, -32.4, 6.4, -32.4, 0.7, '#5a5a4a');                                                                    // a thin mouth
      ball(g, 3.6, -34.6, 0.5, '#8a8a7a');
      const f = idleClock(pose) ? 0.75 + 0.25 * Math.sin(idleClock(pose) * 3.4) : 1;
      softGlow(g, 4.5, -37, 4, `rgba(140,255,140,${0.4 * f})`);
      ball(g, 3, -37, 1 * f, '#8aff8a'); ball(g, 6, -37, 1 * f, '#8aff8a');
    },
    face() {},
    weapon(g, pose) {
      limb(g, 0, 12, 1, -24, 3, OUTLINE); limb(g, 0, 12, 1, -24, 2.4, '#3a2a2a');
      softGlow(g, 1, -27, 8 * glowPulse(pose, 2.2), 'rgba(140,255,140,.6)');
      magicMotes(g, 1, -30, '#8aff8a', pose, 3, 12);
      ball(g, 1, -27, 3.6, '#e8e4d0'); ball(g, -0.3, -27.5, 0.9, '#1a1a1a'); ball(g, 2.3, -27.5, 0.9, '#1a1a1a');
    },
  },
};

/* ---- How each figure moves when it acts ----
 *   strike  'slash' (the default: raise the weapon high behind and bring it down) or 'thrust' (draw back, then stab or punch)
 *   bow     its weapon is a bow: held upright, drawn and loosed when it shoots
 *   magic   the colour its spells glow (casters only); focus: where on the weapon the glow gathers, in the hand's frame
 */
const ANIM_STYLES = {
  rogue: { strike: 'thrust' }, goblin: { strike: 'thrust' }, zombie: { strike: 'thrust' },
  monk: { strike: 'thrust', magic: '#ffd890' }, bard: { strike: 'thrust', magic: '#ff9ad8' },
  imp: { strike: 'thrust', magic: '#ff8a3c' }, siren: { strike: 'thrust', magic: '#8ae8ff', focus: [2, -4] },
  ranger: { bow: true }, archer: { bow: true },
  mage: { magic: '#ffa040', focus: [1, -28] }, druid: { magic: '#9aff7a', focus: [1, -27] },
  shaman: { magic: '#ffe060', focus: [1, -25] }, necromancer: { magic: '#8aff8a', focus: [1, -27] },
  lich: { magic: '#c08aff', focus: [1, -29] }, cleric: { magic: '#ffe9a0', focus: [4.6, -13.5] },
  paladin: { magic: '#ffe9a0' }, emberKing: { magic: '#ff7a30', focus: [3, -16] },
  ghost: { magic: '#bfe0ff' }, golem: { magic: '#ff7a30' }, spiderQueen: { magic: '#c08aff' }, bloat: { magic: '#b0e05a' },
};
for (const [type, style] of Object.entries(ANIM_STYLES)) if (LOOKS[type]) Object.assign(LOOKS[type], style);

const easeInOut = t => t * t * (3 - 2 * t);
const easeOut = t => 1 - (1 - t) ** 3;
const mix = (a, b, t) => a + (b - a) * t;
const ARM_REST = Math.atan2(FIGURE.handDrop, 1);              // the weapon arm's direction from the shoulder at rest
const WIND = { slash: 0.36, thrust: 0.4 };                    // how much of a strike is the wind-up
const STRIKE_POSE = {                                         // arm angle (negative raises it forward), push along the shoulder, lean
  slash: { wind: { arm: -3.3, dx: -1, lean: -0.12, far: [4, -4] }, hit: { arm: -0.85, dx: 2, lean: 0.18, far: [-3, 1] } },
  thrust: { wind: { arm: 0.55, dx: -2.5, lean: -0.08, far: [3, -2] }, hit: { arm: -1.45, dx: 3.5, lean: 0.16, far: [-3, 1] } },
};

/**
 * Where a humanoid's limbs go for what it is doing (drawFigure follows this). pose.action is
 *   strike   swing 0..1: wind up, then the blow lands at 1      recover  swing 1..0: follow through and settle
 *   cast     arms raised, the focus glowing (pose.cast 0..1)   hurl     a spell flung at the target
 *   shoot    a bow drawn (pose.draw 0..1)                       loose    the arrow away, bow arm still out
 * plus walking (pose.walk, pose.stride), a flinch (pose.hurt 1..0) and falling (pose.dying 0..1) on top.
 * No action with swing > 0 (screens outside battle) just raises the weapon arm, as it always did.
 */
function figureMotion(look, pose) {
  // elbow: how bent the weapon arm is (0 straight, 1 sharply); crouch: knees bending under the body; shout: mouth open, 0..1
  const m = { arm: 0, armDx: 0, lean: 0, far: [0, 0], step: [0, 0], lift: [0, 0], bob: 0, nod: 0, shut: false, smear: null, upright: false, aim: 0, glow: 0, elbow: 0.25, crouch: 0, shout: 0, wince: 0 };
  const act = pose.action, s = pose.swing || 0, style = look.strike === 'thrust' ? 'thrust' : 'slash';

  if (pose.walk) {                                            // arms swing against the legs, feet lift as they come through
    m.arm += pose.walk * 0.075; m.far[0] += pose.walk * 0.8; m.lean += 0.05;
    if (pose.stride != null) {
      const c = Math.cos(pose.stride);
      m.lift = [Math.max(0, -c) * 2.4, Math.max(0, c) * 2.4];
      m.bob = -Math.abs(c) * 1.2;
    }
  }

  if (!act) m.arm -= s * 1.1;
  else if (act === 'strike' || act === 'recover') {
    const { wind, hit } = STRIKE_POSE[style], cut = WIND[style];
    let from = wind, to = hit, t;
    if (act === 'strike' && s < cut) {                        // coil: elbow cocked, knees sinking
      from = { arm: 0, dx: 0, lean: 0, far: [0, 0] }; to = wind; t = easeInOut(s / cut);
      m.elbow = mix(0.25, 1, t); m.crouch = 0.7 * t; m.shout = 0.25 * t;
    } else if (act === 'strike') {                            // the blow: arm snaps straight, a shout, a lunge
      t = easeOut((s - cut) / (1 - cut)); m.step = [-1.5 * t, 3 * t];
      m.elbow = mix(1, 0, t); m.crouch = mix(0.7, 0.45, t); m.shout = t;
    } else {
      from = hit; to = { arm: 0, dx: 0, lean: 0, far: [0, 0] }; t = easeInOut(1 - s); m.step = [-1.5 * s, 3 * s];
      m.elbow = mix(0, 0.25, t); m.crouch = 0.45 * s; m.shout = s;
    }
    m.arm += mix(from.arm, to.arm, t); m.armDx += mix(from.dx, to.dx, t); m.lean += mix(from.lean, to.lean, t);
    m.far[0] += mix(from.far[0], to.far[0], t); m.far[1] += mix(from.far[1], to.far[1], t);
    if (act === 'recover' && style === 'slash') m.arm += 0.75 * Math.sin((1 - s) * Math.PI);   // the blade carries on down before it comes back
    const fresh = act === 'strike' ? (s > cut ? 1 : 0) : clamp(1 - (1 - s) / 0.45, 0, 1);       // how bright the blur of the blow is
    if (fresh > 0) m.smear = { style, from: style === 'slash' ? Math.max(wind.arm, m.arm - 2.2) : m.arm, to: m.arm, alpha: fresh };
  } else if (act === 'cast') {
    const c = pose.cast || 0, T = pose.castT || 0;
    m.arm += -2.45 * c + Math.sin(T * 31) * 0.035 * c;       // focus held high, trembling with the power
    m.lean -= 0.07 * c; m.far[0] += 5 * c; m.far[1] -= 11 * c; m.nod -= 0.12 * c;
    m.glow = c * (1 + Math.max(0, pose.draw || 0) * 0.6);
    m.elbow = mix(0.25, 0.1, c); m.crouch = 0.2 * c; m.shout = 0.35 * c;
  } else if (act === 'hurl') {
    m.arm += -1.55; m.armDx += 2.5; m.lean += 0.1; m.far[0] -= 3; m.step = [-1, 2]; m.glow = 0.6;
    m.elbow = 0; m.crouch = 0.4; m.shout = 0.8;
  } else if (act === 'shoot' || act === 'loose') {
    m.aim = act === 'shoot' ? easeInOut(Math.min(1, (pose.draw || 0) * 2)) : 1;
    m.arm += -(ARM_REST - 0.05) * m.aim; m.upright = look.bow; m.lean -= 0.04 * m.aim;
    m.elbow = mix(0.25, 0, m.aim); m.crouch = 0.3 * m.aim;    // bow arm locked straight, knees soft
    if (act === 'loose') { m.far[0] -= 4; m.far[1] -= 2; m.aim = 0; }   // the drawing hand flies back on release
  }

  if (pose.hurt > 0) {                                        // a flinch: head snaps back, eyes squeezed shut, arms thrown out
    const k = easeInOut(Math.min(1, pose.hurt));
    m.nod -= 0.3 * k; m.arm += 0.55 * k; m.far[0] -= 4 * k; m.far[1] -= 5 * k; m.lean -= 0.1 * k; m.shut = m.shut || k > 0.25;
    m.elbow = Math.max(m.elbow, 0.7 * k); m.crouch = Math.max(m.crouch, 0.35 * k); m.shout = Math.max(m.shout, 0.7 * k); m.wince = k;
  }
  if (pose.weary && !act && !pose.walk) { m.lean += 0.07; m.nod += 0.09; m.crouch += 0.3; m.arm += 0.12; m.wince = Math.max(m.wince, 0.4); }   // badly hurt: hunched and panting
  if (pose.dying > 0) { const f = pose.dying; m.nod -= 0.2 * f; m.arm += 0.8 * f; m.far[0] -= 3 * f; m.far[1] -= 6 * f; m.shut = true; m.crouch += 0.8 * f; m.elbow = mix(m.elbow, 0.6, f); m.shout = Math.max(m.shout * (1 - f), 0.5 * f); }
  return m;
}

/** The blur of a blow, drawn from the shoulder: a fading arc for a swing, streaks behind the hand for a thrust. */
function drawSmear(g, smear, reach) {
  g.save();
  if (smear.style === 'slash') {
    const a0 = ARM_REST + smear.from, a1 = ARM_REST + smear.to;
    if (a1 - a0 > 0.15) {
      g.beginPath(); g.arc(0, 0, reach, a0, a1); g.arc(0, 0, reach * 0.45, a1, a0, true); g.closePath();
      const grad = g.createRadialGradient(0, 0, reach * 0.45, 0, 0, reach);
      grad.addColorStop(0, 'rgba(255,255,255,0)'); grad.addColorStop(1, `rgba(255,255,255,${0.45 * smear.alpha})`);
      g.fillStyle = grad; g.fill();
      g.strokeStyle = `rgba(255,255,255,${0.75 * smear.alpha})`; g.lineWidth = 1.4; g.lineCap = 'round';
      g.beginPath(); g.arc(0, 0, reach, a0 + (a1 - a0) * 0.35, a1); g.stroke();
    }
  } else {
    const a = ARM_REST + smear.to, ux = Math.cos(a), uy = Math.sin(a), hx = ux * reach * 0.6, hy = uy * reach * 0.6;
    g.strokeStyle = `rgba(255,255,255,${0.6 * smear.alpha})`; g.lineWidth = 0.9; g.lineCap = 'round';
    for (const o of [-3, 0, 3]) {
      const len = o ? 8 : 12;
      g.beginPath(); g.moveTo(hx - uy * o - ux * 3, hy + ux * o - uy * 3); g.lineTo(hx - uy * o - ux * len, hy + ux * o - uy * len); g.stroke();
    }
  }
  g.restore();
}

/** A gathering glow and motes circling a caster's focus. */
function drawSpellGlow(g, x, y, color, amount, T) {
  if (!(amount > 0)) return;
  softGlow(g, x, y, (9 + 2.5 * Math.sin(T * 11)) * amount, `${color}cc`);
  ball(g, x, y, 1.6 * amount, '#ffffff');
  for (let i = 0; i < 3; i++) {
    const a = T * 7 + i * TAU / 3, r = 6.5 * amount;
    ball(g, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.6, 0.9, color);
  }
}

/** Spiders: eight jointed legs, a hairy bulbous abdomen, a cluster of eyes and fangs; the queen wears a crown. */
function drawSpider(g, pose, abdomenColor, headColor, queen) {
  g.save(); g.scale(1.35, 1.35);
  g.lineCap = 'round'; g.lineJoin = 'round';
  const legW = queen ? 2.6 : 2.2;
  for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
    const T = idleClock(pose), twitch = T ? Math.max(0, Math.sin(T * 2.3 + i * 1.7 + side)) ** 6 * -2 : 0;   // legs twitch now and then
    const lift = (i % 2 ? pose.walk : -pose.walk) * 0.5 + twitch;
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
  // Abdomen, rising and falling as it breathes, with a silk thread trailing from it.
  const T = idleClock(pose), heave = T ? Math.sin(T * 1.8) * 0.5 : 0;
  if (T) { g.strokeStyle = 'rgba(230,230,240,.45)'; g.lineWidth = 0.4; g.beginPath(); g.moveTo(-15, -12); g.quadraticCurveTo(-18 + Math.sin(T * 1.1) * 2, -6, -16 + Math.sin(T * 0.9) * 3, 0); g.stroke(); }
  g.save(); g.translate(-6, -13); g.scale(1 + heave * 0.03, 1 + heave * 0.05); g.translate(6, 13);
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
  g.restore();
  // Head.
  g.fillStyle = OUTLINE; g.beginPath(); g.ellipse(5, -11, 6.2, 5.2, 0, 0, TAU); g.fill();
  const hd = g.createRadialGradient(3.5, -13, 0.5, 5, -11, 6);
  hd.addColorStop(0, lightHex(headColor, 0.3)); hd.addColorStop(1, shadeHex(headColor, 0.6));
  g.fillStyle = hd; g.beginPath(); g.ellipse(5, -11, 5.6, 4.6, 0, 0, TAU); g.fill();
  softGlow(g, 7.5, -12.5, 5, `rgba(255,60,60,${T ? 0.25 + 0.15 * Math.sin(T * 2.6) : 0.3})`);
  [[7, -13, 1.1], [9, -11.5, 1.1], [6.5, -10.5, 0.9], [5, -13.6, 0.7], [8.4, -14, 0.7]].forEach(([x, y, r], i) => {   // eye cluster, glinting in turn
    ball(g, x, y, r, '#ff3a3a'); ball(g, x - r * 0.35, y - r * 0.35, r * 0.35, '#fff');
    if (T && Math.sin(T * 1.9 + i * 1.3) > 0.97) drawStar(g, x - r * 0.3, y - r * 0.3, 1.6, '#fff');
  });
  g.strokeStyle = 'rgba(30,15,40,.6)'; g.lineWidth = 0.4;                                            // bristles on the head
  for (const [x, y] of [[2, -15], [4, -15.6], [1, -13]]) { g.beginPath(); g.moveTo(x, y); g.lineTo(x - 0.6, y - 1.2); g.stroke(); }
  const click = T ? Math.max(0, Math.sin(T * 7)) * (T % 2.6 < 1 ? 0.8 : 0) : 0;                      // mandibles clicking now and then
  for (const d of [0, 2]) {                                                                          // fangs
    const o = (d ? 1 : -1) * click;
    limb(g, 8.5 + d * 0.4, -8.2, 9 + d * 0.5 + o, -5.4, 1.6, shadeHex(headColor, 0.5));
    limb(g, 9 + d * 0.5 + o, -5.4, 8.2 + d * 0.5 + o, -4, 1, '#e8e4d0');
  }
  if (T) { const d = (T * 0.4) % 1; ball(g, 8.8, -4 + d * 4, 0.6, `rgba(150,255,120,${0.8 * (1 - d)})`); }   // a bead of venom
  if (queen) {                                                                                       // crown
    for (const x of [1, 4, 7]) polygon(g, [[x - 1.5, -15], [x + 1.5, -15], [x, -20.5]], '#e0b33c', OUTLINE, 0.6);
    limb(g, -0.5, -15, 8.5, -15, 1.4, '#e0b33c');
    ball(g, 4, -16.6, 0.9, '#5ad8ff'); ball(g, 3.7, -16.9, 0.3, '#fff');
    if (T && Math.sin(T * 1.5) > 0.94) drawStar(g, 4, -16.6, 2.2, '#fff');                          // the jewel sparkles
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

/**
 * A two-part limb bending at a joint (a → b → c: hip, knee, ankle or shoulder, elbow, hand). Both outlines
 * go down before either fill, so the joint reads as one smooth piece; the lower part tapers a little and
 * the inside of the joint gets a soft crease. Skeletons get bare bones with a knob at the joint.
 */
function jointedLimb(g, a, b, c, width, color, dim = 1, bony = false, taper = 0.86) {
  const col = dim === 1 ? color : shadeHex(color, dim), w2 = width * taper;
  if (bony) {
    limb(g, ...a, ...b, width, col); limb(g, ...b, ...c, w2, col);
    ball(g, ...b, width * 0.72, col); ball(g, ...b, width * 0.3, 'rgba(60,50,40,.35)');
    return;
  }
  limb(g, ...a, ...b, width + 1.4, OUTLINE); limb(g, ...b, ...c, w2 + 1.4, OUTLINE);
  limb(g, ...a, ...b, width, col); limb(g, ...b, ...c, w2, col);
  const alpha = g.globalAlpha;
  g.globalAlpha = alpha * 0.55 * dim;
  for (const [p, q, w] of [[a, b, width], [b, c, w2]]) {                   // lit edge toward the upper left
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, nx = -(q[1] - p[1]) / len, ny = (q[0] - p[0]) / len;
    const off = w * 0.24 * (nx > 0 ? -1 : 1);
    limb(g, p[0] + nx * off, p[1] + ny * off, q[0] + nx * off, q[1] + ny * off, Math.max(0.6, w * 0.3), lightHex(color, 0.35));
  }
  g.globalAlpha = alpha * 0.22;
  ball(g, b[0], b[1], width * 0.32, '#000');                              // crease in the joint
  g.globalAlpha = alpha;
}

/** Where a joint sits: partway from a to c, pushed out sideways by `bend` (positive bends to the left of a → c). */
function jointAt(a, c, bend, along = 0.5) {
  const dx = c[0] - a[0], dy = c[1] - a[1], len = Math.hypot(dx, dy) || 1;
  return [a[0] + dx * along - (dy / len) * bend, a[1] + dy * along + (dx / len) * bend];
}

/** A hand: a ball with a little shading. */
function drawHand(g, x, y, r, skin, dim = 1) {
  ball(g, x, y, r + 0.6, OUTLINE);
  const grad = g.createRadialGradient(x - r * 0.35, y - r * 0.35, 0.2, x, y, r);
  grad.addColorStop(0, dim === 1 ? lightHex(skin, 0.2) : shadeHex(skin, dim));
  grad.addColorStop(1, shadeHex(skin, 0.8 * dim));
  ball(g, x, y, r, grad);
}

/**
 * Idle life. A pose with `t` (seconds) is alive: figures breathe, blink, shift their weight, look
 * about and fidget with their weapons, capes and robes sway, and magic glows pulse. `seed` keeps a
 * crowd from moving in step. A pose without `t` (the dungeon view's pre-drawn sprites) stays still.
 */
const idleClock = pose => (pose && pose.t != null ? pose.t + (pose.seed || 0) * 1.37 : 0);

/** A living pose for a figure standing about. */
function idlePose(now, seed = 0, extra = null) {
  return { walk: 0, swing: 0, breathe: Math.sin(now / 420 + seed) * 0.7, t: now / 1000, seed, ...extra };
}

/** Eyes shut for about a seventh of a second every three to five seconds, now and then twice. */
function blinking(T, seed) {
  const period = 3.2 + ((Math.abs(seed) * 7.31) % 1.8), phase = (T % period) / period;
  return phase < 0.035 || (Math.abs(seed) % 3 < 1 && phase > 0.07 && phase < 0.1);
}

/** A glint that runs along a blade (x1,y1 → x2,y2) every few seconds. */
function bladeGlint(g, x1, y1, x2, y2, pose, every = 3.4) {
  const T = idleClock(pose); if (!T) return;
  const p = (T % every) / 0.55; if (p > 1) return;
  const x = x1 + (x2 - x1) * p, y = y1 + (y2 - y1) * p, r = 2.6 * Math.sin(p * Math.PI);
  g.save(); g.globalAlpha *= 0.9;
  limb(g, x - r, y, x + r, y, 0.6, '#fff'); limb(g, x, y - r, x, y + r, 0.6, '#fff');
  ball(g, x, y, 0.8, '#fff');
  g.restore();
}

/** Sparks of magic drifting up from a focus (a staff's orb, a crown of flame). */
function magicMotes(g, x, y, color, pose, count = 3, rise = 12) {
  const T = idleClock(pose); if (!T) return;
  const alpha = g.globalAlpha;
  for (let i = 0; i < count; i++) {
    const p = (T * 0.6 + i / count) % 1;
    g.globalAlpha = alpha * (1 - p);
    ball(g, x + Math.sin(T * 2.3 + i * 2.1) * 3, y - p * rise, 0.7 + (1 - p) * 0.5, color);
  }
  g.globalAlpha = alpha;
}

/** How much a magic glow swells now: 1 for a still figure. */
const glowPulse = (pose, speed = 2.4) => 1 + 0.18 * Math.sin(idleClock(pose) * speed);

/** Sway for cloth that hangs: capes, robes' hems, plumes, hair. Walking throws it back. */
const clothSway = (pose, speed = 1.5, amount = 1) => (Math.sin(idleClock(pose) * speed) - (pose && pose.walk ? Math.abs(pose.walk) * 0.35 : 0)) * amount;

/** pose: { walk: leg swing in px, breathe: px, swing: 0..1 attack arm swing, t: seconds (alive), seed } */
function drawFigure(g, look, pose = { walk: 0, breathe: 0, swing: 0 }) {
  if (look.custom) { look.custom(g, pose); return; }
  const build = look.build || 1;
  const shoulderX = 7 * build;
  const limbW = look.limbWidth || 4.5;
  const bony = limbW < 3;                                                    // skeletons: thin bones, no volume
  const hand = (x, y, r, dim) => (bony ? ball(g, x, y, r, dim === 1 ? look.skin : shadeHex(look.skin, dim)) : drawHand(g, x, y, r, look.skin, dim));

  // Idle motion, only while standing (walking and attacking have their own).
  // A look's `idle` tunes this: breath (how heavily it breathes), sway, nod, menace (how much the weapon
  // arm stirs), ready (weapon held raised), loll (a head that hangs and rolls, for the undead).
  const alive = pose.t != null, T = idleClock(pose), idle = look.idle || {};
  const motion = figureMotion(look, pose);
  const still = alive && !pose.walk && !pose.swing && !pose.action && !(pose.hurt > 0.05) && !pose.dying;
  const shift = still ? Math.sin(T * 0.45) * 0.45 * (idle.sway || 1) : 0;                 // weight from foot to foot
  const glance = still ? Math.pow(Math.max(0, Math.sin(T * 0.23 + 1)), 8) : 0;            // now and then, a look up and about
  const nod = (alive ? Math.sin(T * 0.9) * 0.03 * (idle.nod || 1) - glance * 0.14 + (idle.loll ? 0.1 + Math.sin(T * 0.6) * idle.loll : 0) : 0) + motion.nod;
  const armIdle = still ? Math.sin(T * 1.25) * 0.07 * (idle.menace || 1) - (idle.ready || 0) : 0;
  const farDrift = still ? Math.sin(T * 1.05 + 1.2) * 0.9 : 0;
  const shut = !bony && look.blink !== false && (motion.shut || (alive && blinking(T, pose.seed || 0)));
  const pupil = still ? Math.sin(T * 0.37 + 2) * 0.35 + glance * 0.3 : 0;

  look.back?.(g, pose);

  // Legs (far leg darker), or feet peeking out under a robe. A step plants a foot forward; walking lifts each foot as it comes through.
  for (const side of [-1, 1]) {
    const i = side < 0 ? 0 : 1, step = motion.step[i], up = motion.lift[i];
    const x = side * 3.4 * build + (look.robe ? 0 : pose.walk * side);
    const far = side < 0;
    if (look.robe) { ball(g, x + 1.5 + step, -1.2 - up, 2.6, far ? '#2a1a10' : '#3a2416'); continue; }
    // Hip, knee and ankle: the knee juts forward as the foot comes through and as the figure sinks into a blow.
    const sink = motion.crouch * 1.6, hip = [x, -14 + sink], ankle = [x + pose.walk * side * 0.4 + step, -3 - up];
    const knee = jointAt(hip, ankle, -(0.7 * build + up * 0.9 + motion.crouch * 2.4), 0.5);
    jointedLimb(g, hip, knee, ankle, (limbW + 0.5) * build, look.legs, far ? 0.72 : 1, bony, 0.88);
    if (!bony && look.boots) {                                                                    // a kneecap catching the light
      g.fillStyle = `rgba(255,255,255,${far ? 0.06 : 0.14})`;
      g.beginPath(); g.ellipse(knee[0] + 0.6 * build, knee[1] - 0.3, 1.5 * build, 1.1 * build, 0, 0, TAU); g.fill();
    }
    const fx = x + step;
    g.save(); g.translate(0, -up);
    if (look.boots) {
      roundRectPath(g, fx - 3 * build, -4.6, 7 * build, 4.6, 1.8);
      g.fillStyle = far ? shadeHex(look.boots, 0.72) : look.boots; g.fill();
      g.strokeStyle = OUTLINE; g.lineWidth = 0.9; g.stroke();
      limb(g, fx - 2 * build, -4, fx + 2.6 * build, -4, 0.9, lightHex(look.boots, far ? 0.1 : 0.25));   // cuff
      ball(g, fx + 2.4 * build, -2.6, 0.9, `rgba(255,255,255,${far ? 0.08 : 0.18})`);                  // toe shine
      limb(g, fx - 2.6 * build, -0.5, fx + 3.4 * build, -0.5, 0.8, 'rgba(0,0,0,.35)');                  // sole
      g.strokeStyle = `rgba(0,0,0,${far ? 0.2 : 0.3})`; g.lineWidth = 0.45;                             // laces
      for (const k of [0, 1]) { g.beginPath(); g.moveTo(fx + (0.2 + k * 1.1) * build, -3.6); g.lineTo(fx + (1 + k * 1.1) * build, -2.4); g.stroke(); }
      limb(g, fx - 2.8 * build, -2, fx - 2.8 * build, -0.9, 1, shadeHex(look.boots, far ? 0.5 : 0.6)); // heel
    } else {
      ball(g, fx + 1.2, -1.6, 2.4 * build, far ? shadeHex(look.skin, 0.75) : look.skin);
    }
    g.restore();
  }

  g.save();
  g.translate(shift, pose.breathe * (alive ? idle.breath || 1 : 1) + motion.bob + (look.robe ? motion.crouch * 0.8 : motion.crouch * 1.6));
  const cuffed = !bony && look.sleeve && look.sleeve !== look.skin;          // sleeves end in a darker cuff or bracer at the wrist
  const cuff = (e, h, w, dim) => {
    if (!cuffed) return;
    const p = [mix(e[0], h[0], 0.62), mix(e[1], h[1], 0.62)], q = [mix(e[0], h[0], 0.84), mix(e[1], h[1], 0.84)];
    limb(g, ...p, ...q, w + 1.6, OUTLINE); limb(g, ...p, ...q, w + 0.6, shadeHex(look.sleeve, 0.62 * dim));
    limb(g, p[0] - 0.3, p[1] - 0.2, q[0] - 0.3, q[1] - 0.2, 0.5, `rgba(255,255,255,${0.22 * dim})`);
  };
  if (motion.lean) { const hip = look.robe ? -4 : -13; g.translate(0, hip); g.rotate(motion.lean); g.translate(0, -hip); }   // the body leans into a blow, back from a hit

  // The weapon arm's angle, and where its hand ends up (a bow's string hand reaches for it).
  const armAngle = motion.arm + armIdle;
  const nearHand = [shoulderX + motion.armDx + Math.cos(armAngle) - FIGURE.handDrop * Math.sin(armAngle), FIGURE.shoulderY + Math.sin(armAngle) + FIGURE.handDrop * Math.cos(armAngle)];
  const stringHand = motion.upright && motion.aim > 0
    ? [nearHand[0] - 5.9 - BOW_PULL * easeInOut(pose.draw || 0), nearHand[1]] : null;

  // Far arm, drifting a little while idle.
  let farHand = [-shoulderX - 1 + farDrift * 0.4 + motion.far[0], FIGURE.shoulderY + FIGURE.handDrop + farDrift * 0.3 + motion.far[1]];
  if (stringHand) farHand = [mix(farHand[0], stringHand[0], motion.aim), mix(farHand[1], stringHand[1], motion.aim)];
  const farShoulder = [-shoulderX, FIGURE.shoulderY];
  const farElbow = jointAt(farShoulder, farHand, (1.1 + motion.elbow * 1.4 + (stringHand ? motion.aim * 1.5 : 0)) * build, 0.5);
  jointedLimb(g, farShoulder, farElbow, farHand, limbW * build, look.sleeve, 0.72, bony);
  cuff(farElbow, farHand, limbW * build * 0.86, 0.72);
  hand(...farHand, 2.3 * build, 0.8);
  if (look.offhand) { g.save(); g.translate(...farHand); look.offhand(g, pose); g.restore(); }

  // Body, lit from the front-left and darker toward the back and the hem.
  if (look.robe) {
    const hem = clothSway(pose, 1.3, 1.1);                                                   // the hem swings a little
    const grad = g.createLinearGradient(-10, -29, 10, -2);
    grad.addColorStop(0, lightHex(look.tunic, 0.18)); grad.addColorStop(0.45, look.tunic); grad.addColorStop(1, shadeHex(look.tunic, 0.6));
    g.beginPath(); g.moveTo(-shoulderX, -29); g.lineTo(shoulderX, -29); g.lineTo(10 + hem, -2);
    g.quadraticCurveTo(5 + hem, -0.6, hem * 0.8, -2); g.quadraticCurveTo(-5 + hem, -0.6, -10 + hem, -2); g.closePath();
    g.fillStyle = grad; g.fill(); g.strokeStyle = OUTLINE; g.lineWidth = 1.2; g.stroke();
    g.strokeStyle = shadeHex(look.tunic, 0.62); g.lineWidth = 0.9; g.lineCap = 'round';             // folds
    g.beginPath(); g.moveTo(-3, -16); g.quadraticCurveTo(-4.5, -9, -5.5 + hem * 0.6, -3); g.moveTo(4, -15); g.quadraticCurveTo(5, -9, 6.5 + hem * 0.6, -3); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.moveTo(-1, -14); g.quadraticCurveTo(-1.5, -8, -2 + hem * 0.5, -3); g.stroke();
    g.strokeStyle = 'rgba(0,0,0,.2)'; g.lineWidth = 1.2;                                            // yoke seam
    g.beginPath(); g.moveTo(-shoulderX + 0.8, -27.4); g.quadraticCurveTo(0, -25.4, shoulderX - 0.8, -27.4); g.stroke();
  } else if (look.tunic) {
    roundRectPath(g, -shoulderX, -29.5, shoulderX * 2, 17, 4.5);
    const grad = g.createLinearGradient(-shoulderX, -29.5, shoulderX, -12.5);
    grad.addColorStop(0, lightHex(look.tunic, 0.2)); grad.addColorStop(0.5, look.tunic); grad.addColorStop(1, shadeHex(look.tunic, 0.68));
    g.fillStyle = grad; g.fill(); g.strokeStyle = OUTLINE; g.lineWidth = 1.2; g.stroke();
    g.save(); g.clip();
    g.fillStyle = 'rgba(0,0,0,.14)'; g.fillRect(-shoulderX, -16, shoulderX * 2, 4);                // hem shade
    g.strokeStyle = 'rgba(0,0,0,.16)'; g.lineWidth = 0.8;                                         // creases
    g.beginPath(); g.moveTo(2 * build, -27); g.quadraticCurveTo(3 * build, -21, 1.5 * build, -14);
    g.moveTo(-4 * build, -24); g.quadraticCurveTo(-3 * build, -20, -4.5 * build, -15); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.1)';                                                       // lit edge
    g.beginPath(); g.moveTo(-shoulderX + 1.5, -27); g.quadraticCurveTo(-shoulderX + 1, -21, -shoulderX + 2, -15); g.stroke();
    g.restore();
  }
  look.torso?.(g, pose);

  // Neck, with the head's shadow falling on the chest.
  if (look.tunic || look.robe) { g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.ellipse(1.2, -28.6, 4.6, 1.7, 0, 0, TAU); g.fill(); }
  limb(g, 0.5, -31, 0.5, -28, 4, shadeHex(look.skin, 0.8));

  // Head, turning on the neck: a nod with the breath, and now and then a look up and about.
  g.save();
  if (nod) { g.translate(0.5, -30); g.rotate(nod); g.translate(-0.5, 30); }
  const { headX: hx, headY: hy, headR: hr } = FIGURE;
  ball(g, hx, hy, hr + 0.7, OUTLINE);
  const head = g.createRadialGradient(hx - 2.6, hy - 3, 0.5, hx, hy, hr);
  head.addColorStop(0, lightHex(look.skin, 0.22)); head.addColorStop(0.55, look.skin); head.addColorStop(1, shadeHex(look.skin, 0.74));
  ball(g, hx, hy, hr, head);
  if (!look.face && !bony) {
    ball(g, hx - 2.6, hy + 0.6, 1.9, shadeHex(look.skin, 0.82));                                    // ear
    ball(g, hx - 2.4, hy + 0.6, 0.9, shadeHex(look.skin, 0.62));
    ball(g, hx + 7.4, hy + 1.8, 1.25, shadeHex(look.skin, 0.86));                                   // nose
    ball(g, hx + 7.1, hy + 1.4, 0.45, 'rgba(255,255,255,.35)');
    ball(g, 2.8, -33.6, 1.1, 'rgba(230,90,90,.18)');                                                // cheek
    ball(g, 2.4, -34.2, 0.9, `rgba(230,90,90,${0.12 + motion.shout * 0.18})`);                      // flushed with effort
  }
  if (!look.face) {
    // The mouth: a line at rest, gritted teeth while winding up, open in a shout on the blow or a cry when hit.
    const open = motion.shout;
    if (open > 0.45) {
      const ry = 0.5 + open * 1.1, rx = 1.1 + open * 0.4;
      g.fillStyle = '#3a1210'; g.beginPath(); g.ellipse(5.9, -32.6 + ry * 0.3, rx, ry, -0.05, 0, TAU); g.fill();
      g.fillStyle = look.eyes ? '#e8e0c0' : '#f6f2ea'; g.fillRect(5.9 - rx * 0.7, -32.6 + ry * 0.3 - ry * 0.85, rx * 1.4, ry * 0.35);   // top teeth
      if (look.eyes) for (const tx of [5.9 - rx * 0.6, 5.9 + rx * 0.6]) polygon(g, [[tx - 0.4, -32.6 - ry * 0.4], [tx + 0.4, -32.6 - ry * 0.4], [tx, -32.6 + ry * 0.4]], '#f4efe0');   // monsters bare fangs
    } else if (open > 0.15) {
      g.fillStyle = '#3a1210'; g.fillRect(4.6, -33.3, 2.6, 1.3);
      g.fillStyle = '#f6f2ea'; g.fillRect(4.8, -33.1, 2.2, 0.9);
      limb(g, 4.8, -32.65, 7, -32.65, 0.25, 'rgba(60,30,20,.6)');
    } else if (!bony) {
      limb(g, 4.6, -32.6, 7, -32.8 + motion.wince * 0.5, 0.8, shadeHex(look.skin, 0.55));
    }
  }
  if (look.face) look.face(g, pose);
  else {
    const size = look.eyeSize || 1.15, color = look.eyes;
    for (const ex of [3.2, 6.6]) {
      if (color) {                                                                                  // monsters: glowing eyes
        if (color.length === 7) ball(g, ex, -37.5, size + 1, `${color}44`);
        ball(g, ex, -37.5, size, color);
      } else {
        g.fillStyle = '#f6f2ea'; g.beginPath(); g.ellipse(ex, -37.5, size * 0.95, size * 1.15, 0, 0, TAU); g.fill();
        ball(g, ex + 0.3 + pupil * 0.4, -37.4 - glance * 0.35, size * 0.72, '#2a1a10');
      }
      ball(g, ex - 0.35, -37.9, Math.max(0.3, size * 0.28), 'rgba(255,255,255,.9)');               // catch-light
    }
    // Brows: raised when looking up, knitted down in a fierce scowl on the attack, pinched up in pain.
    const knit = motion.wince > 0.2 ? -motion.wince * 1.1 : motion.shout * 1.0, by = -glance * 0.4;
    const browCol = color ? 'rgba(20,10,6,.75)' : 'rgba(40,24,14,.55)', bw = color ? 1 : 0.8;
    limb(g, 2, -39.4 + by - knit * 0.2, 4.4, -39.9 + by + knit, bw, browCol);
    limb(g, 5.6, -39.9 + by + knit, 8, -40.2 + by - knit * 0.2, bw, browCol);
  }
  if (shut && !look.lidAfterHat) drawLids(g, look);
  g.fillStyle = 'rgba(255,255,255,.16)'; g.beginPath(); g.ellipse(-1.6, -40.8, 3.4, 2, -0.5, 0, TAU); g.fill();  // shine
  look.hat?.(g, pose);
  if (shut && look.lidAfterHat) drawLids(g, look);
  g.restore();
  look.front?.(g, pose);

  // Near arm with weapon: it winds up and strikes, raises a spell, draws a bow, and shifts its grip a little while idle.
  g.save();
  g.translate(shoulderX + motion.armDx, FIGURE.shoulderY);
  if (motion.smear) drawSmear(g, motion.smear, FIGURE.handDrop + (look.bow ? 6 : 17));
  g.rotate(armAngle);
  const nearElbow = [-(0.5 + motion.elbow * 2.8) * build, FIGURE.handDrop * 0.5];         // the elbow points back, more when cocked
  jointedLimb(g, [0, 0], nearElbow, [1, FIGURE.handDrop], limbW * build, look.sleeve, 1, bony);
  cuff(nearElbow, [1, FIGURE.handDrop], limbW * build * 0.86, 1);
  g.translate(1, FIGURE.handDrop);
  if (motion.upright) g.rotate(-armAngle);                                           // a bow stays upright in the hand
  look.weapon?.(g, pose);
  if (look.magic && motion.glow) drawSpellGlow(g, ...(look.focus || [0, 0]), look.magic, motion.glow, pose.castT || T);
  hand(0, 0, 2.3 * build, 1);
  g.restore();
  if (stringHand && motion.aim > 0.4) hand(...stringHand, 2.2 * build, 0.9);         // the hand drawing the string, in front

  g.restore();
}

/** Closed eyelids over the usual eye spots, with a dark lash line. */
function drawLids(g, look) {
  const lid = look.lid || shadeHex(look.skin, 0.88), y = look.eyeY || -37.5, r = Math.max(1.5, (look.eyeSize || 1.15) + 0.5);
  for (const ex of look.eyeX || [3.2, 6.6]) {
    g.fillStyle = lid; g.beginPath(); g.ellipse(ex, y, r, r * 1.05, 0, 0, TAU); g.fill();
    limb(g, ex - r * 0.85, y + 0.3, ex + r * 0.85, y + 0.3, 0.7, 'rgba(30,18,12,.75)');
  }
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
function textureCanvas(tex, mult, size = 64) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d'), img = g.createImageData(size, size);
  for (let p = 0, i = 0; p < size * size; p++, i += 3) {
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
  const floorCanvas = floorTex.hi ? textureCanvas(floorTex.hi, floorMult, HI_RES) : textureCanvas(floorTex, floorMult);
  const wallCanvas = wallTex.hi ? textureCanvas(wallTex.hi, wallMult, HI_RES) : textureCanvas(wallTex, wallMult);
  const fk = floorCanvas.width / 64, wk = wallCanvas.width / 64;      // detailed textures are larger: scale them back to the same size
  return (battle.look = BATTLE_LOOKS[key] = {
    floor: texturePattern(floorCanvas, 1 / fk, BOARD.squash / fk),             // laid flat, like the hex tops
    floorRgb: floorAvg.map((v, k) => v * floorMult[k]),
    wall: texturePattern(wallCanvas, 0.5 / wk, 0.5 / wk),                       // battle walls are short, so smaller blocks
    wallRgb: wallAvg.map((v, k) => v * wallMult[k]),
    wallTop: texturePattern(wallCanvas, 0.75 / wk, 0.75 * BOARD.squash / wk),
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
  const { tex, glow, size } = decoratedTexture(look.textures, MAP.WALL, decor, frame);
  let shine = null;
  if (glow) {
    shine = document.createElement('canvas');
    shine.width = shine.height = size;
    const g = shine.getContext('2d'), img = g.createImageData(size, size);
    for (let p = 0; p < size * size; p++) {
      img.data[p * 4] = tex[p * 3]; img.data[p * 4 + 1] = tex[p * 3 + 1]; img.data[p * 4 + 2] = tex[p * 3 + 2]; img.data[p * 4 + 3] = glow[p];
    }
    g.putImageData(img, 0, 0);
  }
  return (look.decor[key] = { face: textureCanvas(tex, look.wallMult, size), shine, crop: DECOR_CROP.map(v => v * size / 64) });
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
      ctx.drawImage(art.face, ...art.crop, left, top, w, height);
      ctx.fillStyle = `rgba(0,0,0,${1 - faceShade[i]})`; ctx.fill();
      if (art.shine) ctx.drawImage(art.shine, ...art.crop, left, top, w, height);      // flames and runes shine through the shade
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

/** A Paladin's Consecration: a slow golden glow with a ring of light. */
function drawHallowed(h, now) {
  const { x: cx, y: cy } = Hex.center(h), pulse = 0.5 + 0.5 * Math.sin(now / 420 + h.c + h.r);
  Hex.tracePath(ctx, cx, cy, 0.92);
  ctx.fillStyle = `rgba(255,224,138,${(h.roundsLeft === 1 ? 0.1 : 0.16) + 0.08 * pulse})`; ctx.fill();
  ctx.strokeStyle = `rgba(255,236,170,${0.35 + 0.3 * pulse})`; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = `rgba(255,246,200,${0.5 + 0.4 * pulse})`;
  ctx.beginPath(); ctx.ellipse(cx, cy, 3, 3 * Hex.K, 0, 0, TAU); ctx.fill();
}

/** A Druid's bramble patch: a dark green tangle with thorns. */
function drawBramble(b) {
  const { x: cx, y: cy } = Hex.center(b);
  Hex.tracePath(ctx, cx, cy, 0.86);
  ctx.fillStyle = b.roundsLeft === 1 ? 'rgba(60,90,40,.32)' : 'rgba(60,110,40,.45)'; ctx.fill();
  ctx.strokeStyle = 'rgba(110,170,70,.6)'; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const s = hash(b.c, b.r, i), x = cx + (s - 0.5) * Hex.S * 1.0, y = cy + (hash(b.c, b.r, i + 7) - 0.5) * Hex.S * Hex.K * 0.9;
    const a = s * TAU, len = Hex.S * 0.32;
    ctx.strokeStyle = i % 2 ? '#4a7a2a' : '#6a4a2a'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(x - Math.cos(a) * len, y - Math.sin(a) * len * Hex.K);
    ctx.quadraticCurveTo(x, y - 6, x + Math.cos(a) * len, y + Math.sin(a) * len * Hex.K); ctx.stroke();
    ctx.fillStyle = '#d8d0a0';
    ctx.beginPath(); ctx.moveTo(x - 1.5, y - 3); ctx.lineTo(x, y - 8); ctx.lineTo(x + 1.5, y - 3); ctx.fill();
  }
  ctx.lineCap = 'butt';
}

const FIGURE_SCALE = 1.15;   // overall size of characters on the board
const figureSize = unit => FIGURE_SCALE * (unit.def.size || 1) * unit.scale * (unit.elite ? 1.2 : 1);

/**
 * A battle unit's pose for drawFigure, from what the rules have it doing (see figureMotion). A held swing
 * with no other action is a spell or a war cry; the moment it starts is noted so the cast can build up.
 */
function unitPose(unit, now) {
  const scale = Math.max(0.05, Settings.timeScale());
  const casting = unit.swing > 0 && (!unit.action || unit.action === 'cast') && !unit.dead;
  if (!casting) unit.castStart = 0;
  else if (!unit.castStart) unit.castStart = now;
  const stride = now / (45 * Math.max(0.25, scale));
  const weary = unit.team === 'hero' && !unit.dead && unit.hp > 0 && unit.hp / unit.maxHp < 0.3;   // badly hurt heroes pant and hunch
  return {
    walk: unit.walking ? Math.sin(stride) * 3.5 : 0, stride: unit.walking ? stride : null,
    breathe: weary ? Math.sin(now / 170 + unit.id * 1.7) * 1.1 : Math.sin(now / 320 + unit.id * 1.7) * 0.7, weary,
    swing: unit.swing, action: unit.action || (casting ? 'cast' : null), draw: unit.draw,
    cast: casting ? easeInOut(clamp((now - unit.castStart) / (180 * scale), 0, 1)) : 0,
    castT: casting ? (now - unit.castStart) / 1000 / scale : 0,
    hurt: unit.hurt || 0, dying: unit.fall || 0,
    t: now / 1000, seed: unit.id,
  };
}

/**
 * Whole-body motion, about the feet in the figure's own frame (+x is the way it faces, a positive turn
 * leans it forward). Every unit gets this; humanoids get it gentler, since their limbs do much of the work.
 */
function bodyMotion(unit, look, pose, now) {
  const m = { dx: 0, dy: 0, rot: 0, sx: 1, sy: 1 }, custom = !!look.custom, k = custom ? 1 : 0.5, s = pose.swing || 0;
  if (pose.action === 'strike') {
    const cut = WIND[look.strike === 'thrust' ? 'thrust' : 'slash'];
    if (s < cut) { const w = easeInOut(s / cut); m.rot -= 0.15 * w * k; m.sy -= 0.07 * w * k; m.sx += 0.05 * w * k; }
    else { const q = easeOut((s - cut) / (1 - cut)); m.rot += mix(-0.15, 0.22, q) * k; m.sx += mix(0.05, custom ? 0.12 : 0.03, q); m.sy += mix(-0.07, custom ? 0.04 : 0, q) * k; }
  } else if (pose.action === 'recover') m.rot += 0.22 * s * k;
  else if (pose.action === 'hurl') m.rot += 0.1 * k;
  else if (pose.action === 'cast') {
    m.dy -= 3 * pose.cast; m.rot -= 0.05 * pose.cast * k;
    if (custom) { const throb = 1 + 0.045 * Math.sin(pose.castT * 14) * pose.cast; m.sx *= throb; m.sy *= 2 - throb; }
  }
  if (custom && pose.walk) {                                             // a bounding gait: squash on each landing, stretch in the air
    const c = Math.abs(Math.cos(pose.stride));
    m.rot += Math.sin(pose.stride) * 0.07; m.dy -= c * 1.4; m.sy += (c - 0.5) * 0.06; m.sx -= (c - 0.5) * 0.04;
  } else if (custom && !pose.action && !(pose.hurt > 0) && !(pose.dying > 0)) {   // standing: a slow heave of breath
    const b = Math.sin(now / 480 + unit.id * 1.9) * 0.022;
    m.sy += b; m.sx -= b * 0.6;
  }
  if (pose.hurt > 0) {                                                   // knocked back, squashed, shaking
    const h = easeInOut(Math.min(1, pose.hurt)), away = (unit.hurtDir || -unit.facing) * unit.facing;
    m.rot += away * 0.2 * h; m.dx += away * 5 * h + Math.sin(now / 17) * 1.3 * h * h;
    m.sx += 0.07 * h; m.sy -= 0.08 * h;
  }
  if (pose.dying > 0) m.rot += (unit.hurtDir ? unit.hurtDir * unit.facing : -1) * 1.4 * easeInOut(pose.dying);   // topples the way the blow pushed it
  return m;
}

/** A ring of runes turning at a caster's feet while a spell builds. */
function drawCastCircle(foot, size, color, amount, T) {
  ctx.save();
  ctx.translate(foot.x, foot.y + 1); ctx.scale(1, Hex.K);
  const r = Hex.S * 0.62 * Math.max(1, size * 0.85) * amount;
  ctx.globalAlpha *= 0.85 * amount;
  softGlow(ctx, 0, 0, r * 1.1, `${color}55`);
  ctx.strokeStyle = color; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
  ctx.lineWidth = 1.2; ctx.setLineDash([4, 5]); ctx.lineDashOffset = -T * 40;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.76, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = color;
  for (let i = 0; i < 6; i++) {                                         // rune marks riding the ring
    const a = T * 1.6 + i * TAU / 6;
    ctx.save(); ctx.translate(Math.cos(a) * r * 0.88, Math.sin(a) * r * 0.88); ctx.rotate(a);
    ctx.fillRect(-1, -2.2, 2, 4.4); ctx.fillRect(-2.2, -1, 4.4, 2);
    ctx.restore();
  }
  ctx.restore();
}

/** Units that drift above the floor: no dust under them. */
const FLOATERS = new Set(['ghost', 'bat']);
/** Whether the canvas can tint what it draws (a hit flash then lights the figure itself, not just a glow over it). */
const FILTERS_OK = typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;

/** Little puffs of dust kicked up behind a walking unit, each swelling and fading as it is left behind. */
function drawFootDust(foot, size, unit, now) {
  const stride = now / (45 * Math.max(0.25, Settings.timeScale()));
  ctx.save();
  for (let k = 0; k < 3; k++) {
    const p = (stride / Math.PI + k / 3) % 1, back = -unit.facing * (3 + p * 12) * size;
    const r = (1.5 + p * 4.5) * size, side = (k % 2 ? 1 : -1) * 3 * size;
    ctx.fillStyle = `rgba(190,170,140,${0.22 * (1 - p)})`;
    ctx.beginPath(); ctx.ellipse(foot.x + back, foot.y - p * 4 * size + side * 0.3, r, r * 0.6, 0, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

/**
 * As a unit falls, motes lift off it and rise: golden sparks for a fallen hero, a pale green soul-light
 * for the undead, embers for fire creatures and grey dust for the rest.
 */
function drawDeathWisps(unit, foot, size, now) {
  const f = unit.fall, undead = ['archer', 'ghost', 'zombie', 'lich', 'gravehook', 'necromancer'].includes(unit.type);
  const fiery = ['emberKing', 'golem', 'imp'].includes(unit.type);
  const color = unit.team === 'hero' ? [255, 220, 130] : undead ? [170, 255, 190] : fiery ? [255, 140, 60] : [200, 190, 170];
  const glowing = unit.team === 'hero' || undead || fiery;
  ctx.save();
  if (glowing) ctx.globalCompositeOperation = 'lighter';
  const n = unit.def.large ? 14 : 9, height = (unit.def.large ? 60 : 40) * size;
  for (let i = 0; i < n; i++) {
    const seed = (unit.id * 13.7 + i * 7.31) % 1, start = (i / n) * 0.45, p = clamp((f - start) / (1 - start), 0, 1);
    if (p <= 0 || p >= 1) continue;
    const x = foot.x + (seed - 0.5) * 22 * size + Math.sin(now / 260 + i * 2.1) * 4 * size * p;
    const y = foot.y - height * (0.15 + seed * 0.5) - p * 34 * size;
    const a = Math.sin(p * Math.PI) * (glowing ? 0.85 : 0.5), r = (glowing ? 1.4 : 2.4) * size * (1 + p * (glowing ? 0.4 : 1.4));
    if (glowing) softGlow(ctx, x, y, r * 3.2, `rgba(${color.join(',')},${a * 0.35})`);
    ctx.fillStyle = `rgba(${color.join(',')},${a})`;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

function drawUnit(unit, now) {
  const foot = footOf(unit);
  const size = figureSize(unit);
  const look = LOOKS[unit.type];
  const lift = unit.hop * Hex.S * 0.55;
  const isActive = battle.active === unit && !battle.outcome;

  ctx.save();
  ctx.globalAlpha = Math.max(0, unit.alpha);
  // Shadow: shrinks and fades as the unit leaves the ground, spreads as it falls, with a darker core under the feet.
  const air = Math.min(0.5, (unit.hop || 0) * 0.6), fallen = (unit.fall || 0), lean = fallen * (unit.hurtDir ? unit.hurtDir : -unit.facing) * 10 * size;
  ctx.fillStyle = `rgba(0,0,0,${0.45 * (1 - air)})`;
  ctx.beginPath(); ctx.ellipse(foot.x + lean, foot.y + 1, 12 * size * (1 - air * 0.6 + fallen * 0.7), 4.5 * size * (1 - air * 0.5), 0, 0, TAU); ctx.fill();
  ctx.fillStyle = `rgba(0,0,0,${0.25 * (1 - air) * (1 - fallen)})`;
  ctx.beginPath(); ctx.ellipse(foot.x, foot.y + 1, 7 * size * (1 - air * 0.6), 2.4 * size, 0, 0, TAU); ctx.fill();
  if (unit.walking && !FLOATERS.has(unit.type)) drawFootDust(foot, size, unit, now);
  if (unit.elite) {                                                   // a bounty's monster: a gold ring at its feet
    ctx.strokeStyle = `rgba(255,205,80,${0.65 + 0.25 * Math.sin(now / 260)})`; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(foot.x, foot.y + 1, Hex.S * 0.66, Hex.S * 0.66 * Hex.K, 0, 0, TAU); ctx.stroke();
  }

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

  const pose = unitPose(unit, now);
  if (pose.action === 'cast' && look.magic && pose.cast > 0) drawCastCircle(foot, size, look.magic, pose.cast, pose.castT);

  ctx.translate(foot.x, foot.y - lift);
  ctx.scale(size * unit.facing, size);
  const body = bodyMotion(unit, look, pose, now);
  ctx.translate(body.dx, body.dy);
  if (body.rot) ctx.rotate(body.rot);
  if (body.sx !== 1 || body.sy !== 1) ctx.scale(body.sx, body.sy);
  // Struck: the whole figure blazes white for an instant, then a red sting fades out of it.
  const flash = unit.flash > 0 ? unit.flash : 0, tinted = flash > 0.02 && FILTERS_OK;
  if (tinted) ctx.filter = flash > 0.55
    ? `brightness(${1 + (flash - 0.55) * 4.5}) saturate(${1 - (flash - 0.55) * 1.6})`
    : `sepia(${flash * 0.9}) saturate(${1 + flash * 4}) hue-rotate(-${flash * 40}deg) brightness(${1 + flash * 0.4})`;
  drawFigure(ctx, look, pose);
  if (tinted) ctx.filter = 'none';
  if (look.custom && look.magic && pose.cast > 0) drawSpellGlow(ctx, 5, (look.top || -40) * 0.55, look.magic, pose.cast, pose.castT);
  ctx.restore();

  if (unit.fall > 0 && unit.alpha > 0) drawDeathWisps(unit, foot, size, now);

  if (unit.flash > 0) {                                               // hit flash
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.max(0, unit.alpha) * unit.flash * (FILTERS_OK ? 0.35 : 0.7);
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

  if (['attack', 'skill', 'talent', 'ultimate'].includes(battle.command)) {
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
  (battle.brambles || []).forEach(drawBramble);
  (battle.hallowed || []).forEach(h => drawHallowed(h, now));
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
