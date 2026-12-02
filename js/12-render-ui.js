'use strict';
/* =========================================================================
   12. RENDERING: UI
   ========================================================================= */

function drawText(text, x, y, { size = 13, color = '#ddd', align = 'left', weight = 600 } = {}) {
  ctx.font = font(size, weight);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x, y);
}

function wrapLines(text, maxWidth, size = 12) {
  ctx.font = font(size, 500);
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    const attempt = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(attempt).width > maxWidth) { lines.push(line); line = word; }
    else line = attempt;
  }
  if (line) lines.push(line);
  return lines;
}

function drawWrapped(text, x, y, maxWidth, { size = 12, lineHeight = 15, color = COLOR.muted } = {}) {
  for (const line of wrapLines(text, maxWidth, size)) {
    drawText(line, x, y, { size, color, weight: 500 });
    y += lineHeight;
  }
  return y;
}

function drawBackground() {
  const grad = ctx.createLinearGradient(0, 0, 0, CONFIG.height);
  grad.addColorStop(0, '#14111c'); grad.addColorStop(1, '#0a0910');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);
}

/** Turn-order miniatures: how much to zoom out (and nudge sideways) creatures wider than they are tall. */
const PORTRAIT_FIT = {
  spider: { zoom: 0.62, dx: 2 }, spiderQueen: { zoom: 0.55, dx: 2 }, rat: { zoom: 0.62, dx: 3 }, bat: { zoom: 0.7, dy: 6 },
  golem: { zoom: 0.72 }, bloat: { zoom: 0.8 }, lurker: { zoom: 0.85 }, ghost: { zoom: 0.9 },
};

function drawPortrait(unit, x, y, radius, { dim = false, active = false } = {}) {
  ctx.save();
  ctx.globalAlpha = dim ? 0.4 : 1;
  // A medallion: the unit's colour behind a miniature of the unit itself, framed by its side's ring.
  ctx.beginPath(); ctx.arc(x, y, radius, 0, TAU);
  const bg = ctx.createRadialGradient(x, y - radius * 0.3, 1, x, y, radius);
  const n = parseInt(unit.def.color.slice(1), 16), lum = 0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255);
  const lift = lum < 100 ? 1.9 : 1;                                   // dark creatures (bats) need a lighter backdrop to show
  bg.addColorStop(0, shadeHex(unit.def.color, 0.75 * lift)); bg.addColorStop(1, shadeHex(unit.def.color, 0.3 * lift));
  ctx.fillStyle = bg; ctx.fill();
  const look = LOOKS[unit.type];
  if (look) {
    ctx.save();
    ctx.clip();
    // Fit the figure's height to the medallion, cropping a little off the feet so the face reads well.
    const fit = PORTRAIT_FIT[unit.type] || {}, zoom = fit.zoom || 1, facing = unit.facing || 1;
    const height = Math.max(24, -(look.top || -50));
    const scale = (radius * 2.15) / height * zoom;
    const top = zoom < 1 ? -radius * 0.55 : -radius * 0.92;          // zoomed-out creatures sit in the middle
    ctx.translate(x - (fit.dx || 0) * scale * facing, y + top + height * scale + (fit.dy || 0) * scale);
    ctx.scale(scale * facing, scale);
    try { drawFigure(ctx, look, idlePose(performance.now(), unit.id || 0)); } catch (e) { /* a missing figure must not break the header */ }
    ctx.restore();
  } else {
    drawText(unit.name[0], x, y + 5, { size: 15, color: '#fff', align: 'center', weight: 800 });
  }
  ctx.beginPath(); ctx.arc(x, y, radius, 0, TAU);
  ctx.lineWidth = active ? 4 : 2.5;
  ctx.strokeStyle = active ? COLOR.gold : unit.team === 'hero' ? '#cfe3ff' : '#ff7a7a';
  ctx.stroke();
  ctx.restore();
}

function drawButton(button, { hovered = false, sublabel = '', hotkey = '' } = {}) {
  const { x, y, w, h, label, enabled = true, active = false } = button;
  roundRectPath(ctx, x, y, w, h, hotkey ? 8 : 10);
  ctx.fillStyle = active ? '#41355f' : hovered ? (hotkey ? '#2e2742' : '#3a2f52') : (hotkey ? '#1f1a2e' : '#251f35');
  ctx.fill();
  ctx.strokeStyle = active || (hovered && !hotkey) ? COLOR.gold : enabled ? '#5b4f7c' : '#2b2538';
  ctx.lineWidth = 2; ctx.stroke();

  ctx.globalAlpha = enabled ? 1 : 0.4;
  if (hotkey) {                                                       // command button: left-aligned with key cap
    drawText(label, x + 14, y + h / 2 - 2, { size: 15, color: '#fff', weight: 700 });
    if (sublabel) drawText(sublabel, x + 14, y + h / 2 + 14, { size: 11, color: '#a89fc0', weight: 500 });
    roundRectPath(ctx, x + w - 30, y + h / 2 - 11, 20, 22, 4); ctx.fillStyle = '#120f1c'; ctx.fill();
    drawText(hotkey, x + w - 20, y + h / 2 + 5, { size: 12, color: COLOR.gold, align: 'center', weight: 700 });
  } else if (sublabel) {                                              // menu button: centred, two lines
    drawText(label, x + w / 2, y + 27, { size: 20, color: '#fff', align: 'center', weight: 700 });
    drawText(sublabel, x + w / 2, y + 47, { size: 12, color: '#a89fc0', align: 'center', weight: 500 });
  } else {
    drawText(label, x + w / 2, y + h / 2 + 6, { size: 18, color: '#fff', align: 'center', weight: 700 });
  }
  ctx.globalAlpha = 1;
}

const CONTROLS_HINT = 'Click highlighted hexes · M move · A attack · S skill · T talent · U ultimate · I potion · E end turn · Esc cancel';

/** The running version, and a newer one if the server has it (the player chose Later). */
function versionText() {
  const newer = Updater.latest && compareVersions(Updater.latest, APP_VERSION) > 0;
  return `Version ${APP_VERSION}${newer ? ` · ${Updater.latest} available` : ''}`;
}

function drawMenu(now) {
  drawBackground();
  drawText('EMBERFALL', CONFIG.width / 2, 130, { size: 54, color: COLOR.title, align: 'center', weight: 800 });
  drawText('Raycaster dungeon · isometric hex tactics · prototype', CONFIG.width / 2, 166, { size: 16, color: COLOR.muted, align: 'center', weight: 500 });

  CLASS_ORDER.forEach((type, i) => {
    const x = CONFIG.width / 2 + (i - (CLASS_ORDER.length - 1) / 2) * 84, y = 222;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.beginPath(); ctx.ellipse(x, y + 32, 16, 5, 0, 0, TAU); ctx.fill();
    ctx.translate(x, y + 32); ctx.scale(1.3, 1.3);
    drawFigure(ctx, LOOKS[type], { walk: 0, breathe: Math.sin(now / 400 + i) * 0.8, swing: 0, t: now / 1000, seed: i });
    ctx.restore();
    drawText(UNIT_TYPES[type].name, x, y + 52, { size: 11, color: '#cfc8de', align: 'center' });
  });

  for (const button of menuButtons()) {
    drawButton(button, { hovered: button.enabled && pointInRect(pointer, button), sublabel: button.subtitle });
  }
  drawText(SAVE_STATUS_TEXT[Save.status] || '', CONFIG.width / 2, 612, { size: 12, color: COLOR.faint, align: 'center', weight: 500 });
  drawText(versionText(), CONFIG.width - 14, CONFIG.height - 12, { size: 12, color: Updater.latest ? COLOR.gold : COLOR.faint, align: 'right', weight: 600 });
  if (Sound.ctx && Sound.ctx.state !== 'running') {
    // The browser is holding the music back until the player interacts with the page.
    const pulse = 0.55 + 0.45 * Math.sin(now / 450);
    drawText('♪ Tap, click or press any key to start the music', CONFIG.width / 2, 590,
      { size: 13, color: `rgba(243,226,179,${pulse.toFixed(2)})`, align: 'center', weight: 600 });
  }
}

function drawHeader() {
  drawText('EMBERFALL', 20, 30, { size: 18, color: COLOR.title, weight: 800 });
  drawText(`Round ${battle.round}`, 190, 30, { color: COLOR.muted });
  drawText(battle.encounter.label, 265, 30, { color: COLOR.muted });

  drawText('TURN ORDER', 20, 50, { size: 10, color: COLOR.faint, weight: 700 });
  let x = 42;
  battle.turnOrder.forEach((unit, i) => {
    if (unit.dead) return;
    drawPortrait(unit, x, 76, 17, { dim: i < battle.turnIndex, active: unit === battle.active });
    x += 46;
  });
}

function drawPanel() {
  const { x, y, w, h } = PANEL;
  roundRectPath(ctx, x, y, w, h, 12);
  ctx.fillStyle = COLOR.panel; ctx.fill();
  ctx.strokeStyle = COLOR.border; ctx.lineWidth = 2; ctx.stroke();

  const unit = battle.active;
  if (unit) {
    drawPortrait(unit, x + 34, y + 36, 20);
    drawText(unit.name, x + 64, y + 32, { size: 17, color: '#fff', weight: 700 });
    drawText(unit.team === 'hero' ? 'Your turn' : 'Enemy turn', x + 64, y + 50,
      { size: 12, color: unit.team === 'hero' ? COLOR.gold : '#ff8a7a' });

    ctx.fillStyle = '#000'; ctx.fillRect(x + 16, y + 66, w - 32, 10);
    ctx.fillStyle = COLOR.heroHp[0]; ctx.fillRect(x + 16, y + 66, (w - 32) * unit.hp / unit.maxHp, 10);
    drawText(`${unit.hp} / ${unit.maxHp} HP`, x + w - 16, y + 62, { size: 11, color: '#bbb', align: 'right' });

    const blurb = unit.team === 'hero' ? unit.def.blurb
      : unit.def.trait || 'Moves toward your party and attacks.';
    drawWrapped(blurb, x + 16, y + 98, w - 32);
  }

  for (const button of commandButtons()) {
    drawButton(button, {
      hovered: button.enabled && pointInRect(pointer, button),
      sublabel: button.sublabel,
      hotkey: button.hotkey,
    });
  }

  drawText('BATTLE LOG', x + 16, 490, { size: 10, color: COLOR.faint, weight: 700 });
  const recent = battle.log.slice(-7);
  recent.forEach((line, i) => {
    ctx.globalAlpha = 0.45 + 0.55 * (i + 1) / recent.length;
    const text = line.length > 38 ? line.slice(0, 37) + '…' : line;
    drawText(text, x + 16, 504 + i * 16, { size: 11.5, color: COLOR.text, weight: 500 });
  });
  ctx.globalAlpha = 1;
}

function tooltipContent() {
  const attackButton = commandButtons().find(b => b.id === 'attack' && pointInRect(pointer, b));
  const atk = battle.active && battle.active.stats.attack;
  if (attackButton && atk && atk.family) {
    const wa = WEAPON_ATTACKS[atk.family];
    return { title: `${atk.name}${atk.weaponName ? ' · ' + atk.weaponName : ''}`, body: `${wa.about} ${atk.damage} damage.${atk.familiar ? '' : ' Not this class\'s usual weapon: 1 less damage.'}` };
  }
  const abilityButton = commandButtons().find(b => ['skill', 'talent', 'ultimate'].includes(b.id) && pointInRect(pointer, b));
  if (abilityButton && battle.active && battle.active.team === 'hero') {
    const ability = abilityFor(battle.active, abilityButton.id);
    if (abilityButton.id === 'ultimate') return { title: `${ability.name} · Ultimate`, body: `${ability.description} Once per battle.` };
    const recharge = abilityButton.id === 'skill' ? battle.active.stats.skillCooldown : ability.cooldown;
    return { title: ability.name, body: `${ability.description} Recharges in ${recharge} turns.` };
  }
  if (!battle.hover || battle.busy) return null;

  const unit = unitAt(battle.hover);
  if (unit) {
    const { def } = unit;
    const detail = unit.team === 'hero'
      ? `${SKILLS[def.skill].name} ${unit.cooldown > 0 ? `(ready in ${unit.cooldown})` : 'ready'}`
      : `${unit.stats.attack.name} ${unit.stats.attack.damage} dmg${unit.stats.attack.maxRange > 1 ? `, range ${unit.stats.attack.maxRange}` : ''}`;
    const effects = shownStatuses(unit).map(id => {
      const st = (unit.status && unit.status[id]) || { turns: 0, amount: 0 };
      return `${STATUS[id].name}${st.turns > 0 ? ` (${st.turns} turn${st.turns > 1 ? 's' : ''})` : ' (this turn)'}: ${STATUS[id].about(st)}`;
    });
    if (unit.poison) effects.unshift(`Poisoned (${unit.poison.turns}): takes ${unit.poison.damage} a turn.`);
    if (unit.rootedTurns > 0) effects.unshift("Rooted: can't move next turn.");
    return { title: `${unit.name}  ${unit.hp}/${unit.maxHp} HP`, body: `Move ${moveBudget(unit)} · Armor ${armorOf(unit)}. ${detail}.${effects.length ? ' ' + effects.join(' ') : ''}` };
  }
  const tile = tileAt(battle.hover);
  if (tile === TILE.PIT) return { title: 'Pit', body: 'Impassable. Knock enemies in with Shield Bash!' };
  if (tile === TILE.WATER) return { title: 'Shallow water', body: 'Wading in costs 2 movement.' };
  if (tile === TILE.LAVA) return { title: 'Lava', body: `Anyone standing here at the start of their turn takes ${RULES.burnDamage + 1} damage.` };
  if (tile === TILE.WALL) return { title: 'Wall', body: 'Blocks movement and line of sight.' };
  return null;
}

function drawTooltip() {
  const tip = tooltipContent();
  if (!tip) return;
  const lines = wrapLines(tip.body, 250);
  ctx.font = font(13, 700);
  const titleWidth = ctx.measureText(tip.title).width;
  ctx.font = font(12, 500);
  const width = Math.min(280, Math.max(titleWidth, ...lines.map(l => ctx.measureText(l).width)) + 20);
  const height = 30 + lines.length * 15;
  const x = Math.min(pointer.x + 16, CONFIG.width - width - 8);
  const y = Math.min(pointer.y + 16, CONFIG.height - height - 8);

  roundRectPath(ctx, x, y, width, height, 8);
  ctx.fillStyle = 'rgba(12,10,20,.94)'; ctx.fill();
  ctx.strokeStyle = '#5b4f7c'; ctx.lineWidth = 1.5; ctx.stroke();
  drawText(tip.title, x + 10, y + 18, { color: '#fff', weight: 700 });
  lines.forEach((line, i) => drawText(line, x + 10, y + 36 + i * 15, { size: 12, color: '#b6aecb', weight: 500 }));
}

function drawResult() {
  ctx.fillStyle = 'rgba(5,3,10,.72)'; ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);
  const won = battle.outcome === 'win';
  drawText(won ? 'VICTORY' : 'DEFEAT', CONFIG.width / 2, 270, { size: 64, color: won ? COLOR.gold : '#ff6a5a', align: 'center', weight: 800 });
  const heroCount = battle.units.filter(u => u.team === 'hero').length;
  let summary = won
    ? `The party prevailed in ${battle.round} rounds. ${livingUnits('hero').length}/${heroCount} heroes standing.`
    : 'Your party has fallen.';
  if (battle.context === 'dungeon') {
    summary = won ? `${summary} +${battleRewards().gold} gold, +${battleRewards().xp} XP.` : 'Rescuers will carry the party back to Emberfall, but half your gold will be lost.';
  }
  drawText(summary, CONFIG.width / 2, 312, { size: 16, color: COLOR.text, align: 'center', weight: 500 });
  for (const button of resultButtons()) drawButton(button, { hovered: pointInRect(pointer, button) });
}

function drawBattle(now) {
  drawBackground();
  drawHeader();
  drawBoard(now);
  drawText(CONTROLS_HINT, 20, 626, { size: 12, color: COLOR.faint, weight: 500 });
  drawPanel();
  drawTooltip();
  if (battle.outcome && performance.now() >= battle.outcomeShownAt) drawResult();
}
