'use strict';
/* =========================================================================
   18. TOWN RENDERING
   The town is painted once into two layers (behind and in front of the
   walking townsfolk); fires, smoke, lights and people animate on top.
   ========================================================================= */

/** Small item and sign icons, drawn centred on (x, y) at roughly 24 px * s. */
function drawIcon(g, kind, x, y, s = 1, color = null) {
  g.save(); g.translate(x, y); g.scale(s, s);
  g.lineCap = 'round'; g.lineJoin = 'round';
  const steel = '#dfe6ee', wood = '#8a5a2c', gold = '#e0b33c';
  switch (kind) {
    case 'sword':
      limb(g, -7, 8, 7, -8, 3.2, steel); limb(g, -9, 3, -3, 9, 2.6, gold); limb(g, -10, 10, -7.5, 7.5, 3, '#6b4a2a'); break;
    case 'axe':
      limb(g, -6, 10, 4, -8, 2.8, wood);
      polygon(g, [[2, -10], [10, -12], [11, -1], [2, -4]], '#a0a8b0', OUTLINE); break;
    case 'mace':
      limb(g, -6, 10, 3, -4, 2.8, wood); ball(g, 4, -6, 5, '#9aa6b6');
      for (const [dx, dy] of [[0, -6], [5, -2], [-4, -3], [3, 3]]) ball(g, 4 + dx * 0.9, -6 + dy * 0.9, 1.4, '#c8d0dc'); break;
    case 'fist':
      roundRectPath(g, -7, -6, 14, 12, 4); g.fillStyle = '#f0e8d8'; g.fill(); g.strokeStyle = OUTLINE; g.lineWidth = 1; g.stroke();
      for (const x of [-3.5, 0, 3.5]) limb(g, x, -6, x, -1, 1, 'rgba(0,0,0,.35)');
      limb(g, -7, 6, 7, 6, 2, '#8a6a4a'); break;
    case 'dagger':
      limb(g, -6, 6, 4, -4, 2.8, steel); limb(g, -7, 2, -2, 7, 2.2, gold);
      limb(g, 6, 7, 9, -2, 2.4, steel); break;
    case 'bow':
      g.strokeStyle = wood; g.lineWidth = 2.6; g.beginPath(); g.arc(-6, 0, 11, -1.2, 1.2); g.stroke();
      limb(g, -6 + Math.cos(-1.2) * 11, Math.sin(-1.2) * 11, -6 + Math.cos(1.2) * 11, Math.sin(1.2) * 11, '#eee', 1);
      limb(g, -6, 0, 10, 0, 1.6, '#d8c89a'); break;
    case 'staff':
      limb(g, -6, 10, 4, -6, 2.8, wood); softGlow(g, 5, -8, 8, 'rgba(255,170,70,.9)'); ball(g, 5, -8, 2.6, '#fff3c0'); break;
    case 'tunic':
      polygon(g, [[-8, -8], [8, -8], [10, 9], [-10, 9]], color || '#8a6a3a', OUTLINE); break;
    case 'robe':
      polygon(g, [[-6, -9], [6, -9], [10, 10], [-10, 10]], color || '#5a2c8c', OUTLINE); limb(g, 0, -8, 0, 9, 1.4, gold); break;
    case 'armor':
      polygon(g, [[-9, -8], [-3, -10], [3, -10], [9, -8], [8, 6], [0, 10], [-8, 6]], color || '#9aa6b6', OUTLINE, 1.2);
      limb(g, 0, -8, 0, 8, 1.4, 'rgba(0,0,0,.35)'); break;
    case 'ring':
      g.strokeStyle = gold; g.lineWidth = 3; g.beginPath(); g.arc(0, 2, 7, 0, TAU); g.stroke();
      ball(g, 0, -5, 3.2, color || '#e0414a'); break;
    case 'amulet':
      g.strokeStyle = gold; g.lineWidth = 1.4; g.beginPath(); g.arc(0, -4, 8, Math.PI * 0.15, Math.PI * 0.85, true); g.stroke();
      polygon(g, [[0, 0], [6, 5], [0, 11], [-6, 5]], color || '#5ac8ff', OUTLINE); break;
    case 'boots':
      polygon(g, [[-7, -9], [-1, -9], [-1, 5], [7, 5], [7, 9], [-7, 9]], '#6b4a2a', OUTLINE); break;
    case 'feather':
      g.fillStyle = color || '#9ad8ff'; g.beginPath(); g.ellipse(1, -1, 4.5, 10, 0.6, 0, TAU); g.fill();
      limb(g, -6, 9, 6, -9, 1.2, '#eee'); break;
    case 'potion':
      g.fillStyle = 'rgba(220,230,255,.35)'; g.beginPath(); g.arc(0, 3, 8, 0, TAU); g.fill();
      g.fillStyle = color || '#e0414a'; g.beginPath(); g.arc(0, 4, 6.5, 0, Math.PI); g.lineTo(-6.5, 4); g.fill();
      g.fillStyle = 'rgba(220,230,255,.5)'; g.fillRect(-2.5, -9, 5, 5); g.fillStyle = '#8a5a2c'; g.fillRect(-3, -11, 6, 3); break;
    case 'scroll':
      g.fillStyle = color || '#e8d9a8'; g.fillRect(-8, -7, 16, 14);
      ball(g, -8, 0, 3, '#c8b888'); ball(g, 8, 0, 3, '#c8b888');
      for (let i = -3; i <= 3; i += 3) limb(g, -4, i, 4, i, 1, 'rgba(0,0,0,.35)'); break;
    case 'mug':
      roundRectPath(g, -7, -7, 12, 15, 2); g.fillStyle = '#b07a3a'; g.fill();
      g.strokeStyle = '#b07a3a'; g.lineWidth = 2.6; g.beginPath(); g.arc(6, 0, 4, -1.4, 1.4); g.stroke();
      g.fillStyle = '#fff6e0'; g.beginPath(); g.ellipse(-1, -8, 7, 3, 0, 0, TAU); g.fill(); break;
    case 'sun':
      ball(g, 0, 0, 6, '#ffd35a');
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; limb(g, Math.cos(a) * 8, Math.sin(a) * 8, Math.cos(a) * 11, Math.sin(a) * 11, 2, '#ffd35a'); } break;
    case 'shield':
      polygon(g, [[-8, -9], [8, -9], [8, 1], [0, 10], [-8, 1]], color || '#3f6fb5', '#1a2a40', 1.4);
      limb(g, 0, -7, 0, 6, 2, gold); limb(g, -5, -3, 5, -3, 2, gold); break;
    case 'hammer':
      limb(g, -6, 9, 4, -3, 2.8, wood); polygon(g, [[0, -10], [10, -2], [6, 3], [-4, -5]], '#8c96a6', OUTLINE); break;
    case 'moon':
      g.fillStyle = '#e8e2ff'; g.beginPath(); g.arc(0, 0, 9, 0, TAU); g.fill();
      g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(4, -3, 8, 0, TAU); g.fill(); g.globalCompositeOperation = 'source-over'; break;
    case 'swords':
      limb(g, -8, 8, 8, -8, 2.6, steel); limb(g, 8, 8, -8, -8, 2.6, steel);
      limb(g, -9, 3, -3, 9, 2, gold); limb(g, 9, 3, 3, 9, 2, gold); break;
    case 'bounty':
      g.fillStyle = '#e8d9a8'; g.fillRect(-8, -10, 16, 20); for (let i = -5; i <= 5; i += 3.5) limb(g, -5, i, 5, i, 1, 'rgba(0,0,0,.4)');
      ball(g, 4, 6, 3, '#b0302a'); break;
    case 'bed':
      g.fillStyle = '#8a5a2c'; g.fillRect(-10, 0, 20, 5); g.fillStyle = '#e8e4f0'; g.fillRect(-9, -4, 18, 5);
      g.fillStyle = '#b0302a'; g.fillRect(-2, -5, 11, 6); g.fillStyle = '#fff'; g.fillRect(-9, -7, 6, 4); break;
    case 'stew':
      g.fillStyle = '#7a4a22'; g.beginPath(); g.ellipse(0, 3, 10, 6, 0, 0, Math.PI); g.fill(); g.fillStyle = '#c0782a'; g.beginPath(); g.ellipse(0, 3, 10, 3, 0, 0, TAU); g.fill();
      for (const x of [-4, 0, 4]) limb(g, x, -2, x + 1, -8, 1.2, 'rgba(255,255,255,.5)'); break;
    case 'ankh':
      g.strokeStyle = '#ffd35a'; g.lineWidth = 2.6; g.beginPath(); g.ellipse(0, -5, 4, 5, 0, 0, TAU); g.stroke();
      limb(g, 0, 0, 0, 11, 2.6, '#ffd35a'); limb(g, -6, 3, 6, 3, 2.6, '#ffd35a'); break;
    case 'stairs':
      for (let i = 0; i < 4; i++) { g.fillStyle = `rgb(${120 - i * 20},${110 - i * 18},${130 - i * 20})`; g.fillRect(-10 + i * 3, -8 + i * 5, 20 - i * 6, 4); } break;
    case 'coin':
      ball(g, 0, 0, 8, '#e0b33c'); ball(g, 0, 0, 5.5, '#f0cc5a'); break;
  }
  g.restore();
}

/* ---- painted building parts ---- */

function paintWindow(g, x, y, w, h, arched = false) {
  g.fillStyle = '#2a1a10';
  if (arched) { g.beginPath(); g.moveTo(x - 2, y + h + 2); g.lineTo(x - 2, y + w / 2); g.arc(x + w / 2, y + w / 2, w / 2 + 2, Math.PI, 0); g.lineTo(x + w + 2, y + h + 2); g.closePath(); g.fill(); }
  else g.fillRect(x - 2, y - 2, w + 4, h + 4);
  const grad = g.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, '#ffe08a'); grad.addColorStop(1, '#e0862a');
  g.fillStyle = grad;
  if (arched) { g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, y + w / 2); g.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0); g.lineTo(x + w, y + h); g.closePath(); g.fill(); }
  else g.fillRect(x, y, w, h);
  g.strokeStyle = '#2a1a10'; g.lineWidth = 1.6;
  g.beginPath(); g.moveTo(x + w / 2, y); g.lineTo(x + w / 2, y + h); g.moveTo(x, y + h / 2); g.lineTo(x + w, y + h / 2); g.stroke();
  g.fillStyle = '#4a3020'; g.fillRect(x - 3, y + h + 2, w + 6, 3);
}

function paintDoor(g, x, y, w, h, color = '#5a3a22') {
  g.fillStyle = '#2a1a10'; g.beginPath(); g.moveTo(x - 2, y + h); g.lineTo(x - 2, y + w / 2); g.arc(x + w / 2, y + w / 2, w / 2 + 2, Math.PI, 0); g.lineTo(x + w + 2, y + h); g.closePath(); g.fill();
  g.fillStyle = color; g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, y + w / 2); g.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0); g.lineTo(x + w, y + h); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1;
  for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(x + w * i / 4, y + 4); g.lineTo(x + w * i / 4, y + h); g.stroke(); }
  ball(g, x + w * 0.78, y + h * 0.6, 1.8, '#e0b33c');
}

function paintTimber(g, x, y, w, h, plaster, beam = '#3a2616') {
  g.fillStyle = plaster; g.fillRect(x, y, w, h);
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(0,0,0,${0.03 + hash(i, x, 3) * 0.05})`; g.fillRect(x + hash(i, y, 1) * w, y + hash(i, x, 2) * h, 6, 4); }
  g.strokeStyle = beam; g.lineWidth = 4;
  g.strokeRect(x + 2, y + 2, w - 4, h - 4);
  const posts = Math.max(2, Math.round(w / 45));
  for (let i = 1; i < posts; i++) { g.beginPath(); g.moveTo(x + w * i / posts, y); g.lineTo(x + w * i / posts, y + h); g.stroke(); }
  g.beginPath(); g.moveTo(x, y + h * 0.5); g.lineTo(x + w, y + h * 0.5); g.stroke();
  g.lineWidth = 3;
  for (let i = 0; i < posts; i += 2) { const x0 = x + w * i / posts, x1 = x + w * (i + 1) / posts; g.beginPath(); g.moveTo(x0, y + h * 0.5); g.lineTo(x1, y); g.stroke(); }
}

function paintStone(g, x, y, w, h, base, seed = 1) {
  g.fillStyle = base; g.fillRect(x, y, w, h);
  const rowH = 11;
  for (let r = 0; r * rowH < h; r++) {
    const off = r % 2 ? 11 : 0;
    for (let cx = -off; cx < w; cx += 22) {
      const v = hash(r, cx, seed) * 0.16 - 0.08;
      g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
      g.fillRect(x + Math.max(0, cx) + 1, y + r * rowH + 1, Math.min(20, w - Math.max(0, cx) - 1), rowH - 2);
    }
    g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x, y + r * rowH, w, 1);
  }
}

function paintRoof(g, points, color, rows = 6) {
  polygon(g, points, color, 'rgba(0,0,0,.5)', 1.5);
  const ys = points.map(p => p[1]), top = Math.min(...ys), bottom = Math.max(...ys);
  g.save(); g.beginPath(); g.moveTo(...points[0]); for (const p of points.slice(1)) g.lineTo(...p); g.closePath(); g.clip();
  g.strokeStyle = 'rgba(0,0,0,.22)'; g.lineWidth = 1.2;
  for (let i = 1; i <= rows; i++) { const y = lerp(top, bottom, i / (rows + 1)); g.beginPath(); g.moveTo(0, y); g.lineTo(CONFIG.width, y); g.stroke(); }
  g.restore();
}

function paintHangingSign(g, x, y, icon, color = '#5a3a22') {
  limb(g, x - 22, y - 12, x + 20, y - 12, 3, '#2a1a10');
  limb(g, x - 10, y - 12, x - 10, y - 2, 1, '#888'); limb(g, x + 10, y - 12, x + 10, y - 2, 1, '#888');
  roundRectPath(g, x - 16, y - 3, 32, 26, 4); g.fillStyle = color; g.fill(); g.strokeStyle = '#2a1a10'; g.lineWidth = 2; g.stroke();
  drawIcon(g, icon, x, y + 10, 0.8);
}

function paintChimney(g, x, y, w, h) { paintStone(g, x, y, w, h, '#5a4a52', x); g.fillStyle = '#3a2e34'; g.fillRect(x - 2, y - 3, w + 4, 4); }

/* ---- buildings (back row stands on y = 382, front row on y = 562) ---- */

const BUILDING_PAINTERS = {
  temple(g) {
    paintStone(g, 44, 286, 146, 96, '#8f889c', 3);
    paintRoof(g, [[36, 290], [117, 236], [198, 290]], '#4a4060', 4);
    paintStone(g, 96, 170, 42, 120, '#9a93a8', 4);                                   // bell tower
    paintRoof(g, [[90, 172], [117, 104], [144, 172]], '#4a4060', 5);
    drawIcon(g, 'sun', 117, 96, 0.8);
    g.fillStyle = '#2a2236'; g.beginPath(); g.arc(117, 196, 9, 0, TAU); g.fill();                 // bell opening
    ball(g, 117, 199, 5, '#c9a24a');
    // rose window
    g.fillStyle = '#3a2a1a'; g.beginPath(); g.arc(117, 262, 15, 0, TAU); g.fill();
    const rose = g.createRadialGradient(117, 262, 2, 117, 262, 13); rose.addColorStop(0, '#fff3c0'); rose.addColorStop(0.5, '#ffb347'); rose.addColorStop(1, '#a84a8a');
    g.fillStyle = rose; g.beginPath(); g.arc(117, 262, 13, 0, TAU); g.fill();
    g.strokeStyle = '#3a2a1a'; g.lineWidth = 1.4; for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; g.beginPath(); g.moveTo(117, 262); g.lineTo(117 + Math.cos(a) * 13, 262 + Math.sin(a) * 13); g.stroke(); }
    paintWindow(g, 58, 306, 16, 30, true); paintWindow(g, 160, 306, 16, 30, true);
    paintDoor(g, 104, 322, 26, 60, '#6a4a2a');
    g.fillStyle = '#7a7486'; g.fillRect(92, 380, 50, 4); g.fillRect(86, 384, 62, 4);
  },
  guild(g) {
    paintTimber(g, 222, 282, 144, 100, '#cbb48a');
    paintRoof(g, [[212, 284], [240, 240], [348, 240], [376, 284]], '#7a3a2a', 4);
    paintChimney(g, 336, 222, 14, 24);
    paintWindow(g, 236, 296, 20, 18); paintWindow(g, 330, 296, 20, 18); paintWindow(g, 283, 294, 22, 20);
    paintDoor(g, 280, 334, 28, 48);
    // banners
    for (const x of [244, 336]) { g.fillStyle = '#2a4a7a'; g.fillRect(x - 7, 324, 14, 30); polygon(g, [[x - 7, 354], [x + 7, 354], [x, 346]], '#cbb48a'); drawIcon(g, 'swords', x, 336, 0.42); }
    // notice board
    g.fillStyle = '#5a3a22'; g.fillRect(372, 340, 4, 42); g.fillRect(396, 340, 4, 42); g.fillStyle = '#7a5232'; g.fillRect(366, 330, 40, 26);
    g.fillStyle = '#e8d9a8'; g.fillRect(370, 334, 10, 12); g.fillRect(384, 336, 9, 10); g.fillRect(395, 333, 8, 13);
  },
  inn(g) {
    paintTimber(g, 394, 258, 214, 124, '#d8c49a');
    paintRoof(g, [[382, 260], [414, 212], [588, 212], [620, 260]], '#4a5a3a', 5);
    paintChimney(g, 566, 186, 18, 32);
    for (const x of [412, 456, 540, 584]) paintWindow(g, x, 270, 18, 20);
    for (const x of [412, 584]) paintWindow(g, x, 326, 18, 22);
    paintWindow(g, 452, 326, 26, 22); paintWindow(g, 524, 326, 26, 22);
    paintDoor(g, 486, 324, 30, 58, '#6a3a1a');
    paintHangingSign(g, 410, 232, 'mug', '#6a3a1a');
    // barrels
    for (const x of [600, 614]) { g.fillStyle = '#7a4a22'; g.fillRect(x - 6, 362, 12, 20); g.fillStyle = '#3a2410'; g.fillRect(x - 6, 366, 12, 2); g.fillRect(x - 6, 376, 12, 2); }
  },
  training(g) {
    paintStone(g, 636, 290, 150, 92, '#7c7486', 7);
    for (let x = 636; x < 786; x += 18) { g.fillStyle = '#7c7486'; g.fillRect(x, 278, 11, 13); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x, 290, 11, 1); }
    paintDoor(g, 692, 316, 38, 66, '#5a2a1a');
    for (const x of [654, 768]) { g.fillStyle = '#8a2a2a'; g.fillRect(x - 9, 300, 18, 46); polygon(g, [[x - 9, 346], [x + 9, 346], [x, 336]], '#7c7486'); drawIcon(g, 'swords', x, 316, 0.5); }
    roundRectPath(g, 696, 294, 30, 18, 3); g.fillStyle = '#3a2a2a'; g.fill(); drawIcon(g, 'shield', 711, 303, 0.55, '#8a2a2a');
    // training dummy
    limb(g, 610, 382, 610, 350, 3, '#6b4a2a'); limb(g, 600, 358, 620, 358, 3, '#6b4a2a'); ball(g, 610, 345, 6, '#c8a870'); g.fillStyle = '#b8985a'; g.fillRect(604, 351, 12, 16);
  },
  emporium(g) {
    paintTimber(g, 812, 290, 128, 92, '#4a3a6a', '#24183a');
    paintRoof(g, [[802, 292], [876, 236], [950, 292]], '#5a2c8c', 4);
    paintStone(g, 928, 214, 38, 168, '#5a5070', 9);                                   // wizard tower
    paintRoof(g, [[920, 216], [947, 150], [974, 216]], '#3e1d66', 4);
    ball(g, 947, 150, 3, '#ffd35a');
    const glass = g.createRadialGradient(947, 250, 2, 947, 250, 12); glass.addColorStop(0, '#e8f6ff'); glass.addColorStop(1, '#5a7aff');
    g.fillStyle = '#1a1030'; g.beginPath(); g.arc(947, 250, 11, 0, TAU); g.fill(); g.fillStyle = glass; g.beginPath(); g.arc(947, 250, 9, 0, TAU); g.fill();
    paintWindow(g, 826, 306, 22, 24, true); paintWindow(g, 900, 306, 18, 24, true);
    paintDoor(g, 860, 328, 28, 54, '#3a2450');
    paintHangingSign(g, 832, 270, 'moon', '#3a2450');
    // crystals by the door
    for (const [x, c] of [[852, '#7ad8ff'], [898, '#c08aff']]) polygon(g, [[x - 4, 382], [x, 366], [x + 4, 382]], c, 'rgba(0,0,0,.4)');
  },
  forge(g) {
    g.fillStyle = '#2a1e1a'; g.fillRect(30, 466, 196, 96);                                // open-fronted shed
    paintStone(g, 30, 466, 52, 96, '#5a4a48', 11);
    paintRoof(g, [[18, 470], [40, 428], [222, 428], [240, 470]], '#3a3a48', 4);
    paintChimney(g, 46, 396, 22, 40);
    // hearth (glow animated separately)
    g.fillStyle = '#3a2a24'; g.fillRect(36, 520, 40, 42); g.fillStyle = '#1a0e08'; g.fillRect(42, 528, 28, 20);
    for (const x of [98, 212]) { g.fillStyle = '#4a3020'; g.fillRect(x - 4, 470, 8, 92); }
    // anvil
    polygon(g, [[120, 532], [160, 532], [156, 540], [148, 540], [148, 552], [154, 562], [126, 562], [132, 552], [132, 540], [118, 538]], '#4a4a56', 'rgba(0,0,0,.5)');
    // weapon rack
    limb(g, 176, 492, 206, 492, 2.4, '#6b4a2a');
    for (const x of [182, 192, 202]) limb(g, x, 492, x - 1, 548, 2.2, '#cfd6db');
    paintHangingSign(g, 238, 448, 'hammer', '#4a3020');
  },
  armory(g) {
    paintTimber(g, 258, 474, 164, 88, '#b8a888');
    paintRoof(g, [[246, 476], [270, 434], [410, 434], [434, 476]], '#3a4a5a', 4);
    paintWindow(g, 272, 492, 34, 26);
    paintDoor(g, 330, 506, 28, 56, '#4a3a2a');
    roundRectPath(g, 372, 486, 36, 34, 4); g.fillStyle = '#2a2a36'; g.fill(); drawIcon(g, 'shield', 390, 503, 1.05, '#8a2a2a');
    // armour stand
    limb(g, 444, 562, 444, 512, 2.4, '#6b4a2a');
    polygon(g, [[432, 516], [456, 516], [454, 540], [434, 540]], '#9aa6b6', 'rgba(0,0,0,.5)');
    g.fillStyle = '#c8d0dc'; g.beginPath(); g.arc(444, 508, 7, Math.PI, 0); g.fill(); g.fillRect(437, 508, 14, 3);
  },
  gate(g) {
    // rocky mound
    polygon(g, [[760, 562], [772, 470], [806, 418], [858, 398], [914, 404], [956, 430], [982, 480], [990, 562]], '#4a4250', 'rgba(0,0,0,.5)', 2);
    for (let i = 0; i < 18; i++) { const x = 776 + hash(i, 1, 4) * 200, y = 430 + hash(i, 2, 4) * 120; g.fillStyle = `rgba(0,0,0,${0.12 + hash(i, 3, 4) * 0.15})`; g.beginPath(); g.ellipse(x, y, 10 + hash(i, 5, 4) * 14, 6 + hash(i, 6, 4) * 8, 0, 0, TAU); g.fill(); }
    // arch
    paintStone(g, 828, 452, 100, 110, '#6a6276', 13);
    g.fillStyle = '#060508'; g.beginPath(); g.moveTo(846, 562); g.lineTo(846, 492); g.arc(878, 492, 32, Math.PI, 0); g.lineTo(910, 562); g.closePath(); g.fill();
    const depth = g.createLinearGradient(0, 470, 0, 562); depth.addColorStop(0, 'rgba(60,40,90,.25)'); depth.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = depth; g.fill();
    // raised portcullis
    g.strokeStyle = '#2a2a30'; g.lineWidth = 2.4;
    for (let x = 850; x <= 906; x += 8) { g.beginPath(); g.moveTo(x, 462); g.lineTo(x, 484); g.stroke(); }
    g.beginPath(); g.moveTo(846, 470); g.lineTo(910, 470); g.moveTo(846, 480); g.lineTo(910, 480); g.stroke();
    for (let i = 0; i < 4; i++) { g.fillStyle = `rgb(${70 - i * 14},${64 - i * 13},${76 - i * 14})`; g.fillRect(852 + i * 4, 548 - i * 7, 52 - i * 8, 6); }   // steps down
    // torch brackets (flames animated)
    for (const x of [822, 934]) { g.fillStyle = '#3a2a1a'; g.fillRect(x - 2, 492, 4, 16); g.fillRect(x - 5, 490, 10, 4); }
    roundRectPath(g, 840, 428, 76, 20, 4); g.fillStyle = '#2a2230'; g.fill(); g.strokeStyle = '#6a6276'; g.lineWidth = 1.5; g.stroke();
  },
};

function paintTownBack() {
  const c = document.createElement('canvas');
  c.width = CONFIG.width * CONFIG.pixelRatio; c.height = CONFIG.height * CONFIG.pixelRatio;
  const g = c.getContext('2d'); g.scale(CONFIG.pixelRatio, CONFIG.pixelRatio);
  // dusk sky
  const sky = g.createLinearGradient(0, 0, 0, 380);
  sky.addColorStop(0, '#120e26'); sky.addColorStop(0.55, '#2e2148'); sky.addColorStop(1, '#6a4058');
  g.fillStyle = sky; g.fillRect(0, 0, CONFIG.width, 400);
  for (let i = 0; i < 120; i++) { const x = hash(i, 1, 50) * CONFIG.width, y = hash(i, 2, 50) * 260; g.fillStyle = `rgba(255,255,255,${0.2 + hash(i, 3, 50) * 0.6})`; g.fillRect(x, y, hash(i, 4, 50) > 0.9 ? 2 : 1, hash(i, 4, 50) > 0.9 ? 2 : 1); }
  softGlow(g, 680, 86, 70, 'rgba(255,240,210,.25)');
  ball(g, 680, 86, 22, '#f4ecd8'); ball(g, 672, 80, 5, 'rgba(0,0,0,.06)'); ball(g, 688, 94, 4, 'rgba(0,0,0,.06)');
  // mountains, far then near
  for (const [base, color, seed, amp] of [[300, '#2a2040', 61, 90], [330, '#221a34', 62, 60]]) {
    g.fillStyle = color; g.beginPath(); g.moveTo(0, 400);
    for (let x = 0; x <= CONFIG.width; x += 40) g.lineTo(x, base - hash(x, seed, 5) * amp);
    g.lineTo(CONFIG.width, 400); g.closePath(); g.fill();
  }
  // town wall
  paintStone(g, 0, 352, CONFIG.width, 32, '#3a3240', 70);
  for (let x = 0; x < CONFIG.width; x += 24) { g.fillStyle = '#3a3240'; g.fillRect(x, 344, 14, 10); }
  // plaza cobbles
  const ground = g.createLinearGradient(0, 380, 0, CONFIG.height);
  ground.addColorStop(0, '#3a3238'); ground.addColorStop(1, '#4e4448');
  g.fillStyle = ground; g.fillRect(0, 380, CONFIG.width, CONFIG.height - 380);
  for (let y = 384, row = 0; y < CONFIG.height; row++) {
    const h = 5 + (y - 380) * 0.04, w = h * 2.2;
    for (let x = (row % 2) * w / 2 - w; x < CONFIG.width; x += w) {
      g.fillStyle = `rgba(${hash(x | 0, row, 9) > 0.5 ? '255,255,255' : '0,0,0'},${0.04 + hash(x | 0, row, 8) * 0.06})`;
      g.beginPath(); g.ellipse(x + w / 2, y + h / 2, w / 2 - 1, h / 2 - 0.5, 0, 0, TAU); g.fill();
    }
    y += h;
  }
  // road to the gate
  g.fillStyle = 'rgba(120,100,80,.18)'; g.beginPath(); g.moveTo(560, 400); g.quadraticCurveTo(760, 480, 880, 562); g.lineTo(830, 562); g.quadraticCurveTo(720, 490, 540, 410); g.closePath(); g.fill();
  for (const f of FACILITIES.filter(f => f.rect.y + f.rect.h < 390)) BUILDING_PAINTERS[f.id](g);
  // lamp posts (flames animated)
  for (const x of [196, 626]) { g.fillStyle = '#1e1a24'; g.fillRect(x - 2, 352, 4, 40); g.fillRect(x - 6, 348, 12, 5); }
  return c;
}

function paintTownFront() {
  const c = document.createElement('canvas');
  c.width = CONFIG.width * CONFIG.pixelRatio; c.height = CONFIG.height * CONFIG.pixelRatio;
  const g = c.getContext('2d'); g.scale(CONFIG.pixelRatio, CONFIG.pixelRatio);
  for (const f of FACILITIES.filter(f => f.rect.y + f.rect.h >= 390)) BUILDING_PAINTERS[f.id](g);
  // well in the plaza
  g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(600, 528, 40, 10, 0, 0, TAU); g.fill();
  paintStone(g, 568, 498, 64, 28, '#6a6276', 21);
  g.fillStyle = '#7a7286'; g.beginPath(); g.ellipse(600, 498, 32, 8, 0, 0, TAU); g.fill();
  g.fillStyle = '#16202e'; g.beginPath(); g.ellipse(600, 498, 26, 5.5, 0, 0, TAU); g.fill();
  for (const x of [572, 628]) { g.fillStyle = '#5a3a22'; g.fillRect(x - 2, 452, 4, 46); }
  paintRoof(g, [[562, 458], [600, 436], [638, 458]], '#6a3a2a', 2);
  limb(g, 600, 458, 600, 476, 1, '#aaa'); g.fillStyle = '#6b4a2a'; g.fillRect(595, 476, 10, 8);
  return c;
}

/* ---- animated town details ---- */

function drawSmoke(x, y, now, seed) {
  for (let i = 0; i < 6; i++) {
    const t = ((now / 2600 + i / 6 + seed) % 1);
    const px = x + Math.sin(t * 6 + seed * 10) * 8 + t * 18, py = y - t * 70, r = 5 + t * 16;
    ctx.fillStyle = `rgba(150,140,160,${0.28 * (1 - t)})`;
    ctx.beginPath(); ctx.arc(px, py, r, 0, TAU); ctx.fill();
  }
}

function drawFlame(x, y, now, size = 1) {
  const f = 1 + Math.sin(now / 70 + x) * 0.15 + Math.sin(now / 41 + y) * 0.1;
  softGlow(ctx, x, y - 4, 34 * size, 'rgba(255,170,70,.35)');
  ctx.fillStyle = '#ff7a2a'; ctx.beginPath(); ctx.ellipse(x, y - 4 * size, 4 * size, 8 * size * f, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#ffd35a'; ctx.beginPath(); ctx.ellipse(x, y - 2 * size, 2 * size, 4.5 * size * f, 0, 0, TAU); ctx.fill();
}

function drawTownAnimations(now, front) {
  if (!front) {
    drawSmoke(575, 182, now, 0.1);
    drawSmoke(343, 220, now, 0.5);
    for (const x of [196, 626]) drawFlame(x, 348, now, 0.8);
    // fireflies over the plaza
    for (let i = 0; i < 10; i++) {
      const x = 260 + hash(i, 1, 30) * 500 + Math.sin(now / 900 + i) * 30, y = 360 + hash(i, 2, 30) * 80 + Math.cos(now / 700 + i * 2) * 14;
      const a = 0.4 + 0.4 * Math.sin(now / 300 + i * 3);
      softGlow(ctx, x, y, 6, `rgba(220,255,140,${a * 0.6})`); ball(ctx, x, y, 1.2, `rgba(240,255,190,${a})`);
    }
    return;
  }
  drawSmoke(57, 392, now, 0.3);
  // forge fire, flickering
  const glow = 0.75 + 0.25 * Math.sin(now / 90) * Math.sin(now / 53);
  softGlow(ctx, 56, 540, 70, `rgba(255,120,40,${0.45 * glow})`);
  ctx.fillStyle = `rgba(255,${150 + 60 * glow | 0},60,1)`; ctx.fillRect(44, 532, 24, 14);
  ctx.fillStyle = '#ffe08a'; ctx.fillRect(50, 536, 12, 6);
  for (let i = 0; i < 5; i++) {                                                         // sparks from the chimney
    const t = (now / 1400 + i / 5) % 1;
    ball(ctx, 57 + Math.sin(t * 9 + i) * 10, 392 - t * 60, 1.4, `rgba(255,${180 - t * 100 | 0},60,${1 - t})`);
  }
  for (const x of [822, 934]) drawFlame(x, 490, now, 1);
}

function drawTownFolk(now) {
  for (const f of [...town.folk].sort((a, b) => a.y - b.y)) {
    const walking = f.pause <= 0;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(f.x, f.y, 10 * f.size, 3.5 * f.size, 0, 0, TAU); ctx.fill();
    ctx.translate(f.x, f.y); ctx.scale(f.size * f.dir, f.size);
    drawFigure(ctx, FOLK_LOOKS[f.look], { walk: walking ? Math.sin(now / 70 + f.x) * 3 : 0, breathe: Math.sin(now / 400 + f.y) * 0.6, swing: 0, t: now / 1000, seed: f.x * 0.37 + f.y });
    ctx.restore();
  }
}

function hoveredFacility() {
  if (town.open || sheet.open) return null;
  const front = FACILITIES.filter(f => f.rect.y + f.rect.h >= 390), back = FACILITIES.filter(f => f.rect.y + f.rect.h < 390);
  return [...front, ...back].find(f => pointInRect(pointer, f.rect)) || null;
}

function drawTown(now) {
  if (!town.layers) town.layers = { back: paintTownBack(), front: paintTownFront() };
  UI.begin();
  ctx.drawImage(town.layers.back, 0, 0, CONFIG.width, CONFIG.height);
  drawTownAnimations(now, false);
  drawTownFolk(now);
  ctx.drawImage(town.layers.front, 0, 0, CONFIG.width, CONFIG.height);
  drawTownAnimations(now, true);

  const hovered = hoveredFacility();
  for (const f of FACILITIES) UI.area(f.rect, { onClick: () => openFacility(f.id), enabled: !town.open && !sheet.open });
  if (hovered) {
    const { x, y, w, h } = hovered.rect;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    softGlow(ctx, x + w / 2, y + h * 0.6, Math.max(w, h) * 0.75, 'rgba(255,200,120,.16)');
    ctx.restore();
    ctx.font = font(16, 800);
    const tw = Math.max(ctx.measureText(hovered.name).width, 120) + 28, tx = clamp(x + w / 2 - tw / 2, 8, CONFIG.width - tw - 8), ty = Math.max(54, y - 46);
    roundRectPath(ctx, tx, ty, tw, 40, 8); ctx.fillStyle = 'rgba(16,12,24,.92)'; ctx.fill(); ctx.strokeStyle = COLOR.gold; ctx.lineWidth = 1.5; ctx.stroke();
    drawText(hovered.name, tx + tw / 2, ty + 18, { size: 15, color: COLOR.gold, align: 'center', weight: 800 });
    drawText(hovered.tagline, tx + tw / 2, ty + 33, { size: 11, color: COLOR.text, align: 'center', weight: 500 });
  }

  drawTownHud(now);
  if (town.toast && now < town.toast.until && !town.open) drawToast(town.toast, now, CONFIG.width / 2, 548);
  if (town.open) drawFacility(now);
  if (sheet.open) drawSheet(now);
  UI.drawTip();
}

function drawToast(toast, now, cx, y) {
  ctx.globalAlpha = clamp((toast.until - now) / 400, 0, 1);
  ctx.font = font(15, 600);
  const tw = ctx.measureText(toast.text).width + 32;
  roundRectPath(ctx, cx - tw / 2, y - 24, tw, 36, 8);
  ctx.fillStyle = 'rgba(12,10,20,.9)'; ctx.fill(); ctx.strokeStyle = '#5b4f7c'; ctx.lineWidth = 1.5; ctx.stroke();
  drawText(toast.text, cx, y - 1, { size: 15, color: '#fff', align: 'center' });
  ctx.globalAlpha = 1;
}

function drawTownHud(now) {
  const top = ctx.createLinearGradient(0, 0, 0, 52); top.addColorStop(0, 'rgba(8,6,14,.85)'); top.addColorStop(1, 'rgba(8,6,14,0)');
  ctx.fillStyle = top; ctx.fillRect(0, 0, CONFIG.width, 52);
  drawText('EMBERFALL', 20, 31, { size: 22, color: COLOR.title, weight: 800 });
  const progress = party.deepest ? `Deepest: depth ${party.deepest} of ${FINAL_DEPTH}` : 'The dungeon awaits';
  drawText(party.ascension ? `${progress} · Ascension ${party.ascension}` : progress, 160, 30, { size: 13, color: party.ascension ? '#ff9a5a' : COLOR.muted });
  drawIcon(ctx, 'coin', 742, 25, 0.8);
  drawText(`${party.gold} gold`, 756, 30, { size: 16, color: COLOR.gold, weight: 800 });
  drawText(SAVE_STATUS_TEXT[Save.status] || '', 600, 30, { size: 11, color: COLOR.faint, align: 'right', weight: 500 });
  UI.button({ x: 900, y: 12, w: 80, h: 28 }, 'Menu', { onClick: () => { screen = 'menu'; town.open = null; closeSheet(); }, size: 13 });
  UI.button({ x: 612, y: 12, w: 118, h: 28 }, 'Heroes (C)', { onClick: () => openSheet(), size: 13,
    tip: { title: 'Heroes & Inventory', body: 'Each hero\'s stats, skill and equipped gear, plus the shared party inventory.' } });

  // party strip
  ctx.fillStyle = 'rgba(8,6,14,.82)'; ctx.fillRect(0, 578, CONFIG.width, 62);
  ctx.strokeStyle = COLOR.border; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, 578); ctx.lineTo(CONFIG.width, 578); ctx.stroke();
  for (let i = 0; i < PARTY_SIZE; i++) {
    const hero = activeHeroes()[i], x = 14 + i * 178;
    if (!hero) { drawText('Empty slot · recruit at the Guild', x + 6, 614, { size: 11, color: COLOR.faint, weight: 500 }); continue; }
    UI.area({ x, y: 580, w: 172, h: 58 }, { onClick: () => openSheet(hero.id), tip: { title: `${hero.name}`, body: 'Click to see stats and gear.' } });
    const fallen = hero.hp <= 0;
    ctx.save(); ctx.globalAlpha = fallen ? 0.35 : 1; ctx.translate(x + 18, 630); ctx.scale(0.62, 0.62); drawFigure(ctx, LOOKS[hero.cls], fallen ? undefined : idlePose(performance.now(), x * 0.13)); ctx.restore();
    drawText(`${hero.name}`, x + 40, 598, { size: 13, color: fallen ? COLOR.muted : '#fff', weight: 700 });
    const ready = canTrain(hero) || pendingPerk(hero);
    drawText(`Lv ${hero.level}${ready ? ' ▲' : ''}`, x + 162, 598, { size: 11, color: ready ? COLOR.gold : COLOR.muted, align: 'right' });
    const frac = hero.hp / hero.maxHp;
    ctx.fillStyle = '#000'; ctx.fillRect(x + 40, 606, 122, 7);
    ctx.fillStyle = COLOR.heroHp[frac > 0.5 ? 0 : frac > 0.25 ? 1 : 2]; ctx.fillRect(x + 40, 606, 122 * frac, 7);
    drawText(fallen ? 'Fallen: visit the Temple' : `${hero.hp} / ${hero.maxHp} HP`, x + 40, 627, { size: 10.5, color: fallen ? '#ff8a7a' : COLOR.muted, weight: 500 });
  }
  const items = party.items;
  drawIcon(ctx, 'potion', 740, 608, 0.75, CONSUMABLES.potion.color); drawText(`${items.potion}`, 752, 614, { size: 13, color: '#fff' });
  drawIcon(ctx, 'potion', 790, 608, 0.75, CONSUMABLES.greater.color); drawText(`${items.greater}`, 802, 614, { size: 13, color: '#fff' });
  drawIcon(ctx, 'scroll', 840, 608, 0.7); drawText(`${items.recall}`, 854, 614, { size: 13, color: '#fff' });
  drawText(town.open ? '' : 'Click a building to enter', 986, 614, { size: 11, color: COLOR.faint, align: 'right', weight: 500 });
}
