'use strict';
/* =========================================================================
   19. FACILITY SCREENS
   Immediate-mode UI: buttons register themselves while drawing, and clicks
   are matched against the last frame's buttons.
   ========================================================================= */

const UI = {
  targets: [], tip: null,
  begin() { this.targets = []; this.tip = null; },
  area(rect, { onClick, enabled = true, tip = null, sound = true } = {}) {
    this.targets.push({ rect, onClick, enabled, sound });
    if (tip && pointInRect(pointer, rect)) this.tip = tip;
  },
  button(rect, label, { enabled = true, onClick, tip = null, kind = 'normal', size = 14 } = {}) {
    const hover = enabled && pointInRect(pointer, rect);
    roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 7);
    ctx.fillStyle = !enabled ? '#17131f'
      : kind === 'primary' ? (hover ? '#6a5224' : '#4a3a1a')
      : kind === 'active' ? '#41355f'
      : hover ? '#3a2f52' : '#251f35';
    ctx.fill();
    ctx.strokeStyle = !enabled ? '#2b2538' : kind === 'primary' || kind === 'active' || hover ? COLOR.gold : '#5b4f7c';
    ctx.lineWidth = 1.6; ctx.stroke();
    ctx.globalAlpha = enabled ? 1 : 0.45;
    drawText(label, rect.x + rect.w / 2, rect.y + rect.h / 2 + size * 0.36, { size, color: '#fff', align: 'center', weight: 700 });
    ctx.globalAlpha = 1;
    this.area(rect, { onClick, enabled, tip });
    if (tip && !enabled && pointInRect(pointer, rect)) this.tip = tip;
  },
  click(p) {
    for (let i = this.targets.length - 1; i >= 0; i--) {
      const t = this.targets[i];
      if (pointInRect(p, t.rect)) { if (t.enabled && t.onClick) { if (t.sound !== false) Sound.play('click'); t.onClick(); } return true; }
    }
    return false;
  },
  drawTip() {
    if (!this.tip) return;
    const { title, body } = this.tip;
    const lines = wrapLines(body, 260);
    ctx.font = font(13, 700);
    const width = Math.min(300, Math.max(ctx.measureText(title).width, ...lines.map(l => { ctx.font = font(12, 500); return ctx.measureText(l).width; })) + 22);
    const height = 30 + lines.length * 15;
    const x = Math.min(pointer.x + 16, CONFIG.width - width - 8), y = Math.min(pointer.y + 16, CONFIG.height - height - 8);
    roundRectPath(ctx, x, y, width, height, 8);
    ctx.fillStyle = 'rgba(12,10,20,.96)'; ctx.fill(); ctx.strokeStyle = '#5b4f7c'; ctx.lineWidth = 1.5; ctx.stroke();
    drawText(title, x + 11, y + 18, { color: '#fff', weight: 700 });
    lines.forEach((l, i) => drawText(l, x + 11, y + 36 + i * 15, { size: 12, color: '#b6aecb', weight: 500 }));
  },
};

/* ---- shopkeepers ---- */

const KEEPER_LOOKS = {
  smith: { skin: '#d9a27a', tunic: '#4a3a2e', sleeve: '#d9a27a', legs: '#3a3030', boots: '#2a1e14', build: 1.3,
    torso(g) { polygon(g, [[-7, -26], [7, -26], [8, -10], [-8, -10]], '#6b4a2a', OUTLINE); },
    face(g) { ball(g, 3.2, -37.5, 1.1, '#20140c'); ball(g, 6.6, -37.5, 1.1, '#20140c'); polygon(g, [[-3, -35], [9, -35], [8, -29], [3, -25], [-2, -29]], '#a0522d'); },
    hat(g) { g.fillStyle = '#a0522d'; g.beginPath(); g.arc(-2, -42, 4, 0, TAU); g.fill(); },
    weapon(g) { limb(g, 0, -1, 4, 12, 2.4, '#6b4a2a'); polygon(g, [[-1, 11], [9, 9], [10, 15], [0, 17]], '#5a5a66', OUTLINE); } },
  armorer: { skin: '#e8bf98', tunic: '#7a8494', sleeve: '#8c9bb0', legs: '#3a3a48', boots: '#2a1e14', build: 1.15,
    hat(g) { g.fillStyle = '#9aa6b6'; g.beginPath(); g.arc(1, -39, 9, Math.PI, 0); g.fill(); g.fillStyle = '#7a8494'; g.fillRect(-8.5, -40, 19, 2.4); },
    face(g) { ball(g, 3.2, -37, 1.1, '#20140c'); ball(g, 6.6, -37, 1.1, '#20140c'); limb(g, 2, -32.5, 7, -32.5, 1.4, '#8a5a3a'); },
    front(g) { polygon(g, [[-3, -27], [8, -27], [8, -18], [2.5, -12], [-3, -18]], '#8a2a2a', '#3a1010', 1.4); limb(g, 2.5, -25, 2.5, -15, 1.6, '#e0b33c'); } },
  enchantress: { skin: '#f2d4c0', tunic: '#3a2a6a', sleeve: '#2e2258', robe: true, eyes: '#5ac8ff',
    torso(g) { for (const [x, y] of [[-3, -20], [4, -12], [-5, -7], [3, -24]]) ball(g, x, y, 0.9, '#ffd35a'); },
    hat(g) { g.fillStyle = '#c0c0d8'; g.beginPath(); g.moveTo(-7, -40); g.quadraticCurveTo(-12, -26, -8, -16); g.lineTo(-4, -30); g.closePath(); g.fill();
      polygon(g, [[-7, -42], [9, -42], [-2, -58]], '#3a2a6a', OUTLINE); g.fillStyle = '#2e2258'; g.beginPath(); g.ellipse(1, -42, 11, 2.8, 0, 0, TAU); g.fill(); },
    weapon(g) { limb(g, 0, 2, 3, -12, 1.8, '#e8e2ff'); softGlow(g, 3, -13, 7, 'rgba(120,200,255,.9)'); ball(g, 3, -13, 1.8, '#fff'); } },
  innkeeper: { skin: '#f0c0a0', tunic: '#8a4a2a', sleeve: '#d8c4a0', legs: '#4a3a2a', boots: '#2a1e14', build: 1.35,
    torso(g) { polygon(g, [[-6, -24], [6, -24], [7, -8], [-7, -8]], '#f0ead8', OUTLINE); },
    hat(g) { g.fillStyle = '#c8c0b8'; g.beginPath(); g.arc(1, -40, 8.6, Math.PI * 0.95, Math.PI * 2.05); g.fill(); ball(g, -6, -42, 3.4, '#c8c0b8'); },
    weapon(g) { roundRectPath(g, -2, -9, 8, 10, 1.5); g.fillStyle = '#b07a3a'; g.fill(); g.fillStyle = '#fff6e0'; g.beginPath(); g.ellipse(2, -9, 4.5, 2, 0, 0, TAU); g.fill(); } },
  priestess: { skin: '#f0d0b8', tunic: '#e8e4f0', sleeve: '#d8d4e4', robe: true,
    torso(g) { limb(g, 0, -28, 0, -3, 2, '#e0b33c'); g.fillStyle = '#e0b33c'; g.fillRect(-7, -17, 14, 2); },
    hat(g) { g.strokeStyle = 'rgba(255,215,100,.85)'; g.lineWidth = 1.6; g.beginPath(); g.ellipse(1, -47, 8, 2.4, 0, 0, TAU); g.stroke();
      g.fillStyle = '#f4f0fa'; g.beginPath(); g.arc(1, -38, 9.4, Math.PI * 0.8, Math.PI * 2.2); g.lineTo(-8, -26); g.closePath(); g.fill(); g.strokeStyle = OUTLINE; g.lineWidth = 1; g.stroke();
      g.fillStyle = '#f0d0b8'; g.beginPath(); g.ellipse(3.5, -36.5, 4.6, 5.4, 0, 0, TAU); g.fill(); ball(g, 3, -37, 0.9, '#20140c'); ball(g, 6, -37, 0.9, '#20140c'); },
    face() {},
    weapon(g) { limb(g, 0, 12, 1, -26, 2.2, '#e0b33c'); drawIcon(g, 'sun', 1, -30, 0.45); } },
  guildmaster: { skin: '#dcae88', tunic: '#2e4a6a', sleeve: '#2a4060', legs: '#3a3428', boots: '#2a1e14', build: 1.1,
    back(g) { polygon(g, [[-6, -28], [-1, -28], [-5, -2], [-14, -4]], '#6a2a2a'); },
    hat(g) { g.fillStyle = '#5a3a22'; g.beginPath(); g.ellipse(1, -43, 11, 3, -0.1, 0, TAU); g.fill(); g.beginPath(); g.arc(1, -43, 7, Math.PI, 0); g.fill();
      g.strokeStyle = '#e8e4d0'; g.lineWidth = 2; g.beginPath(); g.moveTo(-4, -45); g.quadraticCurveTo(-12, -54, -14, -46); g.stroke(); },
    face(g) { ball(g, 3.2, -37.5, 1.1, '#20140c'); limb(g, 5, -39, 8, -36, 2.2, '#20140c'); limb(g, 2, -32, 7, -32.5, 1.4, '#6a4a2a'); },
    weapon(g) { g.fillStyle = '#e8d9a8'; g.fillRect(-2, -4, 10, 4); ball(g, -2, -2, 2, '#c8b888'); ball(g, 8, -2, 2, '#c8b888'); } },
  trainer: { skin: '#d9a27a', tunic: '#8a2a2a', sleeve: '#9aa6b6', legs: '#3a3030', boots: '#2a1e14', build: 1.25,
    torso(g) { polygon(g, [[4, -30], [12, -29], [11, -24], [4, -25]], '#9aa6b6', OUTLINE); g.fillStyle = '#3a2a1a'; g.fillRect(-9, -17, 18, 3); },
    hat(g) { g.fillStyle = '#b8b0a8'; g.beginPath(); g.arc(1, -40, 8.4, Math.PI * 1.05, Math.PI * 1.95); g.fill(); },
    face(g) { ball(g, 3.2, -37.5, 1.1, '#20140c'); g.fillStyle = '#1a1a1a'; g.beginPath(); g.ellipse(6.6, -37.5, 2, 1.8, 0, 0, TAU); g.fill(); limb(g, -4, -40, 9, -36, 0.8, '#1a1a1a');
      limb(g, 1.5, -33, 8, -33, 2, '#b8b0a8'); },
    weapon(g) { limb(g, 0, 0, 5, -17, 3, '#a87a4a'); limb(g, -2.5, 0.8, 2.5, -0.8, 2, '#6b4a2a'); } },
  guard: { ...FOLK_LOOKS.townguard, build: 1.1 },
};

/* ---- facility screen frame ---- */

const SHOP = { x: 40, y: 52, w: 920, h: 556, contentX: 320, contentW: 624 };

/** The free stable rest: heals a share of max HP, then needs a real-time cooldown (saved as party.stableReadyAt). */
const STABLE_HEAL = 0.3;
const STABLE_COOLDOWN_MS = 5 * 60 * 1000;
const formatWait = ms => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function drawFacility(now) {
  const f = facilityById(town.open);
  ctx.fillStyle = 'rgba(5,3,10,.74)'; ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);
  UI.area({ x: 0, y: 0, w: CONFIG.width, h: CONFIG.height }, { enabled: false });      // block clicks on the town behind
  roundRectPath(ctx, SHOP.x, SHOP.y, SHOP.w, SHOP.h, 14);
  ctx.fillStyle = '#14101d'; ctx.fill(); ctx.strokeStyle = '#4a3f63'; ctx.lineWidth = 2; ctx.stroke();

  // keeper's alcove
  const a = { x: 52, y: 64, w: 252, h: 532 };
  ctx.save(); roundRectPath(ctx, a.x, a.y, a.w, a.h, 10); ctx.clip();
  const bg = ctx.createLinearGradient(0, a.y, 0, a.y + a.h); bg.addColorStop(0, f.interior[0]); bg.addColorStop(1, f.interior[1]);
  ctx.fillStyle = bg; ctx.fillRect(a.x, a.y, a.w, a.h);
  softGlow(ctx, a.x + a.w / 2, 330, 160, 'rgba(255,190,110,.18)');
  for (let i = 0; i < 6; i++) { ctx.fillStyle = 'rgba(0,0,0,.12)'; ctx.fillRect(a.x, 250 + i * 30, a.w, 1); }    // back wall planks
  ctx.translate(a.x + a.w / 2 + 6, 446);
  ctx.scale(3.1, 3.1);
  drawFigure(ctx, KEEPER_LOOKS[f.keeper], { walk: 0, breathe: Math.sin(now / 500) * 0.8, swing: 0, t: now / 1000, seed: 7 });
  ctx.restore();
  // counter
  const wood = ctx.createLinearGradient(0, 430, 0, 500); wood.addColorStop(0, '#7a4e2a'); wood.addColorStop(1, '#4a2e18');
  ctx.fillStyle = wood; ctx.fillRect(a.x, 432, a.w, 70);
  ctx.fillStyle = '#9a6a3a'; ctx.fillRect(a.x, 428, a.w, 8);
  const props = { temple: ['ankh', 'sun'], guild: ['bounty', 'coin'], inn: ['mug', 'stew'], training: ['swords', 'shield'],
    emporium: ['potion', 'ring'], forge: ['hammer', 'sword'], armory: ['shield', 'armor'], gate: ['stairs', 'coin'] }[f.id];
  drawIcon(ctx, props[0], a.x + 50, 418, 1.2, '#3aa0e8'); drawIcon(ctx, props[1], a.x + a.w - 50, 418, 1.2, '#8a2a2a');
  drawText(f.keeperName, a.x + a.w / 2, 532, { size: 17, color: '#fff', align: 'center', weight: 800 });
  drawText(f.keeperRole, a.x + a.w / 2, 552, { size: 12, color: COLOR.muted, align: 'center', weight: 500 });

  // speech bubble
  const lines = wrapLines(town.line, a.w - 40, 13);
  const bh = 22 + lines.length * 17;
  roundRectPath(ctx, a.x + 12, a.y + 12, a.w - 24, bh, 10);
  ctx.fillStyle = 'rgba(250,244,230,.95)'; ctx.fill();
  polygon(ctx, [[a.x + a.w / 2 - 8, a.y + 12 + bh], [a.x + a.w / 2 + 8, a.y + 12 + bh], [a.x + a.w / 2, a.y + 24 + bh]], 'rgba(250,244,230,.95)');
  lines.forEach((l, i) => drawText(l, a.x + 26, a.y + 33 + i * 17, { size: 13, color: '#2a2030', weight: 600 }));

  // title bar
  drawText(f.name, SHOP.contentX, 98, { size: 26, color: COLOR.title, weight: 800 });
  drawText(f.tagline, SHOP.contentX, 120, { size: 13, color: COLOR.muted, weight: 500 });
  drawIcon(ctx, 'coin', 812, 115, 0.65);
  drawText(`${party.gold} gold`, 944, 120, { size: 15, color: COLOR.gold, align: 'right', weight: 800 });
  UI.button({ x: 872, y: 66, w: 72, h: 30 }, 'Leave', { onClick: () => { town.open = null; }, size: 13 });

  FACILITY_VIEWS[f.id](now);
  if (town.toast && now < town.toast.until) drawToast(town.toast, now, SHOP.x + SHOP.w / 2, 632);
}

function drawTabs(labels, y = 136) {
  labels.forEach((label, i) => {
    UI.button({ x: SHOP.contentX + i * 156, y, w: 148, h: 30 }, label, { kind: i === town.tab ? 'active' : 'normal', size: 13, onClick: () => { town.tab = i; } });
  });
}

/** One list row: icon, name, detail line. Callers add buttons on the right. */
function drawRow(y, { icon, iconColor, title, detail, h = 54, highlight = false }) {
  const x = SHOP.contentX, w = SHOP.contentW;
  roundRectPath(ctx, x, y, w, h, 8);
  ctx.fillStyle = highlight ? '#2a2238' : '#1d1829'; ctx.fill();
  ctx.strokeStyle = highlight ? '#6a5a3a' : '#2f2742'; ctx.lineWidth = 1.2; ctx.stroke();
  if (icon) { ball(ctx, x + 28, y + h / 2, 19, '#120f1c'); drawIcon(ctx, icon, x + 28, y + h / 2, 1, iconColor); }
  const tight = h < 48;
  drawText(title, x + 56, y + h / 2 - (tight ? 2 : 3), { size: tight ? 14 : 15, color: '#fff', weight: 700 });
  if (detail) drawText(detail, x + 56, y + h / 2 + (tight ? 12 : 14), { size: tight ? 11 : 12, color: COLOR.muted, weight: 500 });
}

function drawSectionLabel(text, y) { drawText(text, SHOP.contentX, y, { size: 11, color: COLOR.faint, weight: 800 }); }

/* ---- Heroes & Inventory: character sheet and the shared party inventory ---- */

const sheet = { open: false, selected: -1 };

function openSheet(heroId) {
  if (heroId) town.heroSel = heroId;
  town.open = null;
  sheet.open = true;
  sheet.selected = -1;
}

function closeSheet() { sheet.open = false; }

const toggleSheet = () => (sheet.open ? closeSheet() : openSheet());

const SLOT_LABELS = { weapon: 'WEAPON', armor: 'ARMOUR', trinket: 'TRINKET' };
const INV = { x: 620, y: 188, cols: 5, cell: 58, gap: 6 };

function drawSheet(now) {
  const inTown = screen === 'town';
  ctx.fillStyle = 'rgba(5,3,10,.8)'; ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);
  UI.area({ x: 0, y: 0, w: CONFIG.width, h: CONFIG.height }, { enabled: false });
  roundRectPath(ctx, SHOP.x, SHOP.y, SHOP.w, SHOP.h, 14);
  ctx.fillStyle = '#14101d'; ctx.fill(); ctx.strokeStyle = '#4a3f63'; ctx.lineWidth = 2; ctx.stroke();

  drawText('HEROES & INVENTORY', 64, 88, { size: 22, color: COLOR.title, weight: 800 });
  drawText(inTown ? 'Equip, swap and sell gear. Spare gear waits in the shared party inventory.' : 'Swap gear between fights. Spare gear can be sold in town.',
    64, 108, { size: 12, color: COLOR.muted, weight: 500 });
  UI.button({ x: 872, y: 66, w: 72, h: 30 }, 'Close', { onClick: closeSheet, size: 13 });
  drawHeroPicker(118, 60);

  const hero = selectedHero(), def = UNIT_TYPES[hero.cls], stats = heroStats(hero), skill = SKILLS[def.skill];
  const active = party.active.includes(hero.id);

  // ---- portrait and stats ----
  ctx.save(); roundRectPath(ctx, 60, 166, 270, 172, 10); ctx.clip();
  const bg = ctx.createLinearGradient(0, 166, 0, 338); bg.addColorStop(0, '#2a2238'); bg.addColorStop(1, '#16121e');
  ctx.fillStyle = bg; ctx.fillRect(60, 166, 270, 172);
  softGlow(ctx, 230, 270, 90, `${def.color}40`);
  ctx.translate(232, 330); ctx.scale(2.5, 2.5);
  ctx.globalAlpha = hero.hp > 0 ? 1 : 0.4;
  drawFigure(ctx, LOOKS[hero.cls], { walk: 0, breathe: Math.sin(now / 450) * 0.8, swing: 0, t: now / 1000, seed: 3 });
  ctx.restore();
  roundRectPath(ctx, 60, 166, 270, 172, 10); ctx.strokeStyle = '#3a3248'; ctx.lineWidth = 1.5; ctx.stroke();
  drawText(hero.name, 74, 192, { size: 19, color: '#fff', weight: 800 });
  drawText(`Level ${hero.level} ${def.name}`, 74, 210, { size: 12, color: def.color, weight: 700 });
  drawText(def.role, 74, 226, { size: 11, color: COLOR.muted, weight: 600 });
  drawText(active ? `In the party · slot ${party.active.indexOf(hero.id) + 1}` : 'In reserve', 74, 324, { size: 11, color: active ? COLOR.gold : '#c8a060', weight: 700 });

  const bar = (y, label, value, max, color) => {
    drawText(label, 60, y, { size: 11, color: COLOR.faint, weight: 800 });
    drawText(value, 330, y, { size: 11, color: COLOR.text, align: 'right', weight: 600 });
    ctx.fillStyle = '#000'; ctx.fillRect(60, y + 5, 270, 7);
    ctx.fillStyle = color; ctx.fillRect(60, y + 5, 270 * clamp(max, 0, 1), 7);
  };
  const hpFrac = hero.hp / hero.maxHp, need = xpToNext(hero.level);
  bar(352, 'HEALTH', hero.hp > 0 ? `${hero.hp} / ${hero.maxHp}` : 'Fallen', hpFrac, COLOR.heroHp[hpFrac > 0.5 ? 0 : hpFrac > 0.25 ? 1 : 2]);
  bar(378, 'EXPERIENCE', hero.level >= MAX_LEVEL ? 'Max level' : `${hero.xp} / ${need}${canTrain(hero) ? ' · ready to train' : ''}`,
    hero.level >= MAX_LEVEL ? 1 : hero.xp / need, canTrain(hero) ? COLOR.gold : '#7a6ad8');

  const range = stats.attack.minRange === stats.attack.maxRange ? `${stats.attack.maxRange}` : `${stats.attack.minRange}–${stats.attack.maxRange}`;
  drawText('Attack', 60, 412, { size: 11, color: COLOR.faint, weight: 700 });
  drawText(`${stats.attack.name} · ${stats.attack.damage} damage`, 330, 412, { size: 12, color: '#fff', align: 'right', weight: 700 });
  const rows = [
    ['Range', range], ['Armour', stats.armor],
    ['Skill power', stats.power], ['Move', `${stats.move} hexes`],
    ['Initiative', stats.initiative],
  ];
  rows.forEach(([label, value], i) => {
    const x = i % 2 ? 200 : 60, y = 432 + Math.floor(i / 2) * 19;
    drawText(label, x, y, { size: 11, color: COLOR.faint, weight: 700 });
    drawText(`${value}`, x + (i % 2 ? 130 : 132), y, { size: 12, color: '#fff', align: 'right', weight: 700 });
  });
  roundRectPath(ctx, 60, 486, 270, 108, 8); ctx.fillStyle = '#1d1829'; ctx.fill(); ctx.strokeStyle = '#2f2742'; ctx.lineWidth = 1.2; ctx.stroke();
  drawText(`${skill.name} · every ${stats.skillCooldown} turns`, 72, 506, { size: 13, color: COLOR.gold, weight: 800 });
  const perkList = Object.values(hero.perks || {}).map(id => perkName(hero, id));
  const ultimateName = ULTIMATES[CLASS_ULTIMATES[hero.cls]].name;
  perkList.push(hero.level >= ULTIMATE_LEVEL ? `Ultimate: ${ultimateName}` : `${ultimateName} (ultimate) at level ${ULTIMATE_LEVEL}`);
  wrapLines(skill.description, 246, 11.5).slice(0, perkList.length ? 3 : 5).forEach((line, i) => drawText(line, 72, 524 + i * 15, { size: 11.5, color: COLOR.text, weight: 500 }));
  if (perkList.length) wrapLines(`Perks: ${perkList.join(', ')}`, 246, 11).slice(0, 2).forEach((line, i) => drawText(line, 72, 572 + i * 14, { size: 11, color: '#c8a8ff', weight: 700 }));
  else if (pendingPerk(hero)) drawText('A perk is waiting at the Hall of Valor!', 72, 584, { size: 11, color: COLOR.gold, weight: 700 });

  // ---- equipped ----
  drawText('EQUIPPED', 350, 180, { size: 11, color: COLOR.faint, weight: 800 });
  ['weapon', 'armor', 'trinket'].forEach((slot, i) => {
    const y = 188 + i * 76, id = hero.equipment[slot], item = id && itemOf(id);
    roundRectPath(ctx, 350, y, 252, 68, 8); ctx.fillStyle = '#1d1829'; ctx.fill(); ctx.strokeStyle = '#2f2742'; ctx.lineWidth = 1.2; ctx.stroke();
    ball(ctx, 380, y + 34, 21, '#120f1c');
    if (item) drawIcon(ctx, item.icon, 380, y + 34, 1.05, item.color);
    drawText(SLOT_LABELS[slot], 410, y + 18, { size: 10, color: COLOR.faint, weight: 800 });
    const long = item && item.name.length > 19;
    const shown = item ? (item.name.length > 27 ? item.name.slice(0, 26) + '…' : item.name) : 'Empty';
    drawText(shown, 410, y + 36, { size: long ? 12 : 14, color: item ? rarityColor(id) || '#fff' : COLOR.faint, weight: 700 });
    if (item) UI.area({ x: 350, y, w: 170, h: 68 }, { tip: { title: itemTitle(id), body: itemStatText(item) || 'Basic gear' } });
    drawText(item ? (itemStatText(item) || 'Basic gear').slice(0, 40) : slot === 'trinket' ? 'Rings, amulets and charms' : '', 410, y + 53, { size: 10, color: COLOR.muted, weight: 500 });
    if (item && item.price > 0) {
      const full = party.stash.length >= STASH_LIMIT;
      UI.button({ x: 530, y: y + 5, w: 66, h: 18 }, 'Unequip', {
        size: 10, enabled: !full, onClick: () => { unequipSlot(hero, slot); townToast(`${item.name} moved to the party inventory.`); },
        tip: full ? { title: 'Inventory full', body: 'Sell or equip something first.' } : { title: `Unequip ${item.name}`, body: `It goes to the party inventory. ${slot === 'weapon' ? `${hero.name} falls back to a basic ${ITEMS[BASE_WEAPON[CLASSES[hero.cls].weapon]].name}.` : slot === 'armor' ? `${hero.name} falls back to Traveler's Clothes.` : ''}` },
      });
    }
  });

  // ---- shared supplies ----
  drawText('SUPPLIES · shared by the party', 350, 434, { size: 11, color: COLOR.faint, weight: 800 });
  Object.entries(CONSUMABLES).forEach(([id, c], i) => {
    const y = 456 + i * 26;
    drawIcon(ctx, c.icon, 362, y - 4, 0.7, c.color);
    drawText(c.name, 380, y, { size: 12, color: COLOR.text, weight: 600 });
    drawText(`× ${party.items[id]}`, 602, y, { size: 12, color: '#fff', align: 'right', weight: 800 });
    if (!c.heal) return;
    // a healing potion can be drunk between fights by the hero picked above
    const why = party.items[id] <= 0 ? `No ${c.name}s left. Buy more at the Emporium.` : hero.hp <= 0 ? `${hero.name} has fallen: they get up after the next victory, or a rest in town.`
      : hero.hp >= hero.maxHp ? `${hero.name} is already at full health.` : null;
    UI.button({ x: 532, y: y - 14, w: 44, h: 19 }, 'Use', {
      size: 10, kind: why ? 'normal' : 'primary', enabled: !why,
      tip: why ? { title: c.name, body: why } : { title: `Give ${hero.name} a ${c.name}`, body: `Heals ${Math.min(c.heal, hero.maxHp - hero.hp)} HP (${hero.hp} → ${Math.min(hero.maxHp, hero.hp + c.heal)} of ${hero.maxHp}).` },
      onClick: () => {
        const healed = drinkPotion(hero, id);
        if (typeof healed !== 'number') { townToast(healed); return; }
        Sound.play('heal');
        townToast(`${hero.name} drinks a ${c.name} and recovers ${healed} HP.`);
      },
    });
  });
  const buffs = [party.buffs.wellFed && 'Well Fed +4 HP', party.buffs.blessed && 'Blessed +1 armour', SHRINE_BLESSINGS[party.buffs.shrine] && SHRINE_BLESSINGS[party.buffs.shrine].name].filter(Boolean);
  drawText(buffs.length ? buffs.join(' · ') : 'No blessings or meals active', 350, 548, { size: 11, color: buffs.length ? '#7dff9a' : COLOR.faint, weight: 600 });
  drawText(`${party.gold} gold`, 602, 548, { size: 13, color: COLOR.gold, align: 'right', weight: 800 });

  // ---- party inventory grid ----
  drawText(`PARTY INVENTORY · ${party.stash.length}/${STASH_LIMIT}`, INV.x, 180, { size: 11, color: COLOR.faint, weight: 800 });
  if (sheet.selected >= party.stash.length) sheet.selected = -1;
  for (let i = 0; i < STASH_LIMIT; i++) {
    const col = i % INV.cols, row = Math.floor(i / INV.cols);
    const rect = { x: INV.x + col * (INV.cell + INV.gap), y: INV.y + row * (INV.cell + INV.gap), w: INV.cell, h: INV.cell };
    const id = party.stash[i], item = id && itemOf(id), usable = item && canEquip(hero, id), chosen = i === sheet.selected;
    const hover = item && pointInRect(pointer, rect);
    roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 8);
    ctx.fillStyle = chosen ? '#3a2f52' : hover ? '#262036' : '#17131f'; ctx.fill();
    ctx.strokeStyle = chosen ? COLOR.gold : item && item.rarity ? RARITIES[item.rarity].color : item ? '#3a3248' : '#221d2c';
    ctx.lineWidth = chosen || (item && item.rarity) ? 2 : 1.2; ctx.stroke();
    if (!item) continue;
    if (item.rarity) softGlow(ctx, rect.x + rect.w / 2, rect.y + rect.h / 2, 26, `${RARITIES[item.rarity].color}38`);
    ctx.save(); ctx.globalAlpha = usable ? 1 : 0.38; drawIcon(ctx, item.icon, rect.x + rect.w / 2, rect.y + rect.h / 2 - 3, 1.05, item.color); ctx.restore();
    drawText(item.slot === 'weapon' ? WEAPON_FAMILY_NAMES[item.family].replace(/s$/, '').replace('stave', 'staff').replace('fist wrap', 'wraps') : item.slot === 'armor' ? item.weight : 'trinket',
      rect.x + rect.w / 2, rect.y + rect.h - 5, { size: 8.5, color: usable ? COLOR.muted : '#5a5068', align: 'center', weight: 700 });
    UI.area(rect, {
      onClick: () => { sheet.selected = chosen ? -1 : i; },
      tip: { title: itemTitle(id), body: `${itemStatText(item) || 'Basic gear'}. ${usable ? `For ${hero.name}: ${equipPreview(hero, id)}` : `${hero.name} can't use this (${item.slot === 'weapon' ? `${WEAPON_FAMILY_NAMES[item.family]} suit ${familyUsers(item.family)}` : `${className(hero)}s wear ${CLASSES[hero.cls].armor} armour or lighter`}).`} Sells for ${sellValue(id)}g in town.` },
    });
  }

  const pickedId = party.stash[sheet.selected];
  if (pickedId) {
    const item = itemOf(pickedId), usable = canEquip(hero, pickedId);
    drawText(item.name.length > 34 ? item.name.slice(0, 33) + '…' : item.name, INV.x, 530, { size: 14, color: rarityColor(pickedId) || '#fff', weight: 800 });
    UI.button({ x: INV.x, y: 542, w: 178, h: 34 }, `Equip on ${hero.name}`, {
      kind: 'primary', size: 13, enabled: usable,
      tip: usable ? { title: `Equip ${item.name}`, body: equipPreview(hero, pickedId) } : { title: `${hero.name} can't use this`, body: 'Pick another hero above.' },
      onClick: () => { equipFromStash(hero, sheet.selected); sheet.selected = -1; townToast(`${hero.name} equips the ${item.name}.`); },
    });
    UI.button({ x: INV.x + 186, y: 542, w: 128, h: 34 }, inTown ? `Sell · ${sellValue(pickedId)}g` : 'Sell in town', {
      size: 13, enabled: inTown,
      tip: inTown ? { title: `Sell ${item.name}`, body: `Any shop in Emberfall pays ${sellValue(pickedId)} gold, half its price.` } : null,
      onClick: () => { const gold = sellFromStash(sheet.selected); sheet.selected = -1; townToast(`Sold the ${item.name} for ${gold} gold.`); },
    });
  } else {
    wrapLines(party.stash.length ? 'Click an item to equip or sell it. Hover for a comparison with the selected hero.' : 'Empty. Gear you replace or unequip lands here, and chests in the dungeon sometimes hold some.', 314, 12)
      .forEach((line, i) => drawText(line, INV.x, 538 + i * 16, { size: 12, color: COLOR.faint, weight: 500 }));
  }
  if (town.toast && now < town.toast.until) drawToast(town.toast, now, SHOP.x + SHOP.w / 2, 632);
}

/** The hero whose gear the shops are showing (town.heroSel), defaulting to the party leader. */
function selectedHero() {
  let hero = party.heroes[town.heroSel];
  if (!hero) { hero = rosterHeroes()[0]; town.heroSel = hero && hero.id; }
  return hero;
}

/** A row of chips, one per hero on the roster, to choose who you're shopping for. */
function drawHeroPicker(y, x0 = SHOP.contentX) {
  const sel = selectedHero();
  rosterHeroes().forEach((hero, i) => {
    const rect = { x: x0 + i * 78, y, w: 74, h: 36 }, active = party.active.includes(hero.id);
    UI.button(rect, '', {
      kind: hero === sel ? 'active' : 'normal', onClick: () => { town.heroSel = hero.id; },
      tip: { title: `${hero.name} · Level ${hero.level} ${className(hero)}`, body: `${active ? 'In the party' : 'In reserve'}. Weapon: ${itemOf(hero.equipment.weapon).name}. Armour: ${itemOf(hero.equipment.armor).name}.${hero.equipment.trinket ? ` Trinket: ${itemOf(hero.equipment.trinket).name}.` : ''}` },
    });
    ctx.save(); ctx.translate(rect.x + 14, rect.y + 33); ctx.scale(0.5, 0.5); drawFigure(ctx, LOOKS[hero.cls], idlePose(performance.now(), rect.y * 0.07)); ctx.restore();
    drawText(hero.name.length > 7 ? hero.name.slice(0, 6) + '…' : hero.name, rect.x + 28, rect.y + 16, { size: 11, color: '#fff', weight: 700 });
    drawText(active ? className(hero).slice(0, 7) : 'reserve', rect.x + 28, rect.y + 29, { size: 9.5, color: active ? COLOR.muted : '#c8a060', weight: 600 });
  });
}

/** A Buy button for one item and the selected hero, or why it can't be bought. */
function buyButton(hero, id, y, lines, rowH = 54) {
  const item = itemOf(id), mid = y + rowH / 2;
  if (hero.equipment[item.slot] === id) { drawText('Equipped', 930, mid + 4, { size: 13, color: COLOR.gold, align: 'right', weight: 700 }); return; }
  const owned = party.stash.filter(s => s === id).length;
  if (owned) drawText(`${owned} in inventory`, 812, mid + 4, { size: 11, color: '#7dff9a', align: 'right', weight: 700 });
  const allowed = canEquip(hero, id);
  const bh = Math.min(34, rowH - 10);
  UI.button({ x: 826, y: mid - bh / 2, w: 108, h: bh }, !allowed ? (item.slot === 'armor' ? 'Too heavy' : 'Can\'t use') : (item.price ? `Buy · ${item.price}g` : 'Take · free'), {
    enabled: allowed && party.gold >= item.price, size: 13, kind: allowed ? 'primary' : 'normal',
    tip: allowed ? { title: `${item.name} for ${hero.name}`, body: equipPreview(hero, id) + (owned ? ' You already have one in the inventory (press C).' : '') }
      : { title: `${hero.name} can't use this`, body: `${className(hero)}s wear ${CLASSES[hero.cls].armor} armour or lighter.` },
    onClick: () => { const note = buyEquipment(hero, id); if (note) shopSay(pick(lines), `${hero.name} equips the ${item.name}.${note === true ? '' : note}`); },
  });
}

/** Mini figure, name and class line used by the roster-style rows. */
function drawHeroLine(hero, x, y, size = 0.95) {
  ctx.save(); ctx.globalAlpha = hero.hp > 0 ? 1 : 0.4; ctx.translate(x + 30, y); ctx.scale(size, size); drawFigure(ctx, LOOKS[hero.cls], hero.hp > 0 ? idlePose(performance.now(), y * 0.05) : undefined); ctx.restore();
}

const FACILITY_VIEWS = {
  forge() {
    drawHeroPicker(136);
    const hero = selectedHero(), families = weaponFamilies(hero.cls);
    drawText(`${hero.name} the ${className(hero)} can use ${familiesText(hero.cls)} (the second at 1 less damage).`, SHOP.contentX, 194, { size: 12, color: COLOR.muted, weight: 600 });
    const weapons = Object.entries(ITEMS).filter(([, it]) => it.slot === 'weapon' && families.includes(it.family)).sort((a, b) => families.indexOf(a[1].family) - families.indexOf(b[1].family) || a[1].price - b[1].price);
    weapons.forEach(([id, item], i) => {
      const y = 204 + i * 44;
      drawRow(y, { icon: item.icon, title: `${item.name} · ${WEAPON_ATTACKS[item.family].name}`, detail: itemStatText(item) || 'Plain, reliable, free.', highlight: hero.equipment.weapon === id, h: 40 });
      buyButton(hero, id, y, ['Mind the edge, it bites.', 'Forged it myself. Don\'t break it.', 'That\'s proper steel.'], 40);
    });
    drawText('Replaced weapons go to the party inventory (C). Each kind of weapon gives its own attack.',
      SHOP.contentX, 204 + weapons.length * 44 + 14, { size: 12, color: COLOR.faint, weight: 500 });
  },

  armory() {
    drawHeroPicker(136);
    const hero = selectedHero();
    drawText(`${className(hero)}s can wear ${CLASSES[hero.cls].armor} armour or lighter. Replaced armour goes to the inventory (C).`, SHOP.contentX, 194, { size: 12, color: COLOR.muted, weight: 600 });
    const armor = Object.entries(ITEMS).filter(([, it]) => it.slot === 'armor' && it.price > 0).sort((a, b) => a[1].price - b[1].price);
    armor.forEach(([id, item], i) => {
      const y = 204 + i * 54;
      drawRow(y, { icon: item.icon, title: item.name, detail: itemStatText(item), h: 50, highlight: hero.equipment.armor === id });
      buyButton(hero, id, y - 2, ['Wear it well.', 'Fits like it was made for you.', 'That\'ll turn a blade or two.']);
    });
  },

  emporium() {
    drawTabs(['Trinkets', 'Potions & Scrolls']);
    if (town.tab === 0) {
      drawHeroPicker(174);
      const hero = selectedHero();
      const trinkets = Object.entries(ITEMS).filter(([, it]) => it.slot === 'trinket').sort((a, b) => a[1].price - b[1].price);
      trinkets.forEach(([id, item], i) => {
        const y = 222 + i * 56;
        drawRow(y, { icon: item.icon, iconColor: item.color, title: item.name, detail: itemStatText(item), h: 52, highlight: hero.equipment.trinket === id });
        buyButton(hero, id, y - 1, ['A ring for the brave.', 'It hums when you\'re in danger. Usually.', 'Wear it close to the heart.']);
      });
      return;
    }
    Object.entries(CONSUMABLES).forEach(([id, item], i) => {
      const y = 184 + i * 62, have = party.items[id];
      drawRow(y, { icon: item.icon, iconColor: item.color, title: item.name, detail: item.text });
      drawText(`Have ${have}/${MAX_CARRY}`, 790, y + 32, { size: 12, color: COLOR.muted, align: 'right', weight: 600 });
      UI.button({ x: 808, y: y + 10, w: 126, h: 34 }, `Buy · ${item.price}g`, {
        enabled: party.gold >= item.price && have < MAX_CARRY, kind: 'primary', size: 13,
        onClick: () => { party.gold -= item.price; party.items[id]++; Save.request(); shopSay(pick(['Shake it before drinking. Or don\'t.', 'Freshly bottled this morning.', 'Use it before it uses you.']), `Bought a ${item.name}.`); },
      });
    });
    drawText('Potions are used in battle with the Potion command (I). Read a Scroll of Recall from the dungeon panel (T).', SHOP.contentX, 184 + 3 * 62 + 18, { size: 12, color: COLOR.faint, weight: 500 });
  },

  inn() {
    const living = rosterHeroes().filter(h => h.hp > 0);
    const hurt = living.some(h => h.hp < h.maxHp);
    const stableWait = Math.max(0, (party.stableReadyAt || 0) - Date.now());
    const rows = [
      { icon: 'bed', title: 'Rest for the night', detail: 'Every standing hero on the roster wakes at full health.', price: innCost(), enabled: hurt,
        why: hurt ? null : 'Nobody needs rest right now.',
        act: () => { for (const h of living) h.hp = h.maxHp; shopSay('Sleep well, love. Breakfast is at dawn.', 'The party is fully rested.'); } },
      { icon: 'stew', title: 'Hearty stew & ale', detail: '+4 max HP for every hero on the next expedition.', price: 15, enabled: !party.buffs.wellFed,
        why: party.buffs.wellFed ? 'Already well fed for the next trip down.' : null,
        act: () => { party.buffs.wellFed = true; refreshAllHeroes(); shopSay('That\'ll stick to your ribs!', 'Well Fed: +4 max HP until you return.'); } },
      { icon: 'mug', title: 'Buy a round for the house', detail: 'The regulars share a rumour about the depths.', price: 5, enabled: true,
        act: () => { shopSay(`"${pick(RUMOURS)}"`, 'The regulars cheer.'); } },
      { icon: 'bed', title: 'Sleep in the stables', detail: `Free. Standing heroes recover ${Math.round(STABLE_HEAL * 100)}% of their max health. Once every ${STABLE_COOLDOWN_MS / 60000} minutes.`, price: 0,
        enabled: hurt && !stableWait, label: stableWait ? formatWait(stableWait) : null,
        why: stableWait ? 'The stable hand is still mucking out the straw. Come back later.' : hurt ? null : 'Nobody needs rest right now.',
        act: () => {
          for (const h of living) h.hp = Math.min(h.maxHp, h.hp + Math.ceil(h.maxHp * STABLE_HEAL));
          party.stableReadyAt = Date.now() + STABLE_COOLDOWN_MS;
          shopSay('Mind the horse, he bites.', 'The party gets a little rest in the straw.');
        } },
    ];
    rows.forEach((r, i) => {
      const y = 146 + i * 62;
      drawRow(y, { icon: r.icon, title: r.title, detail: r.detail });
      UI.button({ x: 808, y: y + 10, w: 126, h: 34 }, r.label || (r.price ? `${r.price}g` : 'Free'), {
        enabled: r.enabled && party.gold >= r.price, kind: 'primary', size: 14,
        tip: r.why ? { title: r.title, body: r.why } : null,
        onClick: () => { party.gold -= r.price; r.act(); Save.request(); },
      });
    });
    drawPartyCards(402);
  },

  temple() {
    const fallen = rosterHeroes().filter(h => h.hp <= 0);
    let y = 146;
    drawRow(y, { icon: 'sun', title: 'Blessing of the Dawn', detail: '+1 armour for every hero on the next expedition.' });
    UI.button({ x: 808, y: y + 10, w: 126, h: 34 }, party.buffs.blessed ? 'Blessed' : '40g', {
      enabled: !party.buffs.blessed && party.gold >= 40, kind: 'primary', size: 14,
      onClick: () => { party.gold -= 40; party.buffs.blessed = true; refreshAllHeroes(); Save.request(); shopSay('May the Dawn turn every blade aside.', 'Blessed: +1 armour until you return.'); },
    });
    y += 62;
    if (!fallen.length) { drawRow(y, { icon: 'ankh', title: 'Resurrection', detail: 'All your heroes walk among the living. May it stay so.' }); y += 62; }
    for (const hero of fallen.slice(0, 5)) {
      const cost = resurrectCost(hero);
      drawRow(y, { icon: 'ankh', title: `Raise ${hero.name}`, detail: `Return the fallen ${className(hero)} to life at full health.` });
      UI.button({ x: 808, y: y + 10, w: 126, h: 34 }, `${cost}g`, {
        enabled: party.gold >= cost, kind: 'primary', size: 14,
        onClick: () => { party.gold -= cost; hero.hp = hero.maxHp; Save.request(); shopSay(`Rise, ${hero.name}. The Dawn is not done with you.`, `${hero.name} is raised!`); },
      });
      y += 62;
    }
    if (y + 190 <= 600) drawPartyCards(Math.max(352, y + 20));
  },

  training() {
    drawTabs([`In party (${party.active.length})`, `Reserve (${reserveHeroes().length})`]);
    const heroes = town.tab === 0 ? activeHeroes() : reserveHeroes();
    if (!heroes.length) drawText('No heroes in reserve. Recruit more at the Adventurers\' Guild.', SHOP.contentX, 200, { size: 13, color: COLOR.muted, weight: 500 });
    heroes.forEach((hero, i) => {
      const stats = heroStats(hero), y = 176 + i * 92;
      roundRectPath(ctx, SHOP.contentX, y, SHOP.contentW, 84, 8); ctx.fillStyle = '#1d1829'; ctx.fill(); ctx.strokeStyle = '#2f2742'; ctx.lineWidth = 1.2; ctx.stroke();
      drawHeroLine(hero, SHOP.contentX, y + 74);
      drawText(hero.name, SHOP.contentX + 64, y + 24, { size: 16, color: '#fff', weight: 800 });
      drawText(`Level ${hero.level} ${className(hero)}`, SHOP.contentX + 64 + ctx.measureText(hero.name).width + 10, y + 24, { size: 12, color: COLOR.muted, weight: 600 });
      const need = xpToNext(hero.level), frac = hero.level >= MAX_LEVEL ? 1 : Math.min(1, hero.xp / need);
      ctx.fillStyle = '#000'; ctx.fillRect(SHOP.contentX + 64, y + 32, 280, 7);
      ctx.fillStyle = frac >= 1 ? COLOR.gold : '#7a6ad8'; ctx.fillRect(SHOP.contentX + 64, y + 32, 280 * frac, 7);
      drawText(hero.level >= MAX_LEVEL ? 'Max level' : `${hero.xp} / ${need} XP`, SHOP.contentX + 352, y + 39, { size: 11, color: COLOR.muted, weight: 600 });
      drawText(`HP ${stats.maxHp} · Dmg ${stats.attack.damage} · Armor ${stats.armor} · Move ${stats.move} · Power ${stats.power} · Range ${stats.attack.maxRange}`,
        SHOP.contentX + 64, y + 58, { size: 12, color: COLOR.text, weight: 600 });
      const chosen = Object.values(hero.perks || {}).map(id => perkName(hero, id));
      drawText(chosen.length ? `Perks: ${chosen.join(' · ')}` : 'No perks yet: the first comes at level 3.', SHOP.contentX + 64, y + 75, { size: 11, color: chosen.length ? '#c8a8ff' : COLOR.faint, weight: 600 });
      const cost = trainingCost(hero.level), ready = canTrain(hero), perkLevel = pendingPerk(hero);
      if (perkLevel) {
        UI.button({ x: 808, y: y + 24, w: 126, h: 36 }, 'Choose perk', { kind: 'primary', size: 13, onClick: () => { town.perkFor = hero.id; },
          tip: { title: `Level ${perkLevel} perk`, body: `${hero.name} has earned a choice: ${perkOptions(hero, perkLevel).map(id => perkName(hero, id)).join(' or ')}.` } });
        return;
      }
      UI.button({ x: 808, y: y + 24, w: 126, h: 36 }, hero.level >= MAX_LEVEL ? 'Mastered' : `Train · ${cost}g`, {
        enabled: ready && party.gold >= cost, kind: 'primary', size: 13,
        tip: hero.level >= MAX_LEVEL ? null : { title: `Level ${hero.level + 1} ${className(hero)}`,
          body: `+${CLASSES[hero.cls].hpGrowth} max HP, +1 damage${hero.level % 2 === 1 ? ', +1 skill power' : ''}${PERK_LEVELS.includes(hero.level + 1) ? ', and a choice of perk' : ''}.${ready ? '' : ` Needs ${need - hero.xp} more XP from battle.`}` },
        onClick: () => { if (trainHero(hero)) shopSay(pick([`Good. ${hero.name}'s stance is finally right.`, 'Again! ...Fine. That\'ll do.', 'You\'ve earned that one.']), `${hero.name} reached level ${hero.level}!`); },
      });
    });
    drawText('Only party members earn XP. Levels add HP and damage; levels 3, 5, 7 and 9 also offer a choice of perk.', SHOP.contentX, 556, { size: 12, color: COLOR.faint, weight: 500 });
    if (town.perkFor && party.heroes[town.perkFor]) drawPerkChoice(party.heroes[town.perkFor]);
  },

  guild() {
    drawTabs(['Bounties', `Recruit (${party.recruits.length})`, `Roster (${Object.keys(party.heroes).length}/${ROSTER_LIMIT})`]);
    if (town.tab === 1) return drawRecruits();
    if (town.tab === 2) return drawRoster();
    drawSectionLabel(`YOUR BOUNTIES (${party.quests.length}/3)`, 186);
    if (!party.quests.length) drawText('None taken. Pick one from the board below.', SHOP.contentX, 212, { size: 13, color: COLOR.muted, weight: 500 });
    party.quests.forEach((q, i) => {
      const y = 194 + i * 58, done = questDone(q);
      const where = !done && questWhere(q, true);
      drawRow(y, { icon: 'bounty', title: questTitle(q), detail: [`${done ? 'Done' : 'Progress'} ${Math.max(0, questProgress(q))}/${q.count}`, where, questReward(q)].filter(Boolean).join(' · '), highlight: done });
      UI.button({ x: 784, y: y + 10, w: 104, h: 34 }, done ? 'Claim' : 'In progress', {
        enabled: done, kind: done ? 'primary' : 'normal', size: 13,
        onClick: () => { const c = claimQuest(i); if (c) shopSay(c.kind === 'hunt' ? `So ${c.name} is dead at last. The whole town will drink to that.` : 'Proof accepted. Here\'s your coin.', `Bounty complete! +${c.reward} gold, +${c.xp} XP each.`); },
      });
      UI.button({ x: 894, y: y + 10, w: 40, h: 34 }, '✕', {
        size: 13, tip: { title: 'Abandon bounty', body: 'Remove it from your list. No penalty.' },
        onClick: () => { dropQuest(i); shopSay('Not every job suits every crew.'); },
      });
    });
    drawSectionLabel('POSTED ON THE BOARD', 384);
    party.offers.forEach((q, i) => {
      const y = 392 + i * 58;
      drawRow(y, { icon: 'bounty', title: questTitle(q), detail: [questWhere(q), questReward(q)].filter(Boolean).join(' · ') });
      UI.button({ x: 808, y: y + 10, w: 126, h: 34 }, 'Accept', {
        enabled: party.quests.length < 3, kind: 'primary', size: 13,
        tip: party.quests.length >= 3 ? { title: 'Too many bounties', body: 'Finish or abandon one first (three at a time).' } : null,
        onClick: () => { const hunt = q.kind === 'hunt'; acceptQuest(i); shopSay(hunt ? `${q.name} was last seen on depth ${q.depth}. It won't come quietly.` : 'It\'s yours. Don\'t die before you collect.', 'Bounty accepted.'); },
      });
    });
  },

  gate() {
    const fallen = activeHeroes().filter(h => h.hp <= 0);
    const living = activeHeroes().filter(h => h.hp > 0);
    drawPartyCards(146);
    let y = 336;
    const buffs = [party.buffs.wellFed && 'Well Fed (+4 max HP)', party.buffs.blessed && 'Blessed (+1 armour)'].filter(Boolean);
    drawText(`Supplies: ${party.items.potion} Healing · ${party.items.greater} Greater Healing · ${party.items.recall} Recall`, SHOP.contentX, y, { size: 13, color: COLOR.text, weight: 600 });
    drawText(buffs.length ? `Active: ${buffs.join(' · ')}` : 'No blessings or meals active. The Temple and Inn can help.', SHOP.contentX, y + 22, { size: 12, color: buffs.length ? '#7dff9a' : COLOR.faint, weight: 500 });
    if (fallen.length) drawText(`${fallen.map(h => h.name).join(' and ')} ${fallen.length > 1 ? 'are' : 'is'} fallen and will stay behind. The Temple can raise them.`, SHOP.contentX, y + 44, { size: 12, color: '#ff8a7a', weight: 600 });
    y = 410;
    const blocked = !living.length;
    UI.button({ x: SHOP.contentX, y, w: 300, h: 52 }, 'Descend to depth 1', {
      enabled: !blocked, kind: 'primary', size: 16,
      tip: blocked ? { title: 'Nobody can go', body: 'Every hero in the party is fallen. Visit the Temple, or swap in reserves at the Guild.' } : null,
      onClick: () => enterDungeon(1),
    });
    const point = party.recallPoint;
    if (point) {
      // Back to the spot where the last Scroll of Recall was read; used up on the way down.
      UI.button({ x: SHOP.contentX + 316, y, w: 300, h: 52 }, `Return to depth ${point.depth}`, {
        enabled: !blocked, kind: 'primary', size: 16,
        tip: { title: 'Back where you left off', body: `The scroll's mark still glows. Step out exactly where you read the Scroll of Recall on depth ${point.depth}. The mark fades once used.` },
        onClick: () => enterDungeon('recall'),
      });
    }
    drawText('Every floor has stairs up where you arrive. A Scroll of Recall brings you straight home,', SHOP.contentX, 486, { size: 12, color: COLOR.faint, weight: 500 });
    drawText('and the gate can then return you to the spot where you read it.', SHOP.contentX, 503, { size: 12, color: COLOR.faint, weight: 500 });
  },
};

/** Two perk cards over the Training Hall; the choice is permanent. */
function drawPerkChoice(hero) {
  const level = pendingPerk(hero);
  if (!level) { town.perkFor = null; return; }
  ctx.fillStyle = 'rgba(12,9,18,.92)'; roundRectPath(ctx, SHOP.contentX - 8, 132, SHOP.contentW + 16, 470, 12); ctx.fill();
  UI.area({ x: SHOP.contentX - 8, y: 132, w: SHOP.contentW + 16, h: 470 }, { enabled: false });
  drawText(`${hero.name} reached level ${level}`, SHOP.contentX + SHOP.contentW / 2, 172, { size: 22, color: COLOR.title, align: 'center', weight: 800 });
  drawText('Choose one. Perks are permanent.', SHOP.contentX + SHOP.contentW / 2, 194, { size: 13, color: COLOR.muted, align: 'center', weight: 500 });
  perkOptions(hero, level).forEach((id, i) => {
    const x = SHOP.contentX + 14 + i * 306, y = 216, w = 290, h = 300, perk = PERKS[id];
    const hover = pointInRect(pointer, { x, y, w, h });
    roundRectPath(ctx, x, y, w, h, 12);
    ctx.fillStyle = hover ? '#2a2238' : '#1d1829'; ctx.fill();
    ctx.strokeStyle = hover ? COLOR.gold : '#4a3f63'; ctx.lineWidth = 2; ctx.stroke();
    softGlow(ctx, x + w / 2, y + 74, 60, perk.talent ? 'rgba(120,200,255,.25)' : 'rgba(255,200,120,.22)');
    drawIcon(ctx, perk.talent ? 'staff' : perk.hp ? 'shield' : perk.move ? 'boots' : 'sun', x + w / 2, y + 74, 2.1);
    drawText(perk.talent ? 'NEW TALENT' : id === 'fleet' || id === 'titan' ? 'ATTRIBUTES' : 'SKILL UPGRADE', x + w / 2, y + 136, { size: 11, color: COLOR.faint, align: 'center', weight: 800 });
    drawText(perkName(hero, id), x + w / 2, y + 162, { size: 17, color: '#fff', align: 'center', weight: 800 });
    wrapLines(perkAbout(hero, id), w - 36, 13).forEach((line, j) => drawText(line, x + w / 2, y + 186 + j * 17, { size: 13, color: COLOR.text, align: 'center', weight: 500 }));
    UI.button({ x: x + 50, y: y + h - 52, w: w - 100, h: 38 }, 'Choose', { kind: 'primary', size: 14, onClick: () => {
      if (choosePerk(hero, level, id)) { shopSay(pick(['A wise choice.', 'That suits you.', 'Now drill it until it\'s instinct.']), `${hero.name} learned ${perkName(hero, id)}.`); }
      if (!pendingPerk(hero)) town.perkFor = null;
    } });
  });
  UI.button({ x: SHOP.contentX + SHOP.contentW / 2 - 60, y: 540, w: 120, h: 32 }, 'Decide later', { size: 12, onClick: () => { town.perkFor = null; } });
}

/** Guild: heroes looking for work. New faces arrive after each expedition. */
function drawRecruits() {
  const full = Object.keys(party.heroes).length >= ROSTER_LIMIT;
  if (!party.recruits.length) drawText('Nobody new is looking for work. Check back after your next expedition.', SHOP.contentX, 200, { size: 13, color: COLOR.muted, weight: 500 });
  party.recruits.forEach((hero, i) => {
    const def = UNIT_TYPES[hero.cls], stats = heroStats(hero), skill = SKILLS[def.skill], y = 176 + i * 92, price = recruitPrice(hero);
    roundRectPath(ctx, SHOP.contentX, y, SHOP.contentW, 84, 8); ctx.fillStyle = '#1d1829'; ctx.fill(); ctx.strokeStyle = '#2f2742'; ctx.lineWidth = 1.2; ctx.stroke();
    softGlow(ctx, SHOP.contentX + 30, y + 50, 34, `${def.color}33`);
    drawHeroLine(hero, SHOP.contentX, y + 74);
    drawText(hero.name, SHOP.contentX + 64, y + 24, { size: 16, color: '#fff', weight: 800 });
    drawText(`Level ${hero.level} ${def.name} · ${def.role}`, SHOP.contentX + 64 + ctx.measureText(hero.name).width + 10, y + 24, { size: 12, color: def.color, weight: 700 });
    drawText(`HP ${stats.maxHp} · Dmg ${stats.attack.damage} · Armor ${stats.armor} · Move ${stats.move} · Range ${stats.attack.maxRange}`, SHOP.contentX + 64, y + 46, { size: 12, color: COLOR.text, weight: 600 });
    drawText(`Skill: ${skill.name}. ${def.blurb}`, SHOP.contentX + 64, y + 66, { size: 11.5, color: COLOR.muted, weight: 500 });
    UI.button({ x: 808, y: y + 24, w: 126, h: 36 }, `Hire · ${price}g`, {
      enabled: !full && party.gold >= price, kind: 'primary', size: 13,
      tip: full ? { title: 'Roster full', body: `You can keep ${ROSTER_LIMIT} heroes. Dismiss someone in the Roster tab first.` }
        : { title: `${skill.name}`, body: `${skill.description} Uses ${familiesText(hero.cls)}, and ${CLASSES[hero.cls].armor} armour.${party.active.length < PARTY_SIZE ? ' Joins the party at once.' : ' Joins the reserve.'}` },
      onClick: () => { if (hireRecruit(i)) shopSay(`${hero.name} signs the ledger. Welcome to the company.`, `${hero.name} the ${def.name} joins your roster.`); },
    });
  });
  drawText(`Roster ${Object.keys(party.heroes).length}/${ROSTER_LIMIT} · Party ${party.active.length}/${PARTY_SIZE}. New recruits arrive after each expedition.`, SHOP.contentX, 556, { size: 12, color: COLOR.faint, weight: 500 });
}

/** Guild: who goes down the dungeon, in what order, and who waits in reserve. */
function drawRoster() {
  const heroes = rosterHeroes();
  heroes.forEach((hero, i) => {
    const y = 176 + i * 50, active = party.active.includes(hero.id), slot = party.active.indexOf(hero.id);
    roundRectPath(ctx, SHOP.contentX, y, SHOP.contentW, 46, 8);
    ctx.fillStyle = active ? '#221c30' : '#18141f'; ctx.fill(); ctx.strokeStyle = active ? '#4a3f63' : '#2a2436'; ctx.lineWidth = 1.2; ctx.stroke();
    drawHeroLine(hero, SHOP.contentX - 4, y + 42, 0.7);
    drawText(hero.name, SHOP.contentX + 52, y + 20, { size: 14, color: '#fff', weight: 800 });
    drawText(`Lv ${hero.level} ${className(hero)}`, SHOP.contentX + 52, y + 37, { size: 11, color: UNIT_TYPES[hero.cls].color, weight: 700 });
    drawText(hero.hp > 0 ? `${hero.hp}/${hero.maxHp} HP` : 'Fallen', SHOP.contentX + 260, y + 28, { size: 12, color: hero.hp > 0 ? COLOR.muted : '#ff8a7a', weight: 600 });
    drawText(active ? `Party · ${['front', 'front', 'back', 'back'][slot]} line` : 'Reserve', SHOP.contentX + 360, y + 28, { size: 12, color: active ? COLOR.gold : COLOR.faint, weight: 700 });
    if (active) {
      UI.button({ x: 784, y: y + 7, w: 40, h: 32 }, '▲', { enabled: slot > 0, size: 13, onClick: () => moveHeroUp(hero.id),
        tip: { title: 'Move up', body: 'Earlier heroes start the battle in front: slots 1–2 on the front line, 3–4 behind.' } });
      UI.button({ x: 830, y: y + 7, w: 104, h: 32 }, 'To reserve', { enabled: party.active.length > 1, size: 12, onClick: () => benchHero(hero.id),
        tip: party.active.length > 1 ? null : { title: 'Last hero', body: 'Someone has to go down the dungeon.' } });
    } else {
      const confirming = town.confirmDismiss && town.confirmDismiss.id === hero.id && performance.now() < town.confirmDismiss.until;
      UI.button({ x: 784, y: y + 7, w: 72, h: 32 }, 'Join', { enabled: party.active.length < PARTY_SIZE, kind: 'primary', size: 12, onClick: () => joinParty(hero.id),
        tip: party.active.length < PARTY_SIZE ? null : { title: 'Party is full', body: 'Move someone to the reserve first.' } });
      UI.button({ x: 862, y: y + 7, w: 72, h: 32 }, confirming ? 'Sure?' : 'Dismiss', { size: 12, onClick: () => {
        if (confirming) { dismissHero(hero.id); town.confirmDismiss = null; shopSay('They\'ll find other work. Probably.'); }
        else town.confirmDismiss = { id: hero.id, until: performance.now() + 3000 };
      }, tip: { title: 'Dismiss for good', body: 'They leave the company with their gear. Click twice to confirm.' } });
    }
  });
  drawText('The party is the four who go down. Reserves wait in town, keep their gear and earn no XP.', SHOP.contentX, 590, { size: 12, color: COLOR.faint, weight: 500 });
}

/** The party's four cards with health (empty slots shown), used by the inn, temple and gate. */
function drawPartyCards(y) {
  for (let i = 0; i < PARTY_SIZE; i++) {
    const hero = activeHeroes()[i], x = SHOP.contentX + i * 158;
    roundRectPath(ctx, x, y, 150, 170, 10); ctx.fillStyle = hero ? '#1d1829' : '#151119'; ctx.fill();
    ctx.strokeStyle = '#2f2742'; ctx.lineWidth = 1.2; if (!hero) ctx.setLineDash([5, 4]); ctx.stroke(); ctx.setLineDash([]);
    if (!hero) {
      drawText('Empty slot', x + 75, y + 82, { size: 13, color: COLOR.faint, align: 'center', weight: 700 });
      drawText('Recruit at the Guild', x + 75, y + 100, { size: 11, color: COLOR.faint, align: 'center', weight: 500 });
      continue;
    }
    const fallen = hero.hp <= 0;
    softGlow(ctx, x + 75, y + 90, 60, fallen ? 'rgba(120,40,40,.25)' : 'rgba(255,200,120,.12)');
    ctx.save(); ctx.globalAlpha = fallen ? 0.35 : 1; ctx.translate(x + 75, y + 116); ctx.scale(1.4, 1.4); drawFigure(ctx, LOOKS[hero.cls], fallen ? undefined : idlePose(performance.now(), x * 0.11)); ctx.restore();
    drawText(hero.name, x + 75, y + 138, { size: 14, color: '#fff', align: 'center', weight: 800 });
    const frac = hero.hp / hero.maxHp;
    ctx.fillStyle = '#000'; ctx.fillRect(x + 14, y + 146, 122, 7);
    ctx.fillStyle = COLOR.heroHp[frac > 0.5 ? 0 : frac > 0.25 ? 1 : 2]; ctx.fillRect(x + 14, y + 146, 122 * frac, 7);
    drawText(fallen ? 'Fallen' : `${hero.hp} / ${hero.maxHp} HP · Lv ${hero.level}`, x + 75, y + 165, { size: 11, color: fallen ? '#ff8a7a' : COLOR.muted, align: 'center', weight: 600 });
  }
}

/* ---- the ending ---- */

function drawVictory(now) {
  UI.begin();
  drawBackground();
  const v = party.lastVictory || { heroes: [], ascension: party.ascension || 0 };
  const cx = CONFIG.width / 2;
  softGlow(ctx, cx, 120, 260, 'rgba(255,140,40,.16)');
  drawText('VICTORY', cx, 92, { size: 60, color: COLOR.gold, align: 'center', weight: 800 });
  drawText('The Ember King is ash. For the first time in an age, the fires beneath Emberfall burn quiet.', cx, 128, { size: 15, color: COLOR.text, align: 'center', weight: 500 });
  if (v.ascension) drawText(`Ascension ${v.ascension} conquered`, cx, 152, { size: 14, color: '#ff9a5a', align: 'center', weight: 700 });

  v.heroes.forEach((h, i) => {
    const x = cx + (i - (v.heroes.length - 1) / 2) * 170, y = 300;
    softGlow(ctx, x, y - 40, 60, `${UNIT_TYPES[h.cls].color}30`);
    ctx.save(); ctx.translate(x, y); ctx.scale(1.8, 1.8);
    drawFigure(ctx, LOOKS[h.cls], { walk: 0, breathe: Math.sin(now / 420 + i) * 0.8, swing: Math.max(0, Math.sin(now / 700 + i * 1.7)) * 0.5, t: now / 1000, seed: i });
    ctx.restore();
    drawText(h.name, x, y + 26, { size: 16, color: '#fff', align: 'center', weight: 800 });
    drawText(`${UNIT_TYPES[h.cls].name} · level ${h.level}`, x, y + 44, { size: 12, color: UNIT_TYPES[h.cls].color, align: 'center', weight: 700 });
  });

  const stats = [['Battles', v.battles], ['Monsters slain', v.kills], ['Bosses felled', v.bosses], ['Chests opened', v.chests], ['Times carried home', v.wipes], ['Gold', v.gold]];
  stats.forEach(([label, value], i) => {
    const x = cx + (i - (stats.length - 1) / 2) * 140;
    drawText(String(value ?? 0), x, 404, { size: 22, color: COLOR.title, align: 'center', weight: 800 });
    drawText(label, x, 424, { size: 11, color: COLOR.faint, align: 'center', weight: 600 });
  });

  const next = (party.ascension || 0) + 1;
  UI.button({ x: cx - 250, y: 470, w: 240, h: 52 }, `Ascend (Ascension ${next})`, { kind: 'primary', size: 16, onClick: ascend,
    tip: { title: `Ascension ${next}`, body: `Climb again from depth 1 with the same heroes, gear and gold. Monsters have ${Math.round(ASCENSION.hp * 100 * next)}% more health and hit ${ASCENSION.dmg * next} harder; gold rewards rise by ${Math.round(ASCENSION.gold * 100 * next)}%.` } });
  UI.button({ x: cx + 10, y: 470, w: 240, h: 52 }, 'Return to Emberfall', { size: 16, onClick: leaveVictory,
    tip: { title: 'Keep playing', body: 'Stay at this Ascension. Every floor you reached is still open from the Dungeon Gate, and the Ember King can be fought again.' } });
  drawText(party.victories > 1 ? `Victories so far: ${party.victories}` : 'Your first victory.', cx, 560, { size: 12, color: COLOR.faint, align: 'center', weight: 600 });
  UI.drawTip();
}

/* ---- party creation (New Game) ---- */

const creation = { picks: [], names: [], mapSize: 'small' };

function startPartyCreation() {
  creation.picks = [];
  creation.names = [];
  screen = 'create';
}

function creationName(cls, except = null) {
  const free = CLASSES[cls].names.filter(n => !creation.names.includes(n) || n === except);
  const options = free.filter(n => n !== except);
  return pick(options.length ? options : CLASSES[cls].names);
}

function pickClass(cls) {
  if (creation.picks.length >= PARTY_SIZE) return;
  creation.picks.push(cls);
  creation.names.push(creationName(cls));
}

function beginAdventure() {
  party = createParty(creation.picks, creation.names, creation.mapSize);
  generateAllFloors();
  refillOffers();
  refreshRecruits();
  Save.data = null;
  goToTown('Welcome to Emberfall. Recruit more heroes at the Guild; the dungeon gate is on the right.');
}

function drawCreate(now) {
  UI.begin();
  drawBackground();
  drawText('ASSEMBLE YOUR PARTY', CONFIG.width / 2, 44, { size: 30, color: COLOR.title, align: 'center', weight: 800 });
  drawText('Pick four heroes in any mix of classes (duplicates allowed). Hover a class for its stats and skill.', CONFIG.width / 2, 68, { size: 13, color: COLOR.muted, align: 'center', weight: 500 });

  const full = creation.picks.length >= PARTY_SIZE;
  CLASS_ORDER.forEach((cls, i) => {
    const row = i < 6 ? 0 : 1, col = row ? i - 6 : i, perRow = row ? 5 : 6;
    const rect = { x: CONFIG.width / 2 - (perRow * 156 - 6) / 2 + col * 156, y: 84 + row * 158, w: 150, h: 150 };
    const def = UNIT_TYPES[cls], hover = !full && pointInRect(pointer, rect), skill = SKILLS[def.skill];
    roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 10);
    ctx.fillStyle = hover ? '#2a2238' : '#1a1624'; ctx.fill();
    ctx.strokeStyle = hover ? def.color : '#2f2742'; ctx.lineWidth = hover ? 2 : 1.2; ctx.stroke();
    softGlow(ctx, rect.x + 75, rect.y + 70, 52, `${def.color}30`);
    ctx.save(); ctx.globalAlpha = full ? 0.5 : 1; ctx.translate(rect.x + 75, rect.y + 104); ctx.scale(1.45, 1.45);
    drawFigure(ctx, LOOKS[cls], { walk: 0, breathe: Math.sin(now / 420 + i) * 0.7, swing: hover ? 0.4 : 0, t: now / 1000, seed: i }); ctx.restore();
    drawText(def.name, rect.x + 75, rect.y + 126, { size: 15, color: '#fff', align: 'center', weight: 800 });
    drawText(def.role, rect.x + 75, rect.y + 143, { size: 11, color: def.color, align: 'center', weight: 700 });
    const range = def.attack.maxRange > 1 ? ` at range ${def.attack.minRange}–${def.attack.maxRange}` : '';
    UI.area(rect, {
      enabled: !full, onClick: () => pickClass(cls),
      tip: { title: `${def.name} · ${def.role}`,
        body: `${def.blurb} HP ${def.hp}, move ${def.move}, armour ${def.armor}. ${def.attack.name}: ${def.attack.damage} damage${range}. ${skill.name}: ${skill.description} Uses ${familiesText(cls)}, ${CLASSES[cls].armor} armour.` },
    });
  });

  drawText('YOUR PARTY · slots 1–2 start on the front line', 24, 414, { size: 11, color: COLOR.faint, weight: 800 });
  for (let i = 0; i < PARTY_SIZE; i++) {
    const rect = { x: 24 + i * 190, y: 422, w: 180, h: 150 }, cls = creation.picks[i];
    roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 10);
    ctx.fillStyle = cls ? '#1d1829' : '#141018'; ctx.fill();
    ctx.strokeStyle = cls ? UNIT_TYPES[cls].color : '#3a3248'; ctx.lineWidth = 1.5; if (!cls) ctx.setLineDash([6, 5]); ctx.stroke(); ctx.setLineDash([]);
    if (!cls) {
      drawText(`Slot ${i + 1}`, rect.x + 90, rect.y + 70, { size: 15, color: COLOR.faint, align: 'center', weight: 800 });
      drawText('Click a class above', rect.x + 90, rect.y + 90, { size: 11, color: COLOR.faint, align: 'center', weight: 500 });
      continue;
    }
    softGlow(ctx, rect.x + 90, rect.y + 70, 50, `${UNIT_TYPES[cls].color}30`);
    ctx.save(); ctx.translate(rect.x + 90, rect.y + 104); ctx.scale(1.5, 1.5); drawFigure(ctx, LOOKS[cls], { walk: 0, breathe: Math.sin(now / 400 + i) * 0.7, swing: 0, t: now / 1000, seed: i }); ctx.restore();
    drawText(creation.names[i], rect.x + 90, rect.y + 124, { size: 15, color: '#fff', align: 'center', weight: 800 });
    drawText(UNIT_TYPES[cls].name, rect.x + 90, rect.y + 141, { size: 11, color: UNIT_TYPES[cls].color, align: 'center', weight: 700 });
    UI.button({ x: rect.x + rect.w - 30, y: rect.y + 6, w: 24, h: 22 }, '✕', { size: 11, onClick: () => { creation.picks.splice(i, 1); creation.names.splice(i, 1); },
      tip: { title: 'Remove', body: `Take the ${UNIT_TYPES[cls].name} out of the party.` } });
    UI.button({ x: rect.x + 6, y: rect.y + 6, w: 24, h: 22 }, '⟳', { size: 11, onClick: () => { creation.names[i] = creationName(cls, creation.names[i]); },
      tip: { title: 'New name', body: 'Roll a different name.' } });
  }

  const ready = creation.picks.length === PARTY_SIZE;
  UI.button({ x: 790, y: 422, w: 186, h: 48 }, 'Begin adventure', { kind: 'primary', size: 16, enabled: ready, onClick: beginAdventure,
    tip: ready ? null : { title: 'Pick four heroes', body: `${PARTY_SIZE - creation.picks.length} more to go.` } });
  UI.button({ x: 790, y: 476, w: 186, h: 30 }, 'Classic four', { size: 12, onClick: () => {
    creation.picks = [...CLASSIC_LINEUP]; creation.names = CLASSIC_LINEUP.map(c => CLASSES[c].names[0]);
  }, tip: { title: 'Classic four', body: 'Fighter, Rogue, Ranger and Mage: the original party.' } });
  UI.button({ x: 790, y: 510, w: 186, h: 30 }, 'Random party', { size: 12, onClick: () => {
    creation.picks = []; creation.names = [];
    for (const cls of [...CLASS_ORDER].sort(() => Math.random() - 0.5).slice(0, PARTY_SIZE)) pickClass(cls);
  } });
  UI.button({ x: 790, y: 544, w: 186, h: 28 }, 'Back', { size: 12, onClick: () => { screen = 'menu'; } });

  drawText('MAP SIZE', 780, 607, { size: 11, color: COLOR.faint, align: 'right', weight: 800 });
  MAP_SIZE_ORDER.forEach((key, i) => {
    const def = MAP_SIZES[key];
    UI.button({ x: 790 + i * 63, y: 588, w: 60, h: 28 }, def.label, { size: 12, kind: creation.mapSize === key ? 'active' : 'normal',
      onClick: () => { creation.mapSize = key; },
      tip: { title: `${def.label} map`, body: `Each dungeon floor is ${def.size} × ${def.size} squares with ${def.minRooms}–${def.maxRooms} rooms.${key === 'small' ? ' The classic size.' : ' More to explore, more monsters and more treasure on every floor.'}` } });
  });

  const roles = creation.picks.map(c => UNIT_TYPES[c].role);
  const tips = [];
  if (creation.picks.length && !creation.picks.some(c => ['cleric', 'bard', 'paladin', 'necromancer'].includes(c))) tips.push('no one can heal in battle');
  if (creation.picks.length >= 3 && !creation.picks.some(c => UNIT_TYPES[c].attack.maxRange > 1)) tips.push('no ranged attacker');
  drawText(tips.length ? `Note: ${tips.join(' and ')}. That's allowed, just harder.` : roles.length ? `Roles: ${roles.join(', ')}.` : 'Recruit more heroes later at the Adventurers\' Guild (up to 8 on the roster).',
    24, 602, { size: 12, color: tips.length ? '#ffb070' : COLOR.faint, weight: 600 });
  UI.drawTip();
}
