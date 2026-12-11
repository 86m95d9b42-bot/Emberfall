'use strict';
/* =========================================================================
   20. INPUT
   ========================================================================= */

let screen = 'menu';
const pointer = { x: 0, y: 0 };

const pointInRect = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

function menuButtons() {
  const saved = party || Save.data;
  const entries = [];
  if (saved) {
    const lineup = (Array.isArray(saved.active) ? saved.active.map(id => saved.heroes[id]) : Object.values(saved.heroes)).filter(Boolean);
    const climb = saved.ascension ? `Ascension ${saved.ascension} · ` : saved.victories ? 'Victorious · ' : '';
    const at = party ? (dungeon && explorer ? { place: 'dungeon', depth: dungeon.depth } : null) : saved.location;
    const where = at && at.place === 'dungeon' ? `In the dungeon, depth ${at.depth} · ` : '';
    entries.push(['continue', { label: 'Continue', subtitle: `${where}${climb}${saved.gold} gold · deepest depth ${saved.deepest || '—'} · ${lineup.map(h => `${h.name} Lv ${h.level}`).join(', ')}` }]);
  } else if (!Save.loaded) {
    entries.push(['continue', { label: 'Continue', subtitle: 'Looking for your saved game…', enabled: false }]);
  }
  const confirming = performance.now() < town.menuConfirm;
  entries.push(['new', confirming
    ? { label: 'Click again to start over', subtitle: 'This replaces your saved progress' }
    : { label: 'New Game', subtitle: 'Choose four heroes from eleven classes' }]);
  entries.push(['watch', { label: 'Watch the Computer Play', subtitle: 'A random party plays the whole game by itself. Your save is safe.' }]);
  entries.push(['mixer', { label: 'Test: Music Mixer', subtitle: 'Change each instrument and volume in the music' }]);
  entries.push(['lab', { label: 'Test: Dungeon Generator', subtitle: 'See whole maps and check every lock can be opened' }]);
  return entries.map(([id, info], i) => ({ id, enabled: true, ...info, x: 300, y: 288 + i * 54, w: 400, h: 48 }));
}

function resultButtons() {
  if (battle.context === 'dungeon' && battle.outcome === 'win') {
    return [{ id: 'continue', label: 'Continue', x: 415, y: 352, w: 170, h: 48 }];
  }
  return [
    battle.context === 'dungeon'
      ? { id: 'rescue', label: 'Return to town', x: 415, y: 352, w: 170, h: 48 }
      : { id: 'rematch', label: 'Rematch', x: 310, y: 352, w: 170, h: 48 },
    ...(battle.context === 'dungeon' ? [] : [{ id: 'menu', label: 'Menu', x: 520, y: 352, w: 170, h: 48 }]),
  ];
}

function commandButtons() {
  const unit = battle && battle.active;
  const control = heroInControl();
  const attack = unit && unit.stats.attack;
  const skill = unit && unit.def.skill && SKILLS[unit.def.skill];
  const potions = battle ? potionCount() : 0;
  const rangeText = attack && (attack.minRange === attack.maxRange ? attack.minRange : `${attack.minRange}–${attack.maxRange}`);

  const buttons = [
    {
      id: 'move', label: 'Move', hotkey: 'M',
      sublabel: battle && battle.hasMoved ? 'Used' : control ? (battle.movesLeft < moveBudget(unit) ? `${battle.movesLeft} of ${unit.stats.move} hexes left` : `${unit.stats.move} hexes`) : '',
      enabled: control && !battle.hasMoved,
    },
    {
      id: 'attack', label: attack ? attack.name : 'Attack', hotkey: 'A',
      sublabel: attack ? `${attack.weaponName ? attack.weaponName.slice(0, 18) + ' · ' : ''}${attack.damage} dmg · range ${rangeText}` : '',
      enabled: control && !battle.hasActed,
    },
    {
      id: 'skill', label: skill ? skill.name : 'Skill', hotkey: 'S',
      sublabel: !skill ? '' : unit.cooldown > 0 ? `Ready in ${unit.cooldown} turn${unit.cooldown > 1 ? 's' : ''}` : 'Ready',
      enabled: control && !battle.hasActed && !!skill && unit.cooldown === 0,
    },
    ...(unit && unit.stats.talent ? [{
      id: 'talent', label: TALENTS[unit.stats.talent].name, hotkey: 'T',
      sublabel: unit.talentCooldown > 0 ? `Ready in ${unit.talentCooldown} turn${unit.talentCooldown > 1 ? 's' : ''}` : 'Ready',
      enabled: control && !battle.hasActed && unit.talentCooldown === 0,
    }] : []),
    ...(unit && unit.stats.ultimate ? [{
      id: 'ultimate', label: ULTIMATES[unit.stats.ultimate].name, hotkey: 'U',
      sublabel: unit.ultimateUsed ? 'Used this battle' : 'Ultimate · once per battle',
      enabled: control && (!battle.hasActed || !!ULTIMATES[unit.stats.ultimate].free) && !unit.ultimateUsed,
    }] : []),
    {
      id: 'item', label: 'Potion', hotkey: 'I',
      sublabel: battle && battle.context === 'dungeon' ? `${potions} left` : 'Dungeon only',
      enabled: control && !battle.hasActed && potions > 0,
    },
    { id: 'end', label: 'End Turn', hotkey: 'E', sublabel: '', enabled: control },
  ];
  return buttons.map((b, i) => ({
    ...b, active: !!battle && battle.command === b.id,
    x: PANEL.x + 12, y: 222 + i * (buttons.length > 6 ? 38 : buttons.length > 5 ? 44 : 50), w: PANEL.w - 24, h: buttons.length > 6 ? 35 : buttons.length > 5 ? 40 : 44,
  }));
}

/** Unit sprites stick up above their hex, so check them first, front to back. */
function cellAtPoint(px, py) {
  if (!battle) return null;
  const units = livingUnits().filter(u => u.alpha > 0.5).sort((a, b) => b.y - a.y);
  for (const unit of units) {
    const foot = footOf(unit), size = figureSize(unit);
    if (Math.abs(px - foot.x) < 12 * size && py < foot.y + 3 && py > foot.y - 46 * size) return { c: unit.c, r: unit.r };
  }
  let best = null, bestY = -Infinity;
  for (const cell of Hex.all) {
    const { x, y } = Hex.center(cell);
    if (Hex.contains(px, py, x, y) && y > bestY) { best = cell; bestY = y; }
  }
  return best;
}

function startBattle(encounter) {
  if (typeof encounter === 'string') { const base = ENCOUNTERS[encounter]; encounter = base.roll ? { ...base, ...base.roll() } : base; }
  Fx.reset();
  createBattle(encounter);
  screen = 'battle';
  startRound();
  logMessage('Battle begins!');
  return advanceTurn();
}

function handleClick(p) {
  Sound.unlock();
  if (Updater.open || settingsOpen || Mixer.open || DungeonLab.open) { UI.click(p); return; }
  if (gearVisible() && pointInRect(p, gearRect())) { settingsOpen = true; Sound.play('click'); return; }
  if (Auto.on) { Auto.click(p); return; }                  // the computer is playing: only its own buttons work
  if (Tutorial.click(p)) return;
  if (screen === 'menu') {
    const button = menuButtons().find(b => b.enabled && pointInRect(p, b));
    if (!button) return;
    if (button.id === 'continue') continueGame();
    else if (button.id === 'new') {
      if ((party || Save.data) && performance.now() >= town.menuConfirm) town.menuConfirm = performance.now() + 3000;
      else { town.menuConfirm = 0; startPartyCreation(); }
    } else if (button.id === 'watch') Auto.start();
    else if (button.id === 'mixer') Mixer.show('town');
    else if (button.id === 'lab') DungeonLab.show();
    return;
  }
  if (screen === 'town' || screen === 'create' || screen === 'victory' || (screen === 'explore' && (sheet.open || dungeon.overlay))) { UI.click(p); return; }
  if (screen === 'explore' && pointInRect(p, heroesButton())) { openSheet(); return; }
  if (screen === 'explore' && pointInRect(p, townButton())) { leaveDungeon(); return;
  }
  if (screen === 'explore' && pointInRect(p, minimapRect())) { openMap(); return; }
  if (screen === 'explore') {
    const pad = exploreButtons().find(b => pointInRect(p, b));
    if (pad) { exploreCommand(pad.id); return; }
    const v = BOARD.view;
    if (pointInRect(p, v)) {                       // click the view: sides turn, middle steps forward
      const third = (p.x - v.x) / v.w;
      exploreCommand(third < 1 / 3 ? 'left' : third > 2 / 3 ? 'right' : 'forward');
    }
    return;
  }
  if (battle.outcome) {
    if (performance.now() < battle.outcomeShownAt) return;
    const button = resultButtons().find(b => pointInRect(p, b));
    if (!button) return;
    try {
      if (button.id === 'menu') screen = 'menu';
      else if (button.id === 'continue') returnFromBattle();
      else if (button.id === 'rescue') rescueParty();
      else startBattle(battle.encounter);
    } catch (error) {
      // Whatever went wrong while tidying up, never leave the player stuck on the result screen.
      reportProblem(error, 'leaving the battle');
      if (button.id === 'continue' && dungeon && explorer) {
        if (battle.encounter.group) removeEntity(battle.encounter.group);
        explorer.transition = null; explorer.anim = null;
        screen = 'explore';
      } else if (party) goToTown('Back in Emberfall.');
      else screen = 'menu';
    }
    return;
  }
  const button = commandButtons().find(b => pointInRect(p, b));
  if (button) {
    if (!button.enabled) return;
    Sound.play('click');
    if (button.id === 'end') endHeroTurn();
    else setCommand(button.id);
    return;
  }
  const cell = cellAtPoint(p.x, p.y);
  if (cell) handleBoardClick(cell);
}

function toCanvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * CONFIG.width / rect.width,
    y: (event.clientY - rect.top) * CONFIG.height / rect.height,
  };
}

canvas.addEventListener('mousemove', event => {
  Object.assign(pointer, toCanvasPoint(event));
  let clickable = false;
  if (Updater.open) {
    clickable = UI.targets.some(t => t.enabled && t.rect.w < CONFIG.width && pointInRect(pointer, t.rect));   // its buttons, not the backdrop
  } else if (Auto.on) {
    clickable = Auto.buttons().some(b => pointInRect(pointer, b)) || (gearVisible() && pointInRect(pointer, gearRect()));
  } else if (screen === 'menu') {
    clickable = menuButtons().some(b => b.enabled && pointInRect(pointer, b));
  } else if (screen === 'town' || screen === 'create' || screen === 'victory' || (screen === 'explore' && (sheet.open || dungeon.overlay))) {
    clickable = UI.targets.some(t => t.enabled && pointInRect(pointer, t.rect));
  } else if (screen === 'explore') {
    clickable = exploreButtons().some(b => pointInRect(pointer, b)) || pointInRect(pointer, BOARD.view) || pointInRect(pointer, minimapRect());
  } else if (battle) {
    battle.hover = cellAtPoint(pointer.x, pointer.y);
    clickable = commandButtons().some(b => b.enabled && pointInRect(pointer, b))
      || (!!battle.hover && battle.highlights.targets.has(Hex.key(battle.hover)))
      || (!!battle.outcome && resultButtons().some(b => pointInRect(pointer, b)));
  }
  canvas.style.cursor = clickable ? 'pointer' : 'default';
});

canvas.addEventListener('mousedown', event => {
  event.preventDefault();
  if (event.button === 2) { if (screen === 'battle') cancelCommand(); return; }
  handleClick(toCanvasPoint(event));
});

canvas.addEventListener('contextmenu', event => event.preventDefault());

/* ---- touch: taps act like clicks; swipes steer in the maze; area skills need a second tap ---- */
let touchStart = null;
canvas.addEventListener('touchstart', event => {
  event.preventDefault();
  Sound.unlock();
  const p = toCanvasPoint(event.changedTouches[0]);
  Object.assign(pointer, p);
  touchStart = { ...p, time: performance.now() };
  if (screen === 'battle' && battle) battle.hover = cellAtPoint(p.x, p.y);
}, { passive: false });

canvas.addEventListener('touchmove', event => {
  event.preventDefault();
  Object.assign(pointer, toCanvasPoint(event.changedTouches[0]));
}, { passive: false });

canvas.addEventListener('touchend', event => {
  event.preventDefault();
  if (!touchStart) return;
  const p = toCanvasPoint(event.changedTouches[0]), dx = p.x - touchStart.x, dy = p.y - touchStart.y;
  const start = touchStart;
  touchStart = null;
  if (Auto.on) { handleClick(p); return; }
  // Swipe on the dungeon view: left/right turn, up/down step.
  if (screen === 'explore' && !Updater.open && !settingsOpen && !Mixer.open && !sheet.open && !dungeon.overlay && Math.hypot(dx, dy) > 36 && pointInRect(start, BOARD.view)) {
    exploreCommand(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'right' : 'left') : (dy < 0 ? 'forward' : 'back'));
    return;
  }
  // Skills, talents and potions: the first tap previews the target, the second confirms.
  if (screen === 'battle' && battle && !Updater.open && !settingsOpen && !Mixer.open && heroInControl() && ['skill', 'talent', 'ultimate', 'item'].includes(battle.command)) {
    const cell = cellAtPoint(p.x, p.y);
    if (cell && battle.highlights.targets.has(Hex.key(cell)) && battle.touchArmed !== Hex.key(cell)) {
      battle.touchArmed = Hex.key(cell);
      battle.hover = cell;
      const c = Hex.center(cell);
      Fx.floatText(clamp(c.x, 90, 610), Math.max(c.y - 40, 130), 'Tap again to confirm', '#ffe08a');
      return;
    }
  }
  if (battle) battle.touchArmed = null;
  handleClick(p);
}, { passive: false });

const EXPLORE_KEYS = {
  w: 'forward', arrowup: 'forward', s: 'back', arrowdown: 'back',
  a: 'left', arrowleft: 'left', d: 'right', arrowright: 'right',
  q: 'strafeLeft', e: 'strafeRight',
};

window.addEventListener('keydown', event => {
  Sound.unlock();
  const key = event.key.toLowerCase();
  if (Updater.open) {
    if (key === 'enter') { event.preventDefault(); Updater.apply(); }
    else if (key === 'escape') { event.preventDefault(); Updater.later(); }
    return;
  }
  if (DungeonLab.open) { if (key === 'escape') { event.preventDefault(); DungeonLab.close(); } return; }
  if (Mixer.open) { if (key === 'escape') { event.preventDefault(); Mixer.close(); } return; }
  if (settingsOpen) { if (key === 'escape') { event.preventDefault(); settingsOpen = false; } return; }
  if (Auto.on) { event.preventDefault(); Auto.key(key); return; }
  if (Tutorial.current && key === 'enter') { event.preventDefault(); Tutorial.dismiss(); return; }
  if (screen === 'create') { if (event.key === 'Escape') screen = 'menu'; return; }
  if (screen === 'victory') return;
  if ((screen === 'town' || screen === 'explore') && sheet.open) {
    if (key === 'escape' || key === 'c') { event.preventDefault(); closeSheet(); }
    return;
  }
  if ((screen === 'town' || screen === 'explore') && key === 'c' && !(explorer && explorer.transition && screen === 'explore')) {
    event.preventDefault(); openSheet(); return;
  }
  if (screen === 'town') {
    if (event.key === 'Escape' && town.open) { event.preventDefault(); town.open = null; }
    return;
  }
  if (screen === 'explore') {
    if (dungeon.overlay) { if (key === 'escape' || (key === 'm' && dungeon.overlay.kind === 'map')) { event.preventDefault(); closeOverlay(); } return; }
    if (key === 'm') { event.preventDefault(); openMap(); return; }
    if (event.key.toLowerCase() === 't') { event.preventDefault(); leaveDungeon(); return; }
    const command = EXPLORE_KEYS[event.key.toLowerCase()];
    if (command) { event.preventDefault(); exploreCommand(command); }
    return;
  }
  if (screen !== 'battle' || !battle) return;
  const shortcuts = { m: () => setCommand('move'), a: () => setCommand('attack'), s: () => setCommand('skill'), i: () => setCommand('item'), t: () => setCommand('talent'), u: () => setCommand('ultimate'),
    e: endHeroTurn, ' ': endHeroTurn, escape: cancelCommand };
  const action = shortcuts[event.key.toLowerCase()];
  if (action) { event.preventDefault(); action(); }
});
