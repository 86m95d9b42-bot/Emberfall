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
let lastWatch = 0;
function watchdogs(now) {
  // Time with no frames (a hidden tab, a sleeping laptop) is not the game being stuck: don't count it.
  const gap = lastWatch ? now - lastWatch : 0;
  lastWatch = now;
  if (gap > 1000) {
    if (battle && battle.busySince) battle.busySince += gap;
    if (explorer && explorer.transition) explorer.transition.start += gap;
    if (explorer && explorer.anim) explorer.anim.start += gap;
  }
  if (screen === 'battle' && battle && !battle.outcome) {
    if (battle.busy) {
      battle.busySince = battle.busySince || now;
      // Computer play's fast-forward must not shorten the allowance: some waits do not speed up with it.
      if (now - battle.busySince > 9000 * Settings.timeScale() * fastForward() + 3000) rescueBattle(new Error('a turn took too long'));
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
  if (battle) {
    const fade = dt / Math.max(0.02, Settings.timeScale());                  // a flinch keeps pace with the speed setting
    for (const unit of battle.units) { unit.flash = Math.max(0, unit.flash - dt * 4); unit.hurt = Math.max(0, (unit.hurt || 0) - fade * 2.6); }
  }

  ctx.setTransform(CONFIG.pixelRatio, 0, 0, CONFIG.pixelRatio, 0, 0);
  if (screen === 'menu') drawMenu(now);
  else if (screen === 'explore') { updateExplorer(performance.now(), dt); drawExplore(performance.now()); }
  else if (screen === 'town') { updateTown(dt); drawTown(performance.now()); }
  else if (screen === 'create') drawCreate(performance.now());
  else if (screen === 'victory') drawVictory(performance.now());
  else drawBattle(now);

  updateAudio();
  drawGear();
  if (Auto.on) { Auto.tick(); Auto.draw(); }
  Tutorial.draw();
  if (settingsOpen) { UI.begin(); drawSettings(); UI.drawTip(); }
  if (Mixer.open) { UI.begin(); drawMixer(); UI.drawTip(); }
  if (DungeonLab.open) { UI.begin(); drawDungeonLab(); UI.drawTip(); }
  if (Updater.open) { UI.begin(); drawUpdateDialog(); }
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

/* ---- updates: at start-up, ask the server which version is published ----
   version.json is never cached (the service worker leaves it alone), so it always says what is
   on the server. If that is newer than APP_VERSION, a dialog offers to reload into the new copy. */
const Updater = {
  open: false, busy: false, latest: null, notes: '',

  async check() {
    if (location.protocol === 'file:' || !navigator.onLine) return;
    try {
      const response = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!response.ok) return;
      const info = await response.json();
      const latest = String(info && info.version || '');
      if (!latest || compareVersions(latest, APP_VERSION) <= 0) { sessionStorage.removeItem('emberfall-update-tried'); return; }
      // Already reloaded for this version and still old (the server's copy is still catching up): don't nag again this session.
      if (sessionStorage.getItem('emberfall-update-tried') === latest) return;
      this.latest = latest;
      this.notes = String(info.notes || '');
      this.open = true;
    } catch (e) { /* offline or no version file: just play */ }
  },

  later() { this.open = false; },

  async apply() {
    if (this.busy) return;
    this.busy = true;
    try { sessionStorage.setItem('emberfall-update-tried', this.latest); } catch (e) { /* private mode */ }
    // Let any save in progress finish first (at most a few seconds).
    Save.request();
    for (let waited = 0; (Save.writing || Save.pending) && waited < 4000; waited += 100) await new Promise(r => setTimeout(r, 100));
    try {
      const registration = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
      if (registration) await registration.update();
      if (window.caches) {
        const keys = await caches.keys();
        await Promise.all(keys.filter(k => k.startsWith('emberfall-')).map(k => caches.delete(k)));
      }
    } catch (e) { /* the reload below still fetches fresh files */ }
    location.reload();
  },
};

/** Compare dotted version strings: positive if a is newer than b. */
function compareVersions(a, b) {
  const pa = String(a).split('.').map(n => parseInt(n, 10) || 0), pb = String(b).split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}

function drawUpdateDialog() {
  const notes = Updater.notes ? wrapLines(Updater.notes, 380, 13).slice(0, 6) : [];
  const box = { w: 440, h: 200 + notes.length * 18 };
  box.x = (CONFIG.width - box.w) / 2; box.y = (CONFIG.height - box.h) / 2;
  ctx.fillStyle = 'rgba(5,3,10,.6)'; ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);
  UI.area({ x: 0, y: 0, w: CONFIG.width, h: CONFIG.height }, { onClick: () => {}, sound: false });
  roundRectPath(ctx, box.x, box.y, box.w, box.h, 14);
  ctx.fillStyle = 'rgba(20,16,32,.98)'; ctx.fill(); ctx.strokeStyle = '#6a5a8c'; ctx.lineWidth = 2; ctx.stroke();
  const cx = CONFIG.width / 2;
  drawText('Update available', cx, box.y + 46, { size: 24, color: COLOR.title, weight: 800, align: 'center' });
  drawText(`Version ${Updater.latest} is ready. You have ${APP_VERSION}.`, cx, box.y + 80, { size: 14, color: COLOR.text, align: 'center' });
  notes.forEach((line, i) => drawText(line, cx, box.y + 110 + i * 18, { size: 13, color: COLOR.faint, weight: 500, align: 'center' }));
  const by = box.y + box.h - 62;
  if (Updater.busy) {
    drawText('Updating…', cx, by + 26, { size: 15, color: COLOR.gold, weight: 700, align: 'center' });
    return;
  }
  UI.button({ x: cx - 150, y: by, w: 140, h: 38 }, 'Update now', { kind: 'primary', size: 15, onClick: () => Updater.apply() });
  UI.button({ x: cx + 10, y: by, w: 140, h: 38 }, 'Later', { size: 15, onClick: () => Updater.later() });
}

Settings.load();
// Start once every script has loaded: computer play (section 23) loads after this file, and a frame
// drawn before it exists would fail.
function boot() {
  Save.init(); startAudioEarly(); requestAnimationFrame(frame); Updater.check();
  // Hidden (switching away, or closing) or leaving the page: save now, so Continue finds the party where it was.
  document.addEventListener('visibilitychange', () => { if (document.hidden) Save.request(); });
  window.addEventListener('pagehide', () => Save.request());
}
if (!CONFIG.headless) {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
}
