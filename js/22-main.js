'use strict';
/* =========================================================================
   22. MAIN LOOP
   ========================================================================= */

let lastFrame = 0;

/* ---- safety net: one bad frame or a failed turn must never freeze the game ---- */

const Guard = { notice: null, recoveries: 0 };

function reportProblem(error, where) {
  console.error(`Emberfall recovered from a problem in ${where}:`, error);
  // Show each distinct problem once per session, so a repeating one can't flood the screen.
  const key = `${where}:${String(error && error.message || error)}`;
  Guard.shown = Guard.shown || new Set();
  if (Guard.shown.has(key)) return;
  Guard.shown.add(key);
  Guard.notice = { text: `Recovered from a hiccup (${where}). If you see this often, please tell me: ${String(error && error.message || error).slice(0, 80)}`, until: performance.now() + 7000 };
}

/** Get a stuck battle moving again: finish whatever turn was in progress and go on to the next unit. */
function rescueBattle(reason) {
  if (!battle || battle.outcome || Guard.recoveries > 6) return;
  Guard.recoveries++;
  reportProblem(reason, 'battle turn');
  Fx.tweens.forEach(t => t.resolve()); Fx.tweens.length = 0;
  Fx.effects.forEach(e => e.resolve()); Fx.effects.length = 0;
  for (const u of battle.units) { u.walking = false; u.swing = 0; u.offsetX = u.offsetY = 0; u.hop = 0; if (!u.dead) placeUnit(u, u); }
  battle.busy = false;
  battle.busySince = null;
  if (checkOutcome()) return;
  if (battle.active && battle.active.team === 'hero' && !battle.active.dead) { battle.command = defaultCommand(); refreshHighlights(); return; }
  advanceTurn().catch(e => reportProblem(e, 'battle turn'));
}

// Errors from outside the game's own code (the page host, browser extensions, resize notices, a slow
// network save) are only logged. The game's own problems are caught where they happen: in the drawing
// loop, in animations, and by the battle watchdog below.
window.addEventListener('error', event => console.warn('Page error (ignored by the game):', event.message));
window.addEventListener('unhandledrejection', event => console.warn('Unhandled promise (ignored by the game):', event.reason));

/** Watchdogs: a battle busy far longer than any animation, or a dungeon transition that never finished. */
function watchdogs(now) {
  if (screen === 'battle' && battle && !battle.outcome) {
    if (battle.busy) {
      battle.busySince = battle.busySince || now;
      if (now - battle.busySince > 9000 * Settings.timeScale() + 3000) rescueBattle(new Error('a turn took too long'));
    } else battle.busySince = null;
  }
  if (screen === 'explore' && explorer) {
    if (explorer.transition && now - explorer.transition.start > 4000) {
      reportProblem(new Error('the battle did not start'), 'dungeon');
      const t = explorer.transition; explorer.transition = null;
      try { explorer.transition = t; launchEncounter(); } catch (e) { explorer.transition = null; reportProblem(e, 'starting a battle'); }
    }
    if (explorer.anim && now > explorer.anim.start + explorer.anim.ms + 3000) { explorer.anim = null; explorer.queued = null; }
  }
}

function drawGuardNotice(now) {
  const n = Guard.notice;
  if (!n || now > n.until) return;
  ctx.font = font(12, 600);
  const w = Math.min(960, ctx.measureText(n.text).width + 28);
  roundRectPath(ctx, (CONFIG.width - w) / 2, CONFIG.height - 46, w, 30, 8);
  ctx.fillStyle = 'rgba(60,20,20,.92)'; ctx.fill(); ctx.strokeStyle = '#c06060'; ctx.lineWidth = 1.5; ctx.stroke();
  drawText(n.text, CONFIG.width / 2, CONFIG.height - 26, { size: 12, color: '#fff', align: 'center' });
}

function frame(now) {
  requestAnimationFrame(frame);          // ask for the next frame first, so an error below can never stop the loop
  try { drawFrame(now); } catch (error) {
    reportProblem(error, screen);
    try { ctx.setTransform(CONFIG.pixelRatio, 0, 0, CONFIG.pixelRatio, 0, 0); drawGuardNotice(performance.now()); } catch (e) { /* nothing more to do */ }
  }
}

function drawFrame(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000 || 0.016);
  lastFrame = now;
  watchdogs(performance.now());

  Fx.update(performance.now(), dt);
  if (battle) for (const unit of battle.units) unit.flash = Math.max(0, unit.flash - dt * 4);

  ctx.setTransform(CONFIG.pixelRatio, 0, 0, CONFIG.pixelRatio, 0, 0);
  if (screen === 'menu') drawMenu(now);
  else if (screen === 'explore') { updateExplorer(performance.now(), dt); drawExplore(performance.now()); }
  else if (screen === 'town') { updateTown(dt); drawTown(performance.now()); }
  else if (screen === 'create') drawCreate(performance.now());
  else drawBattle(now);

  updateAudio();
  drawGear();
  Tutorial.draw();
  if (settingsOpen) { UI.begin(); drawSettings(); UI.drawTip(); }
  if (Mixer.open) { UI.begin(); drawMixer(); UI.drawTip(); }
  if (DungeonLab.open) { UI.begin(); drawDungeonLab(); UI.drawTip(); }
  drawGuardNotice(performance.now());
}

/* ---- start the music as early as the browser allows ----
   Browsers block sound until the player interacts with the page, except where the site
   is trusted (an installed app on desktop Chrome/Edge, or autoplay allowed in site
   settings). So try straight away, and otherwise start on the first tap, click or key
   press anywhere on the page, not only on the canvas. */
function startAudioEarly() {
  Sound.unlock();
  const retry = () => {
    Sound.unlock();
    if (Sound.ctx && Sound.ctx.state === 'running') {
      for (const type of AUDIO_UNLOCK_EVENTS) window.removeEventListener(type, retry, true);
    }
  };
  for (const type of AUDIO_UNLOCK_EVENTS) window.addEventListener(type, retry, true);
  // Coming back to the app (switching tabs or apps) can also be allowed to resume audio.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) Sound.unlock(); });
}
const AUDIO_UNLOCK_EVENTS = ['pointerdown', 'mousedown', 'touchstart', 'touchend', 'keydown', 'click'];

Settings.load();
if (!CONFIG.headless) { Save.init(); startAudioEarly(); requestAnimationFrame(frame); }
