'use strict';
/* =========================================================================
   15. EXPLORATION UI
   ========================================================================= */

const EXPLORE_PAD = [
  ['left', '↶', 'A'], ['forward', '↑', 'W'], ['right', '↷', 'D'],
  ['strafeLeft', '←', 'Q'], ['back', '↓', 'S'], ['strafeRight', '→', 'E'],
];
const EXPLORE_HINT = 'W/S or ↑/↓ move · A/D or ←/→ turn · Q/E strafe · M map · C heroes & inventory · T town';
const MINIMAP = { size: 165, y: 334 };        // the close-up is the same size whatever the floor's size

const townButton = () => ({ x: PANEL.x + 116, y: 310, w: 140, h: 22 });
const heroesButton = () => ({ x: PANEL.x + 12, y: 310, w: 98, h: 22 });

function exploreButtons() {
  return EXPLORE_PAD.map(([id, label, hotkey], i) => ({
    id, label, hotkey, x: PANEL.x + 12 + (i % 3) * 84, y: 510 + Math.floor(i / 3) * 46, w: 76, h: 38,
  }));
}

function drawExplore(now) {
  drawBackground();
  drawText('EMBERFALL', 20, 30, { size: 18, color: COLOR.title, weight: 800 });
  const theme = themeById(dungeon.theme), blessing = SHRINE_BLESSINGS[party.buffs.shrine];
  drawText(`Depth ${dungeon.depth} · ${theme.name}`, 190, 30, { color: COLOR.muted });
  ctx.font = font(13, 600);
  let hx = 200 + ctx.measureText(`Depth ${dungeon.depth} · ${theme.name}`).width;
  drawText(`${party.gold} gold`, hx, 30, { color: COLOR.gold }); hx += ctx.measureText(`${party.gold} gold`).width + 16;
  for (const color of dungeon.keys) {                                            // keys in hand
    const c = KEY_COLORS[color].color;
    ctx.strokeStyle = c; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(hx + 5, 25, 4, 0, TAU); ctx.stroke();
    ctx.fillStyle = c; ctx.fillRect(hx + 9, 24, 10, 2.5); ctx.fillRect(hx + 15, 24, 2.5, 5);
    hx += 24;
  }
  if (dungeon.keys.size) hx += 8;
  if (blessing) drawText(blessing.name, hx, 30, { color: '#c8a8ff', weight: 700 });
  drawText('FACING', 20, 56, { size: 10, color: COLOR.faint, weight: 700 });
  drawText(['East', 'South', 'West', 'North'][explorer.dir], 20, 76, { size: 16, color: COLOR.text, weight: 700 });

  const v = BOARD.view;
  renderRaycast(now);
  ctx.save();
  ctx.beginPath(); ctx.rect(v.x, v.y, v.w, v.h); ctx.clip();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(Ray.canvas, v.x, v.y, v.w, v.h);
  ctx.imageSmoothingEnabled = true;

  const vignette = ctx.createRadialGradient(v.x + v.w / 2, v.y + v.h / 2, 160, v.x + v.w / 2, v.y + v.h / 2, 420);
  vignette.addColorStop(0, 'rgba(0,0,0,0)'); vignette.addColorStop(1, 'rgba(4,2,10,.55)');
  ctx.fillStyle = vignette; ctx.fillRect(v.x, v.y, v.w, v.h);

  if (explorer.message && now < explorer.message.until) {
    ctx.globalAlpha = clamp((explorer.message.until - now) / 400, 0, 1);
    ctx.font = font(15, 600);
    const tw = ctx.measureText(explorer.message.text).width + 32;
    roundRectPath(ctx, v.x + v.w / 2 - tw / 2, v.y + v.h - 62, tw, 36, 8);
    ctx.fillStyle = 'rgba(12,10,20,.82)'; ctx.fill();
    ctx.strokeStyle = '#5b4f7c'; ctx.lineWidth = 1.5; ctx.stroke();
    drawText(explorer.message.text, v.x + v.w / 2, v.y + v.h - 39, { size: 15, color: '#fff', align: 'center' });
    ctx.globalAlpha = 1;
  }

  if (explorer.transition) {
    const p = clamp((now - explorer.transition.start) / (explorer.transition.ms || 800), 0, 1);
    ctx.fillStyle = `rgba(150,20,20,${0.5 * Math.sin(p * Math.PI)})`; ctx.fillRect(v.x, v.y, v.w, v.h);
    ctx.fillStyle = `rgba(5,3,10,${p * p})`; ctx.fillRect(v.x, v.y, v.w, v.h);
    ctx.save();
    ctx.translate(v.x + v.w / 2, v.y + v.h / 2);
    ctx.scale(0.8 + p * 0.5, 0.8 + p * 0.5);
    ctx.font = font(56, 800); ctx.textAlign = 'center';
    ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.strokeText(explorer.transition.text, 0, 18);
    ctx.fillStyle = '#ffd35a'; ctx.fillText(explorer.transition.text, 0, 18);
    ctx.restore();
  }
  ctx.restore();

  ctx.strokeStyle = COLOR.border; ctx.lineWidth = 2; ctx.strokeRect(v.x + 1, v.y, v.w - 1, v.h);
  drawText(EXPLORE_HINT, 20, 626, { size: 12, color: COLOR.faint, weight: 500 });
  drawExplorePanel(now);
  if (dungeon.overlay && !sheet.open) { UI.begin(); drawDungeonOverlay(now); UI.drawTip(); }
  if (sheet.open) { UI.begin(); drawSheet(now); UI.drawTip(); }
}

/** Shrine and merchant windows, drawn over the dungeon view. */
function drawDungeonOverlay(now) {
  if (dungeon.overlay.kind === 'map') return drawFullMap(now);
  const o = dungeon.overlay, v = BOARD.view;
  const box = { x: v.x + 24, y: v.y + 24, w: v.w - 48, h: v.h - 48 };
  ctx.fillStyle = 'rgba(5,3,10,.55)'; ctx.fillRect(v.x, v.y, v.w, v.h);
  roundRectPath(ctx, box.x, box.y, box.w, box.h, 14);
  ctx.fillStyle = 'rgba(18,14,28,.96)'; ctx.fill();
  ctx.strokeStyle = o.kind === 'shrine' ? '#8a6ac8' : '#b08a4a'; ctx.lineWidth = 2; ctx.stroke();
  UI.area(box, { enabled: false });
  UI.button({ x: box.x + box.w - 104, y: box.y + 16, w: 88, h: 30 }, 'Leave', { size: 13, onClick: closeOverlay });
  if (o.kind === 'shrine') drawShrineOverlay(o, box);
  else drawMerchantOverlay(o, box);
}

function drawShrineOverlay(shrine, box) {
  drawText('An Ancient Shrine', box.x + 24, box.y + 38, { size: 22, color: COLOR.title, weight: 800 });
  drawText('Kneel and accept one blessing. It lasts until the party returns to town, and replaces any other shrine blessing.', box.x + 24, box.y + 62, { size: 12, color: COLOR.muted, weight: 500 });
  const current = party.buffs.shrine && SHRINE_BLESSINGS[party.buffs.shrine];
  if (current) drawText(`Current: ${current.name}`, box.x + 24, box.y + 82, { size: 12, color: '#c8a8ff', weight: 700 });
  const cw = (box.w - 48 - 24) / 3;
  shrine.offer.forEach((id, i) => {
    const b = SHRINE_BLESSINGS[id], x = box.x + 24 + i * (cw + 12), y = box.y + 104, h = box.h - 132;
    const hover = pointInRect(pointer, { x, y, w: cw, h });
    roundRectPath(ctx, x, y, cw, h, 12);
    ctx.fillStyle = hover ? '#2a2238' : '#1d1829'; ctx.fill();
    ctx.strokeStyle = hover ? COLOR.gold : '#4a3f63'; ctx.lineWidth = 2; ctx.stroke();
    softGlow(ctx, x + cw / 2, y + 80, 56, 'rgba(192,138,255,.28)');
    drawIcon(ctx, b.icon, x + cw / 2, y + 80, 2.2);
    drawText(b.name, x + cw / 2, y + 160, { size: 15, color: '#fff', align: 'center', weight: 800 });
    wrapLines(b.about, cw - 30, 13).forEach((line, j) => drawText(line, x + cw / 2, y + 188 + j * 18, { size: 13, color: COLOR.text, align: 'center', weight: 500 }));
    UI.button({ x: x + 24, y: y + h - 56, w: cw - 48, h: 38 }, 'Accept', { kind: 'primary', size: 14, onClick: () => acceptBlessing(shrine, id) });
  });
}

function drawMerchantOverlay(merchant, box) {
  drawText('Travelling Merchant', box.x + 24, box.y + 38, { size: 22, color: COLOR.title, weight: 800 });
  drawText('"Prices are higher down here, friend. So is the risk of shopping in town."', box.x + 24, box.y + 62, { size: 12, color: COLOR.muted, weight: 500 });
  drawText(`${party.gold} gold · inventory ${party.stash.length}/${STASH_LIMIT}`, box.x + box.w - 120, box.y + 66, { size: 12, color: COLOR.gold, align: 'right', weight: 700 });
  merchant.stock.forEach((line, i) => {
    const y = box.y + 84 + i * 62, x = box.x + 24, w = box.w - 48;
    roundRectPath(ctx, x, y, w, 54, 8); ctx.fillStyle = '#1d1829'; ctx.fill();
    ctx.strokeStyle = line.kind === 'gear' ? rarityColor(line.item) || '#2f2742' : '#2f2742'; ctx.lineWidth = 1.4; ctx.stroke();
    ball(ctx, x + 30, y + 27, 20, '#120f1c');
    const gear = line.kind === 'gear', item = gear ? line.item : CONSUMABLES[line.kind];
    drawIcon(ctx, item.icon, x + 30, y + 27, 1.05, item.color);
    drawText(gear ? item.name : item.name, x + 62, y + 22, { size: 14, color: gear ? rarityColor(item) : '#fff', weight: 700 });
    const detail = gear ? `${RARITIES[item.rarity].label} ${item.slot} · ${itemStatText(item) || 'Basic gear'}` : `${item.text} You have ${party.items[line.kind]}/${MAX_CARRY}.`;
    drawText(detail.length > 70 ? detail.slice(0, 69) + '…' : detail, x + 62, y + 41, { size: 11, color: COLOR.muted, weight: 500 });
    const full = gear ? party.stash.length >= STASH_LIMIT : party.items[line.kind] >= MAX_CARRY;
    const label = line.sold ? 'Sold' : `${line.price}g`;
    UI.button({ x: x + w - 110, y: y + 10, w: 96, h: 34 }, label, {
      enabled: !line.sold && !full && party.gold >= line.price, kind: 'primary', size: 13,
      tip: gear ? { title: itemTitle(item), body: `${itemStatText(item)}. Goes to the party inventory (press C to equip).` } : full ? { title: 'Carrying all you can', body: `${MAX_CARRY} at most.` } : null,
      onClick: () => { const note = buyFromMerchant(merchant, i); if (note) showMessage(note); },
    });
  });
}

function drawExplorePanel(now) {
  const { x, y, w, h } = PANEL;
  roundRectPath(ctx, x, y, w, h, 12);
  ctx.fillStyle = COLOR.panel; ctx.fill();
  ctx.strokeStyle = COLOR.border; ctx.lineWidth = 2; ctx.stroke();

  drawText('PARTY', x + 16, y + 24, { size: 10, color: COLOR.faint, weight: 700 });
  activeHeroes().forEach((hero, i) => {
    const rowY = y + 34 + i * 48, fallen = hero.hp <= 0;
    ctx.save();
    ctx.globalAlpha = fallen ? 0.35 : 1;
    ctx.translate(x + 34, rowY + 42); ctx.scale(0.72, 0.72);
    drawFigure(ctx, LOOKS[hero.cls], { walk: 0, breathe: Math.sin(now / 400 + i) * 0.6, swing: 0, t: now / 1000, seed: i + 1 });
    ctx.restore();
    drawText(`${hero.name} · Lv ${hero.level}`, x + 62, rowY + 18, { size: 14, color: fallen ? COLOR.muted : '#fff', weight: 700 });
    drawText(fallen ? 'Fallen' : `${hero.hp} / ${hero.maxHp}`, x + w - 16, rowY + 18,
      { size: 11, color: fallen ? '#ff7a7a' : '#bbb', align: 'right' });
    const frac = hero.hp / hero.maxHp;
    ctx.fillStyle = '#000'; ctx.fillRect(x + 62, rowY + 26, w - 78, 8);
    ctx.fillStyle = COLOR.heroHp[frac > 0.5 ? 0 : frac > 0.25 ? 1 : 2];
    ctx.fillRect(x + 62, rowY + 26, (w - 78) * frac, 8);
  });

  const heroesBtn = heroesButton(), hoverHeroes = pointInRect(pointer, heroesBtn);
  roundRectPath(ctx, heroesBtn.x, heroesBtn.y, heroesBtn.w, heroesBtn.h, 6);
  ctx.fillStyle = hoverHeroes ? '#3a2f52' : '#1f1a2e'; ctx.fill(); ctx.strokeStyle = '#5b4f7c'; ctx.lineWidth = 1.5; ctx.stroke();
  drawText(`Heroes (C)${party.stash.length ? ` · ${party.stash.length}` : ''}`, heroesBtn.x + heroesBtn.w / 2, heroesBtn.y + 15, { size: 11, color: '#fff', align: 'center', weight: 700 });
  drawMinimap(x + (w - MINIMAP.size) / 2, MINIMAP.y, now);
  const home = townButton(), canLeave = onLadder() || party.items.recall > 0, hover = canLeave && pointInRect(pointer, home);
  roundRectPath(ctx, home.x, home.y, home.w, home.h, 6);
  ctx.fillStyle = hover ? '#3a2f52' : '#1f1a2e'; ctx.fill();
  ctx.strokeStyle = onLadder() ? COLOR.gold : canLeave ? '#5b4f7c' : '#2b2538'; ctx.lineWidth = 1.5; ctx.stroke();
  drawText(onLadder() ? (dungeon.depth > 1 ? `Climb to depth ${dungeon.depth - 1} (T)` : 'Climb to town (T)') : `Recall scroll ×${party.items.recall} (T)`, home.x + home.w / 2, home.y + 15,
    { size: 11, color: canLeave ? '#fff' : COLOR.faint, align: 'center', weight: 700 });

  for (const b of exploreButtons()) {
    const hovered = pointInRect(pointer, b);
    roundRectPath(ctx, b.x, b.y, b.w, b.h, 8);
    ctx.fillStyle = hovered ? '#2e2742' : '#1f1a2e'; ctx.fill();
    ctx.strokeStyle = hovered ? COLOR.gold : '#5b4f7c'; ctx.lineWidth = 2; ctx.stroke();
    drawText(b.label, b.x + b.w / 2, b.y + 27, { size: 20, color: '#fff', align: 'center', weight: 700 });
    drawText(b.hotkey, b.x + b.w - 8, b.y + 13, { size: 9, color: COLOR.gold, align: 'right', weight: 700 });
  }
}

/* ---- the party's map: a close-up in the side panel, and a full-screen map with a key ----
   Drawn like a map inked on parchment: unexplored rock is bare parchment, the explored floor is
   pale stone cut into it, and walls are dark ridges along its edges. Things are marked with small
   inked symbols, the same ones the key shows. */

const PARCH = {
  ink: '#3a2614', inkSoft: '#6a4a2a', wall: '#4a3220', edge: '#8a6a44',
  title: '#4a2c12', text: '#3a2614', faint: '#7a5a3a', frame: '#5a3a1c', frameLight: '#8a6038',
};

const MAP_COLORS = {
  door: '#7a4a22', gate: '#5a5e6a', secret: '#7a3fb0', pillar: '#6a5236',
  enemies: '#b3261e', boss: '#d4561a', elite: '#e0a81c', chest: '#d9a21c', fountain: '#2a78b8', stairs: '#3a2614', exit: '#2f8a3a',
  shrine: '#7a3fb0', merchant: '#1f8a78', trap: '#b0207a', lever: '#c07a18', leverPulled: '#2f8a3a', party: '#ffffff',
};

const serifFont = (size, weight = 700) => `${weight} ${size}px Georgia, "Palatino Linotype", "Times New Roman", serif`;
function drawSerif(text, x, y, { size = 14, color = PARCH.text, align = 'left', weight = 700 } = {}) {
  ctx.font = serifFont(size, weight); ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x, y);
}

/** Parchment and pale floor stone, as repeating patterns (made once). */
const MapArt = { patterns: null };
function mapPatterns() {
  if (MapArt.patterns) return MapArt.patterns;
  const make = (paint) => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), img = g.createImageData(64, 64);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      const [r, gg, b] = paint(x, y), p = (y * 64 + x) * 4;
      img.data[p] = clamp(r, 0, 255); img.data[p + 1] = clamp(gg, 0, 255); img.data[p + 2] = clamp(b, 0, 255); img.data[p + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return ctx.createPattern(c, 'repeat');
  };
  const parchment = make((x, y) => {
    const n = valueNoise(x, y, 32, 201) * 0.5 + valueNoise(x, y, 16, 202) * 0.3 + valueNoise(x, y, 8, 203) * 0.15 + hash(x, y, 204) * 0.08;
    const k = 0.74 + n * 0.32 - (hash(x >> 1, y >> 1, 205) > 0.985 ? 0.18 : 0);
    return [196 * k, 160 * k, 108 * k];
  });
  const stone = make((x, y) => {
    const n = valueNoise(x, y, 16, 211) * 0.5 + valueNoise(x, y, 8, 212) * 0.3 + hash(x, y, 213) * 0.2;
    const k = 0.9 + n * 0.16 - (hash(x, y, 214) > 0.97 ? 0.08 : 0);
    return [226 * k, 206 * k, 160 * k];
  });
  return (MapArt.patterns = { parchment, stone });
}

/** The way through a door cell: 'x' when the passage runs east–west, 'y' when north–south. */
const doorwayAxis = (x, y) => { const d = dungeon.doors.get(cellKey({ x, y })); return (d && d.axis) || doorAxis(dungeon.grid, x, y) || 'x'; };

/** One map symbol, centred on (cx, cy) in a square `s` wide. Shared by the map and its key. */
function drawMapIcon(kind, cx, cy, s, opts = {}) {
  const r = s * 0.32, ink = PARCH.ink;
  ctx.lineWidth = Math.max(1, s * 0.08); ctx.strokeStyle = ink; ctx.lineJoin = 'round';
  const blob = (fill, rad = r) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(cx, cy, rad, 0, TAU); ctx.fill(); ctx.stroke(); };
  switch (kind) {
    case 'enemies': {                                                       // a little horned head
      ctx.fillStyle = MAP_COLORS.enemies; ctx.beginPath();
      ctx.moveTo(cx - r, cy - r * 1.1); ctx.lineTo(cx - r * 0.45, cy - r * 0.45); ctx.lineTo(cx + r * 0.45, cy - r * 0.45); ctx.lineTo(cx + r, cy - r * 1.1);
      ctx.lineTo(cx + r * 0.9, cy + r * 0.2); ctx.quadraticCurveTo(cx, cy + r * 1.3, cx - r * 0.9, cy + r * 0.2); ctx.closePath(); ctx.fill(); ctx.stroke();
      return;
    }
    case 'elite': {                                                         // a bounty's monster: a horned head on a gold disc
      blob(MAP_COLORS.elite, r * 1.45);
      const q = r * 0.78;
      ctx.fillStyle = MAP_COLORS.enemies; ctx.beginPath();
      ctx.moveTo(cx - q, cy - q * 1.1); ctx.lineTo(cx - q * 0.45, cy - q * 0.45); ctx.lineTo(cx + q * 0.45, cy - q * 0.45); ctx.lineTo(cx + q, cy - q * 1.1);
      ctx.lineTo(cx + q * 0.9, cy + q * 0.2); ctx.quadraticCurveTo(cx, cy + q * 1.3, cx - q * 0.9, cy + q * 0.2); ctx.closePath(); ctx.fill(); ctx.stroke();
      return;
    }
    case 'boss': {                                                          // a star
      ctx.fillStyle = MAP_COLORS.boss; ctx.beginPath();
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i & 1 ? r * 0.6 : r * 1.45; ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
      ctx.closePath(); ctx.fill(); ctx.stroke(); return;
    }
    case 'chest':
      ctx.fillStyle = MAP_COLORS.chest; ctx.fillRect(cx - r, cy - r * 0.7, r * 2, r * 1.4); ctx.strokeRect(cx - r, cy - r * 0.7, r * 2, r * 1.4);
      ctx.beginPath(); ctx.moveTo(cx - r, cy - r * 0.15); ctx.lineTo(cx + r, cy - r * 0.15); ctx.stroke(); return;
    case 'fountain':
      blob(MAP_COLORS.fountain);
      ctx.strokeStyle = 'rgba(220,240,255,.9)'; ctx.lineWidth = Math.max(1, s * 0.06); ctx.beginPath(); ctx.arc(cx, cy, r * 0.45, 0, TAU); ctx.stroke(); return;
    case 'stairs': {                                                        // steps going down
      ctx.fillStyle = ink;
      for (let i = 0; i < 3; i++) ctx.fillRect(cx - r * 1.1 + i * r * 0.75, cy - r * 1.05 + i * r * 0.7, r * 2.2 - i * r * 0.75, r * 0.5);
      return;
    }
    case 'exit': {                                                          // steps going up, in green
      ctx.fillStyle = MAP_COLORS.exit;
      for (let i = 0; i < 3; i++) ctx.fillRect(cx - r * 1.1 + i * r * 0.75, cy + r * 0.55 - i * r * 0.7, r * 2.2 - i * r * 0.75, r * 0.5);
      ctx.beginPath(); ctx.moveTo(cx - r * 1.1, cy - r * 0.3); ctx.lineTo(cx - r * 0.5, cy - r * 1.2); ctx.lineTo(cx + r * 0.1, cy - r * 0.3); ctx.closePath(); ctx.fill();
      return;
    }
    case 'shrine':
      ctx.fillStyle = MAP_COLORS.shrine; ctx.beginPath(); ctx.moveTo(cx, cy - r * 1.2); ctx.lineTo(cx + r * 1.05, cy + r * 0.85); ctx.lineTo(cx - r * 1.05, cy + r * 0.85); ctx.closePath(); ctx.fill(); ctx.stroke(); return;
    case 'merchant':
      blob(MAP_COLORS.merchant);
      ctx.fillStyle = '#f0d070'; ctx.beginPath(); ctx.arc(cx, cy, r * 0.4, 0, TAU); ctx.fill(); return;
    case 'trap':
      ctx.strokeStyle = MAP_COLORS.trap; ctx.lineWidth = Math.max(1.4, s * 0.12);
      ctx.beginPath(); ctx.moveTo(cx - r, cy - r); ctx.lineTo(cx + r, cy + r); ctx.moveTo(cx + r, cy - r); ctx.lineTo(cx - r, cy + r); ctx.stroke(); return;
    case 'key': {
      ctx.fillStyle = KEY_COLORS[opts.color || 'bronze'].color;
      ctx.beginPath(); ctx.moveTo(cx, cy - r * 1.3); ctx.lineTo(cx + r * 1.3, cy); ctx.lineTo(cx, cy + r * 1.3); ctx.lineTo(cx - r * 1.3, cy); ctx.closePath(); ctx.fill(); ctx.stroke(); return;
    }
    case 'lever': case 'leverPulled': {
      const tilt = kind === 'lever' ? -0.5 : 0.5;
      ctx.strokeStyle = ink; ctx.lineWidth = Math.max(1.2, s * 0.1);
      ctx.beginPath(); ctx.moveTo(cx, cy + r); ctx.lineTo(cx + Math.sin(tilt) * r * 1.6, cy + r - Math.cos(tilt) * r * 1.6); ctx.stroke();
      ctx.lineWidth = Math.max(1, s * 0.08);
      blob(MAP_COLORS[kind], r * 0.55); return;
    }
    case 'pillar': {
      ctx.fillStyle = MAP_COLORS.pillar; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,240,210,.45)'; ctx.beginPath(); ctx.arc(cx - r * 0.3, cy - r * 0.3, r * 0.35, 0, TAU); ctx.fill(); return;
    }
    case 'party': {
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(opts.angle || 0);
      ctx.fillStyle = MAP_COLORS.party; ctx.lineWidth = Math.max(1.2, s * 0.09);
      ctx.beginPath(); ctx.moveTo(r * 1.5, 0); ctx.lineTo(-r * 1.05, -r * 1.05); ctx.lineTo(-r * 0.5, 0); ctx.lineTo(-r * 1.05, r * 1.05); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore(); return;
    }
    default: blob(MAP_COLORS[kind] || '#fff');
  }
}

/** A door, locked door or gate across a passage centred on (cx, cy): a bar from wall to wall. */
function drawDoorwayAt(tile, door, cx, cy, s, opened, axis) {
  const across = s * 1.05, thick = Math.max(2, s * 0.24);
  const bar = (fill, w = thick) => {
    const [bx, by, bw, bh] = axis === 'x' ? [cx - w / 2, cy - across / 2, w, across] : [cx - across / 2, cy - w / 2, across, w];
    ctx.fillStyle = fill; ctx.fillRect(bx, by, bw, bh); ctx.strokeStyle = PARCH.ink; ctx.lineWidth = 1; ctx.strokeRect(bx, by, bw, bh);
  };
  if (opened) {                                                           // an open door leaves its posts at the walls
    ctx.fillStyle = MAP_COLORS.door; const p = s * 0.16;
    if (axis === 'x') { ctx.fillRect(cx - thick / 2, cy - across / 2, thick, p); ctx.fillRect(cx - thick / 2, cy + across / 2 - p, thick, p); }
    else { ctx.fillRect(cx - across / 2, cy - thick / 2, p, thick); ctx.fillRect(cx + across / 2 - p, cy - thick / 2, p, thick); }
    return;
  }
  if (tile === MAP.GATE) {
    bar(MAP_COLORS.gate);
    ctx.fillStyle = '#c8ccd8';
    for (let i = 1; i < 4; i++) {
      const t = -across / 2 + across * i / 4;
      if (axis === 'x') ctx.fillRect(cx - thick / 2 - 1, cy + t - 0.5, thick + 2, 1); else ctx.fillRect(cx + t - 0.5, cy - thick / 2 - 1, 1, thick + 2);
    }
    return;
  }
  if (tile === MAP.LOCKED) {
    bar(KEY_COLORS[door ? door.color : 'gold'].color, thick * 1.2);
    ctx.fillStyle = PARCH.ink; ctx.beginPath(); ctx.arc(cx, cy, Math.max(1.2, s * 0.08), 0, TAU); ctx.fill();
    return;
  }
  bar(MAP_COLORS.door);
}

/**
 * Draw the explored part of the floor at `s` pixels per cell, with the map's (0,0) at (ox, oy).
 * Only cells from (x0,y0) to (x1,y1) are drawn. `bg` is the screen rectangle to cover with parchment.
 * opts.all draws the whole floor, secrets and hidden traps included (the generator test bench);
 * opts.party false leaves out the party's marker.
 */
function drawPartyMap(ox, oy, s, x0, y0, x1, y1, now, bg, opts = {}) {
  const n = DUNGEON.size, grid = dungeon.grid, { parchment, stone } = mapPatterns(), all = !!opts.all;
  const xa = Math.max(0, x0), ya = Math.max(0, y0), xb = Math.min(n - 1, x1), yb = Math.min(n - 1, y1);
  const seen = (x, y) => inMap(x, y) && (all || !!dungeon.explored[cellKey({ x, y })]);
  const passable = t => t === MAP.FLOOR || t === MAP.PILLAR || t === MAP.DOOR || t === MAP.LOCKED || t === MAP.GATE || isStairsTile(t);   // stairs show as a niche with their mark
  const open = (x, y) => inMap(x, y) && passable(grid[y][x]) && !(grid[y][x] === MAP.PILLAR && wallGapAt(dungeon, x, y));   // bars, rubble and arches show as wall

  ctx.save();
  ctx.translate(ox, oy);                                                  // patterns move with the map
  if (bg) { ctx.fillStyle = parchment; ctx.fillRect(bg.x - ox, bg.y - oy, bg.w, bg.h); }

  // Each explored floor cell reaches a little way into the walls around it, so walls between two
  // passages come out as thin ridges, but never into floor that has not been seen yet.
  const e = s * 0.24, band = s * 0.24, cells = [];
  for (let y = Math.max(0, ya - 1); y <= Math.min(n - 1, yb + 1); y++) for (let x = Math.max(0, xa - 1); x <= Math.min(n - 1, xb + 1); x++) {
    if (!seen(x, y) || !open(x, y)) continue;
    const grow = STEP.map(([dx, dy]) => (open(x + dx, y + dy) && !seen(x + dx, y + dy) ? 0 : 1));   // east, south, west, north
    cells.push({ x, y, grow });
  }
  const cellPath = (extra, dx = 0, dy = 0) => {
    ctx.beginPath();
    for (const { x, y, grow } of cells) {
      const l = x * s - grow[2] * extra, t = y * s - grow[3] * extra;
      ctx.rect(l + dx, t + dy, (x + 1) * s + grow[0] * extra - l, (y + 1) * s + grow[1] * extra - t);
    }
  };
  ctx.fillStyle = PARCH.wall; cellPath(e + band); ctx.fill();           // the walls: a dark ridge round the floor
  ctx.save();
  cellPath(e); ctx.clip();
  ctx.fillStyle = PARCH.edge; ctx.fillRect(xa * s - s, ya * s - s, (xb - xa + 3) * s, (yb - ya + 3) * s);   // the walls' shadow on the floor
  ctx.fillStyle = stone; cellPath(e, s * 0.1, s * 0.1); ctx.fill();
  if (s >= 10) {                                                          // flagstones in rooms
    ctx.strokeStyle = 'rgba(110,80,40,.18)'; ctx.lineWidth = 1;
    for (const { x, y } of cells) if (roomAt(dungeon, x, y)) ctx.strokeRect(x * s + 0.5, y * s + 0.5, s - 1, s - 1);
  }
  ctx.restore();

  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
    if (!seen(x, y)) continue;
    const tile = grid[y][x], key = cellKey({ x, y }), door = dungeon.doors.get(key);
    if (tile === MAP.DOOR || tile === MAP.LOCKED || tile === MAP.GATE) drawDoorwayAt(tile, door, x * s + s / 2, y * s + s / 2, s, false, doorwayAxis(x, y));
    else if (tile === MAP.FLOOR && door && s >= 8) drawDoorwayAt(tile, door, x * s + s / 2, y * s + s / 2, s, true, doorwayAxis(x, y));
    else if (tile === MAP.PILLAR && !wallGapAt(dungeon, x, y)) drawMapIcon('pillar', x * s + s / 2, y * s + s / 2, s);
    else if (tile === MAP.SECRET && (all || dungeon.spotted.has(key))) {   // a cracked wall the party has noticed
      ctx.fillStyle = 'rgba(122,63,176,.85)'; ctx.fillRect(x * s + s * 0.2, y * s + s * 0.2, s * 0.6, s * 0.6);
      ctx.strokeStyle = PARCH.ink; ctx.lineWidth = 1; ctx.strokeRect(x * s + s * 0.2, y * s + s * 0.2, s * 0.6, s * 0.6);
    }
  }
  for (const ent of dungeon.entities) {
    if (ent.x < xa - 1 || ent.x > xb + 1 || ent.y < ya - 1 || ent.y > yb + 1 || !seen(ent.x, ent.y) || (ent.hidden && !all)) continue;
    const kind = ent.kind === 'enemies' && ent.boss ? 'boss' : ent.kind === 'enemies' && ent.elite ? 'elite' : ent.kind === 'lever' && ent.pulled ? 'leverPulled' : ent.kind;
    drawMapIcon(kind, ent.x * s + s / 2, ent.y * s + s / 2, s, { color: ent.color });
  }
  if (opts.party !== false) { const pose = viewPose(now); drawMapIcon('party', pose.x * s, pose.y * s, s, { angle: pose.a }); }
  ctx.restore();
}

const MINIMAP_RADIUS = 5;                    // cells shown on each side of the party
const minimapRect = () => { const size = MINIMAP.size; return { x: PANEL.x + (PANEL.w - size) / 2, y: MINIMAP.y, w: size, h: size }; };

/** A parchment sheet in a dark wooden frame. */
function drawParchmentFrame(r, pad = 4) {
  ctx.fillStyle = PARCH.frame; ctx.fillRect(r.x - pad, r.y - pad, r.w + pad * 2, r.h + pad * 2);
  ctx.strokeStyle = PARCH.frameLight; ctx.lineWidth = 1; ctx.strokeRect(r.x - pad + 0.5, r.y - pad + 0.5, r.w + pad * 2 - 1, r.h + pad * 2 - 1);
  ctx.strokeStyle = '#1e1208'; ctx.strokeRect(r.x - 0.5, r.y - 0.5, r.w + 1, r.h + 1);
}

/** The close-up: the party in the middle, five squares each way, following as you walk. Click to open the full map. */
function drawMinimap(mx, my, now) {
  const r = { x: mx, y: my, w: MINIMAP.size, h: MINIMAP.size };
  const s = r.w / (MINIMAP_RADIUS * 2 + 1), pose = viewPose(now);
  const hover = pointInRect(pointer, r);
  drawParchmentFrame(r, 4);
  ctx.save();
  ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
  const ox = r.x + r.w / 2 - pose.x * s, oy = r.y + r.h / 2 - pose.y * s;
  const cx = Math.floor(pose.x), cy = Math.floor(pose.y), R = MINIMAP_RADIUS + 1;
  drawPartyMap(ox, oy, s, cx - R, cy - R, cx + R, cy + R, now, r);
  const vignette = ctx.createRadialGradient(r.x + r.w / 2, r.y + r.h / 2, r.w * 0.3, r.x + r.w / 2, r.y + r.h / 2, r.w * 0.75);
  vignette.addColorStop(0, 'rgba(60,36,14,0)'); vignette.addColorStop(1, 'rgba(60,36,14,.45)');   // browned edges
  ctx.fillStyle = vignette; ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.restore();
  if (hover) { ctx.strokeStyle = COLOR.gold; ctx.lineWidth = 2; ctx.strokeRect(r.x - 4, r.y - 4, r.w + 8, r.h + 8); }
  ctx.fillStyle = 'rgba(58,38,20,.85)'; ctx.fillRect(r.x, r.y + r.h - 16, r.w, 16);
  drawText('Click or press M for the full map', r.x + r.w / 2, r.y + r.h - 4, { size: 10, color: hover ? COLOR.gold : '#e8d6b0', align: 'center', weight: 600 });
}

const openMap = () => { if (dungeon && !dungeon.overlay && !explorer.transition) { dungeon.overlay = { kind: 'map' }; Sound.play('click'); } };

/** The full-screen map of everything explored on this floor, with its key. */
function drawFullMap(now) {
  const box = { x: 20, y: 14, w: 960, h: 612 };
  ctx.fillStyle = 'rgba(5,3,10,.8)'; ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);
  UI.area({ x: 0, y: 0, w: CONFIG.width, h: CONFIG.height }, { onClick: () => {}, sound: false });
  roundRectPath(ctx, box.x, box.y, box.w, box.h, 10);                    // a dark wooden board behind the sheets
  const wood = ctx.createLinearGradient(0, box.y, 0, box.y + box.h);
  wood.addColorStop(0, '#4a2f18'); wood.addColorStop(1, '#2e1c0e');
  ctx.fillStyle = wood; ctx.fill(); ctx.strokeStyle = '#8a6038'; ctx.lineWidth = 2; ctx.stroke();
  UI.area(box, { onClick: () => {}, sound: false });

  // the map is sized to fit inside the window with a margin all round
  const my = box.y + 22, s = Math.floor((box.y + box.h - 22 - my) / DUNGEON.size), mx = box.x + 22, size = DUNGEON.size * s;
  const sheet = { x: mx, y: my, w: size, h: size };
  drawParchmentFrame(sheet, 6);
  ctx.save(); ctx.beginPath(); ctx.rect(sheet.x, sheet.y, sheet.w, sheet.h); ctx.clip();
  drawPartyMap(mx, my, s, 0, 0, DUNGEON.size - 1, DUNGEON.size - 1, now, sheet);
  const vignette = ctx.createRadialGradient(mx + size / 2, my + size / 2, size * 0.35, mx + size / 2, my + size / 2, size * 0.72);
  vignette.addColorStop(0, 'rgba(60,36,14,0)'); vignette.addColorStop(1, 'rgba(60,36,14,.35)');
  ctx.fillStyle = vignette; ctx.fillRect(mx, my, size, size);
  ctx.restore();

  // the key, on its own sheet
  const key = { x: mx + size + 26, y: my, w: box.x + box.w - (mx + size + 26) - 22, h: size };
  drawParchmentFrame(key, 6);
  ctx.save(); ctx.translate(key.x, key.y); ctx.fillStyle = mapPatterns().parchment; ctx.fillRect(0, 0, key.w, key.h); ctx.restore();
  ctx.strokeStyle = PARCH.inkSoft; ctx.lineWidth = 1; ctx.strokeRect(key.x + 6.5, key.y + 6.5, key.w - 13, key.h - 13);
  const px = key.x + 20, pw = key.w - 40;
  let y = key.y + 40;
  drawSerif(`Depth ${dungeon.depth}`, px, y, { size: 24, color: PARCH.title });
  drawSerif(themeById(dungeon.theme).name, px, y + 20, { size: 14, color: PARCH.inkSoft, weight: 400 });
  UI.button({ x: key.x + key.w - 96, y: key.y + 16, w: 76, h: 28 }, 'Close', { size: 13, onClick: closeOverlay });
  y += 46;
  let explored = 0, open = 0;
  for (let i = 0; i < dungeon.grid.length * DUNGEON.size; i++) {
    const t = dungeon.grid[Math.floor(i / DUNGEON.size)][i % DUNGEON.size];
    if (structural(t) || t === MAP.PILLAR) { open++; if (dungeon.explored[i]) explored++; }
  }
  drawText(`Explored ${Math.round(100 * explored / Math.max(1, open))}% of this floor`, px, y, { size: 13, color: PARCH.text, weight: 700 });
  y += 22;
  drawText('Keys in hand:', px, y, { size: 12, color: PARCH.inkSoft, weight: 700 });
  let kx = px + 88;
  if (!dungeon.keys.size) drawText('none', kx, y, { size: 12, color: PARCH.faint });
  for (const color of dungeon.keys) {
    drawMapIcon('key', kx + 6, y - 4, 14, { color });
    drawText(KEY_COLORS[color].name, kx + 16, y, { size: 12, color: PARCH.text, weight: 700 });
    ctx.font = font(12, 700); kx += ctx.measureText(KEY_COLORS[color].name).width + 28;
  }
  y += 18;
  ctx.strokeStyle = PARCH.inkSoft; ctx.beginPath(); ctx.moveTo(px, y); ctx.lineTo(px + pw, y); ctx.stroke();
  y += 30;
  drawSerif('Key', px + pw / 2, y, { size: 26, color: PARCH.title, align: 'center' });
  y += 10;

  // A small sample of the map for each kind of ground, and the symbols for everything else.
  const ground = (kind, x, yy) => {
    const c = { x, y: yy - 12, w: 16, h: 16 }, { parchment, stone } = mapPatterns();
    ctx.save(); ctx.translate(c.x, c.y);
    if (kind === 'wall') { ctx.fillStyle = parchment; ctx.fillRect(0, 0, 16, 16); ctx.fillStyle = PARCH.wall; ctx.fillRect(6, 0, 4, 16); }
    else { ctx.fillStyle = PARCH.wall; ctx.fillRect(0, 0, 16, 16); ctx.fillStyle = PARCH.edge; ctx.fillRect(2, 2, 12, 12); ctx.fillStyle = stone; ctx.fillRect(3.5, 3.5, 10.5, 10.5);
      if (kind === 'room') { ctx.strokeStyle = 'rgba(110,80,40,.35)'; ctx.lineWidth = 1; ctx.strokeRect(5.5, 5.5, 6, 6); } }
    ctx.restore();
  };
  const doorSwatch = (tile, x, yy) => {                                   // a bit of corridor with the door across it
    ctx.save(); ctx.translate(x, yy - 12);
    ctx.fillStyle = mapPatterns().stone; ctx.fillRect(0, 2, 16, 12); ctx.fillStyle = PARCH.wall; ctx.fillRect(0, 0, 16, 2); ctx.fillRect(0, 14, 16, 2);
    drawDoorwayAt(tile, { color: 'bronze' }, 8, 8, 13, false, 'x');
    ctx.restore();
  };
  const legend = [
    ['party', 'Your party'], ['ground:floor', 'Corridor'], ['ground:room', 'Room'], ['ground:wall', 'Wall'],
    ['door', 'Wooden door'], ['locked', 'Locked door'], ['key', 'Key'], ['gate', 'Iron gate'],
    ['lever', 'Lever (raises a gate)'], ['pillar', 'Pillar'], ['secret', 'Cracked wall'], ['stairs', 'Stairs down'],
    ['boss', 'Floor boss'], ['elite', 'Bounty monster'], ['enemies', 'Monsters'], ['chest', 'Treasure chest'], ['fountain', 'Healing fountain'],
    ['shrine', 'Shrine'], ['merchant', 'Merchant'], ['trap', 'Spotted trap'], ['exit', dungeon && dungeon.depth > 1 ? 'Stairs up' : 'Stairs home'],
  ];
  legend.forEach(([kind, name], i) => {
    const lx = px + (i % 2) * (pw / 2), ly = y + Math.floor(i / 2) * 25 + 16;
    if (kind.startsWith('ground:')) ground(kind.slice(7), lx, ly);
    else if (kind === 'door') doorSwatch(MAP.DOOR, lx, ly);
    else if (kind === 'locked') doorSwatch(MAP.LOCKED, lx, ly);
    else if (kind === 'gate') doorSwatch(MAP.GATE, lx, ly);
    else if (kind === 'secret') { ctx.fillStyle = 'rgba(122,63,176,.85)'; ctx.fillRect(lx + 3, ly - 9, 10, 10); ctx.strokeStyle = PARCH.ink; ctx.lineWidth = 1; ctx.strokeRect(lx + 3, ly - 9, 10, 10); }
    else drawMapIcon(kind, lx + 8, ly - 4, 15, { angle: 0, color: 'bronze' });
    drawText(name, lx + 24, ly, { size: 12, color: PARCH.text, weight: 600 });
  });
  y += Math.ceil(legend.length / 2) * 25 + 34;
  drawText('Only places you have seen are shown.', px, y, { size: 11, color: PARCH.faint, weight: 500 });
  drawText('Press M or Esc to close.', px, y + 15, { size: 11, color: PARCH.faint, weight: 500 });
}
