'use strict';
/* =========================================================================
   15. EXPLORATION UI
   ========================================================================= */

const EXPLORE_PAD = [
  ['left', '↶', 'A'], ['forward', '↑', 'W'], ['right', '↷', 'D'],
  ['strafeLeft', '←', 'Q'], ['back', '↓', 'S'], ['strafeRight', '→', 'E'],
];
const EXPLORE_HINT = 'W/S or ↑/↓ move · A/D or ←/→ turn · Q/E strafe · M map · C heroes & inventory · T town';
const MINIMAP = { cell: 5, y: 334 };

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
    drawFigure(ctx, LOOKS[hero.cls], { walk: 0, breathe: Math.sin(now / 400 + i) * 0.6, swing: 0 });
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
  drawMinimap(x + (w - DUNGEON.size * MINIMAP.cell) / 2, MINIMAP.y, now);
  const home = townButton(), canLeave = onLadder() || party.items.recall > 0, hover = canLeave && pointInRect(pointer, home);
  roundRectPath(ctx, home.x, home.y, home.w, home.h, 6);
  ctx.fillStyle = hover ? '#3a2f52' : '#1f1a2e'; ctx.fill();
  ctx.strokeStyle = onLadder() ? COLOR.gold : canLeave ? '#5b4f7c' : '#2b2538'; ctx.lineWidth = 1.5; ctx.stroke();
  drawText(onLadder() ? 'Climb to town (T)' : `Recall scroll ×${party.items.recall} (T)`, home.x + home.w / 2, home.y + 15,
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

/* ---- the party's map: a close-up in the side panel, and a full-screen map with a legend ---- */

const MAP_COLORS = {
  floor: '#4a4358', room: '#544b66', wall: '#1c1824', door: '#9a6a3a', gate: '#9aa4b8', secret: '#8a6aff', pillar: '#b8b0c8',
  enemies: '#ff5a4a', boss: '#ff9a3c', chest: '#ffd35a', fountain: '#5ac8ff', stairs: '#ffffff', exit: '#7dff9a',
  shrine: '#c08aff', merchant: '#5affd0', trap: '#ff3ad0', lever: '#ffb44a', leverPulled: '#7dff9a', party: COLOR.gold,
};

/**
 * Draw the explored part of the floor at `s` pixels per cell, with the map's (0,0) at (ox, oy).
 * Only cells from (x0,y0) to (x1,y1) are drawn. Unexplored cells stay dark.
 */
function drawPartyMap(ox, oy, s, x0, y0, x1, y1, now) {
  const n = DUNGEON.size;
  for (let y = Math.max(0, y0); y <= Math.min(n - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(n - 1, x1); x++) {
    if (!dungeon.explored[cellKey({ x, y })]) continue;
    const tile = dungeon.grid[y][x], door = dungeon.doors.get(cellKey({ x, y }));
    const open = tile === MAP.FLOOR || tile === MAP.PILLAR;
    ctx.fillStyle = open ? (roomAt(dungeon, x, y) ? MAP_COLORS.room : MAP_COLORS.floor)
      : tile === MAP.LOCKED ? KEY_COLORS[door ? door.color : 'gold'].color
      : tile === MAP.DOOR ? MAP_COLORS.door : tile === MAP.GATE ? MAP_COLORS.gate
      : tile === MAP.SECRET && dungeon.spotted.has(cellKey({ x, y })) ? MAP_COLORS.secret : MAP_COLORS.wall;
    ctx.fillRect(ox + x * s, oy + y * s, s, s);
    if (open && door && s >= 8) {                                        // an opened door leaves its frame
      ctx.fillStyle = 'rgba(154,106,58,.55)'; ctx.fillRect(ox + x * s, oy + y * s, s, 2); ctx.fillRect(ox + x * s, oy + y * s + s - 2, s, 2);
    }
    if (tile === MAP.PILLAR) { ctx.fillStyle = MAP_COLORS.pillar; ctx.beginPath(); ctx.arc(ox + x * s + s / 2, oy + y * s + s / 2, s * 0.32, 0, TAU); ctx.fill(); }
    if (tile === MAP.GATE && s >= 8) { ctx.fillStyle = '#2a2434'; for (let i = 1; i < 4; i++) ctx.fillRect(ox + x * s + i * s / 4 - 0.5, oy + y * s, 1, s); }
    if (tile === MAP.LOCKED && s >= 8) { ctx.fillStyle = '#1a120a'; ctx.fillRect(ox + x * s + s / 2 - 1, oy + y * s + s * 0.3, 2, s * 0.4); }
  }
  for (const e of dungeon.entities) {
    if (e.x < x0 || e.x > x1 || e.y < y0 || e.y > y1 || !dungeon.explored[cellKey(e)] || e.hidden) continue;
    const cx = ox + e.x * s + s / 2, cy = oy + e.y * s + s / 2;
    if (e.kind === 'key') {
      ctx.fillStyle = KEY_COLORS[e.color].color;
      ctx.beginPath(); ctx.moveTo(cx, cy - s * 0.42); ctx.lineTo(cx + s * 0.42, cy); ctx.lineTo(cx, cy + s * 0.42); ctx.lineTo(cx - s * 0.42, cy); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.stroke();
    } else if (e.kind === 'lever') {
      ctx.fillStyle = e.pulled ? MAP_COLORS.leverPulled : MAP_COLORS.lever;
      ctx.fillRect(cx - 1.5, cy - s * 0.38, 3, s * 0.76); ctx.beginPath(); ctx.arc(cx, cy - s * 0.38, s * 0.2, 0, TAU); ctx.fill();
    } else if (e.kind === 'stairs') {
      ctx.fillStyle = MAP_COLORS.stairs;
      for (let i = 0; i < 3; i++) ctx.fillRect(ox + e.x * s + s * 0.15 + i * s * 0.25, oy + e.y * s + s * 0.2 + i * s * 0.2, s * 0.6 - i * s * 0.25 + 1, s * 0.2);
    } else {
      ctx.fillStyle = e.boss ? MAP_COLORS.boss : MAP_COLORS[e.kind] || '#fff';
      const r = e.boss ? s * 0.48 : e.kind === 'trap' ? s * 0.2 : s * 0.32;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
    }
  }
  const pose = viewPose(now), k = s / 5;                                         // party arrow
  ctx.save(); ctx.translate(ox + pose.x * s, oy + pose.y * s); ctx.rotate(pose.a); ctx.scale(k, k);
  ctx.fillStyle = MAP_COLORS.party; ctx.strokeStyle = '#000'; ctx.lineWidth = 1 / k;
  ctx.beginPath(); ctx.moveTo(5, 0); ctx.lineTo(-3.5, -3.5); ctx.lineTo(-3.5, 3.5); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}

const MINIMAP_RADIUS = 5;                    // cells shown on each side of the party
const minimapRect = () => { const size = DUNGEON.size * MINIMAP.cell; return { x: PANEL.x + (PANEL.w - size) / 2, y: MINIMAP.y, w: size, h: size }; };

/** The close-up: the party in the middle, five squares each way, following as you walk. Click to open the full map. */
function drawMinimap(mx, my, now) {
  const r = { x: mx, y: my, w: DUNGEON.size * MINIMAP.cell, h: DUNGEON.size * MINIMAP.cell };
  const s = r.w / (MINIMAP_RADIUS * 2 + 1), pose = viewPose(now);
  ctx.fillStyle = '#0b0910'; ctx.fillRect(r.x - 3, r.y - 3, r.w + 6, r.h + 6);
  ctx.save();
  ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
  const ox = r.x + r.w / 2 - pose.x * s, oy = r.y + r.h / 2 - pose.y * s;
  const cx = Math.floor(pose.x), cy = Math.floor(pose.y), R = MINIMAP_RADIUS + 1;
  drawPartyMap(ox, oy, s, cx - R, cy - R, cx + R, cy + R, now);
  ctx.restore();
  const hover = pointInRect(pointer, r);
  ctx.strokeStyle = hover ? COLOR.gold : '#3a3150'; ctx.lineWidth = hover ? 2 : 1; ctx.strokeRect(r.x - 1.5, r.y - 1.5, r.w + 3, r.h + 3);
  ctx.fillStyle = 'rgba(11,9,16,.8)'; ctx.fillRect(r.x, r.y + r.h - 16, r.w, 16);
  drawText('Click or press M for the full map', r.x + r.w / 2, r.y + r.h - 4, { size: 10, color: hover ? COLOR.gold : COLOR.faint, align: 'center', weight: 600 });
}

const openMap = () => { if (dungeon && !dungeon.overlay && !explorer.transition) { dungeon.overlay = { kind: 'map' }; Sound.play('click'); } };

/** The full-screen map of everything explored on this floor, with a legend. */
function drawFullMap(now) {
  const box = { x: 20, y: 14, w: 960, h: 612 };
  ctx.fillStyle = 'rgba(5,3,10,.8)'; ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);
  UI.area({ x: 0, y: 0, w: CONFIG.width, h: CONFIG.height }, { onClick: () => {}, sound: false });
  roundRectPath(ctx, box.x, box.y, box.w, box.h, 14);
  ctx.fillStyle = 'rgba(20,16,32,.98)'; ctx.fill(); ctx.strokeStyle = '#6a5a8c'; ctx.lineWidth = 2; ctx.stroke();
  UI.area(box, { onClick: () => {}, sound: false });
  const theme = themeById(dungeon.theme);
  drawText(`Map · Depth ${dungeon.depth} · ${theme.name}`, box.x + 20, box.y + 34, { size: 22, color: COLOR.title, weight: 800 });
  UI.button({ x: box.x + box.w - 150, y: box.y + 12, w: 80, h: 30 }, 'Close', { size: 13, onClick: closeOverlay });

  // the map is sized to fit inside the window with a margin all round
  const my = box.y + 52, s = Math.floor((box.y + box.h - 18 - my) / DUNGEON.size), mx = box.x + 20, size = DUNGEON.size * s;
  ctx.fillStyle = '#0b0910'; ctx.fillRect(mx - 3, my - 3, size + 6, size + 6);
  drawPartyMap(mx, my, s, 0, 0, DUNGEON.size - 1, DUNGEON.size - 1, now);

  const px = mx + size + 24, pw = box.x + box.w - px - 20;
  let y = box.y + 70;
  let explored = 0, open = 0;
  for (let i = 0; i < dungeon.grid.length * DUNGEON.size; i++) {
    const t = dungeon.grid[Math.floor(i / DUNGEON.size)][i % DUNGEON.size];
    if (structural(t) || t === MAP.PILLAR) { open++; if (dungeon.explored[i]) explored++; }
  }
  drawText(`Explored ${Math.round(100 * explored / Math.max(1, open))}% of this floor`, px, y, { size: 14, color: '#fff', weight: 700 });
  y += 24;
  drawText('Keys in hand:', px, y, { size: 12, color: COLOR.muted, weight: 700 });
  let kx = px + 90;
  if (!dungeon.keys.size) drawText('none', kx, y, { size: 12, color: COLOR.faint });
  for (const color of dungeon.keys) {
    drawText(KEY_COLORS[color].name, kx, y, { size: 12, color: KEY_COLORS[color].color, weight: 700 });
    ctx.font = font(12, 700); kx += ctx.measureText(KEY_COLORS[color].name).width + 12;
  }
  y += 30;

  // legend
  drawText('LEGEND', px, y, { size: 11, color: COLOR.faint, weight: 800 }); y += 14;
  const swatch = (kind, x, yy) => {
    const cx = x + 7, cy = yy - 4;
    if (kind === 'party') { ctx.fillStyle = MAP_COLORS.party; ctx.beginPath(); ctx.moveTo(cx + 6, cy); ctx.lineTo(cx - 5, cy - 5); ctx.lineTo(cx - 5, cy + 5); ctx.closePath(); ctx.fill(); return; }
    if (kind === 'key') { ctx.fillStyle = KEY_COLORS.bronze.color; ctx.beginPath(); ctx.moveTo(cx, cy - 6); ctx.lineTo(cx + 6, cy); ctx.lineTo(cx, cy + 6); ctx.lineTo(cx - 6, cy); ctx.closePath(); ctx.fill(); return; }
    if (kind === 'locked') { ctx.fillStyle = KEY_COLORS.bronze.color; ctx.fillRect(x, yy - 11, 14, 14); ctx.fillStyle = '#1a120a'; ctx.fillRect(x + 6, yy - 8, 2, 7); return; }
    if (kind === 'gate') { ctx.fillStyle = MAP_COLORS.gate; ctx.fillRect(x, yy - 11, 14, 14); ctx.fillStyle = '#2a2434'; for (let i = 1; i < 4; i++) ctx.fillRect(x + i * 3.5, yy - 11, 1, 14); return; }
    if (kind === 'lever') { ctx.fillStyle = MAP_COLORS.lever; ctx.fillRect(cx - 1.5, cy - 6, 3, 12); ctx.beginPath(); ctx.arc(cx, cy - 6, 3, 0, TAU); ctx.fill(); return; }
    if (kind === 'pillar') { ctx.fillStyle = MAP_COLORS.floor; ctx.fillRect(x, yy - 11, 14, 14); ctx.fillStyle = MAP_COLORS.pillar; ctx.beginPath(); ctx.arc(cx, cy, 4.5, 0, TAU); ctx.fill(); return; }
    if (['floor', 'room', 'door', 'secret', 'wall'].includes(kind)) { ctx.fillStyle = MAP_COLORS[kind]; ctx.fillRect(x, yy - 11, 14, 14); if (kind === 'wall') { ctx.strokeStyle = '#3a3150'; ctx.strokeRect(x + 0.5, yy - 10.5, 13, 13); } return; }
    ctx.fillStyle = MAP_COLORS[kind]; ctx.beginPath(); ctx.arc(cx, cy, kind === 'trap' ? 3 : kind === 'boss' ? 7 : 5, 0, TAU); ctx.fill();
  };
  const legend = [
    ['party', 'Your party'], ['floor', 'Corridor'], ['room', 'Room'], ['wall', 'Wall / unexplored'],
    ['door', 'Wooden door'], ['locked', 'Locked door (key colour)'], ['key', 'Key (opens its colour)'], ['gate', 'Iron gate'],
    ['lever', 'Lever (raises a gate)'], ['pillar', 'Pillar'], ['secret', 'Cracked wall (push it)'], ['stairs', 'Stairs down'],
    ['boss', 'Floor boss'], ['enemies', 'Monsters'], ['chest', 'Treasure chest'], ['fountain', 'Healing fountain'],
    ['shrine', 'Shrine'], ['merchant', 'Merchant'], ['trap', 'Spotted trap'], ['exit', 'Ladder home'],
  ];
  legend.forEach(([kind, name], i) => {
    const lx = px + (i % 2) * (pw / 2), ly = y + Math.floor(i / 2) * 24 + 8;
    swatch(kind, lx, ly);
    drawText(name, lx + 22, ly, { size: 12, color: COLOR.text, weight: 500 });
  });
  y += Math.ceil(legend.length / 2) * 24 + 22;
  drawText('Only places you have seen are shown. Press M or Esc to close.', px, y, { size: 11, color: COLOR.faint, weight: 500 });
}
