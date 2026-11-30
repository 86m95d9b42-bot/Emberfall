'use strict';
/* =========================================================================
   10. EFFECTS & ANIMATION
   Tweens drive unit motion; effects draw something every frame for a while;
   particles and floating text are fire-and-forget. All resolve instantly when
   headless so the rules can be tested without a browser.
   ========================================================================= */

/** How much faster everything runs: the Speed button while the computer plays, otherwise 1. */
const fastForward = () => (typeof Auto !== 'undefined' && Auto.on ? Auto.speed : 1);

/**
 * Note that the game is busy with a timed animation or pause for `ms` (real) milliseconds, and return ms.
 * Computer play's clock counts that stretch at Speed× (it is what fast-forward shortens) and the rest at 1×.
 */
function paced(ms) {
  if (typeof Auto !== 'undefined' && Auto.on && ms > 0) Auto.pace(ms);
  return ms;
}

const Fx = {
  tweens: [],
  effects: [],
  particles: [],
  floaters: [],
  shake: 0,

  wait(ms) {
    if (CONFIG.headless) return Promise.resolve();
    return new Promise(resolve => setTimeout(resolve, paced(ms * Settings.timeScale())));
  },

  /** Calls step(progress 0..1) every frame for `ms`. */
  tween(ms, step) {
    if (CONFIG.headless) { step(1); return Promise.resolve(); }
    const time = paced(ms * Settings.timeScale());
    if (!(time > 0)) { step(1); return Promise.resolve(); }
    return new Promise(resolve => this.tweens.push({ start: performance.now(), ms: time, step, resolve }));
  },

  /** Calls draw(ctx, progress 0..1) every frame for `ms`, in board space. */
  effect(ms, draw) {
    if (CONFIG.headless) return Promise.resolve();
    const time = paced(ms * Settings.timeScale());
    if (!(time > 0)) return Promise.resolve();
    return new Promise(resolve => this.effects.push({ start: performance.now(), ms: time, draw, resolve }));
  },

  burst(x, y, { count = 10, color = '#fff', speed = 120, life = 0.6, size = 3, gravity = 0 } = {}) {
    if (CONFIG.headless) return;
    for (let i = 0; i < count; i++) {
      const angle = rand(0, TAU), v = rand(0.2, 1) * speed;
      this.particles.push({
        x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v * 0.8,
        life: life * rand(0.6, 1), maxLife: life, color, size: size * rand(0.6, 1.2), gravity,
      });
    }
  },

  floatText(x, y, text, color = '#fff', big = false) {
    if (CONFIG.headless) return;
    this.floaters.push({ x, y, text, color, big, life: 1.1 });
  },

  addShake(amount) { this.shake = Math.max(this.shake, amount); },

  reset() {
    this.tweens.length = this.effects.length = this.particles.length = this.floaters.length = 0;
    this.shake = 0;
  },

  update(now, dt) {
    dt *= fastForward();                                  // particles, numbers and shake keep pace with fast-forward
    for (const t of [...this.tweens]) {
      const p = clamp((now - t.start) / t.ms, 0, 1);
      try { t.step(p); } catch (e) { reportProblem(e, 'animation'); }
      if (p >= 1) { this.tweens.splice(this.tweens.indexOf(t), 1); t.resolve(); }
    }
    // Effects end on the clock here, not when drawn: a frame that fails to draw (or a screen that
    // doesn't draw the board) must never leave a turn waiting on an effect forever.
    for (const e of [...this.effects]) {
      if (now - e.start < e.ms) continue;
      this.effects.splice(this.effects.indexOf(e), 1); e.resolve();
    }
    for (const p of this.particles) {
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.gravity * dt; p.vx *= 0.97;
    }
    this.particles = this.particles.filter(p => p.life > 0);
    for (const f of this.floaters) { f.life -= dt; f.y -= 26 * dt; }
    this.floaters = this.floaters.filter(f => f.life > 0);
    this.shake = Math.max(0, this.shake - dt * 28);
  },

  drawEffects(g, now) {
    for (const e of [...this.effects]) {
      const p = clamp((now - e.start) / e.ms, 0, 1);
      try { g.save(); e.draw(g, p); } catch (err) { reportProblem(err, 'effect'); } finally { g.restore(); }
    }
  },

  drawParticles(g) {
    for (const p of this.particles) {
      g.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
      g.fillStyle = p.color;
      g.beginPath(); g.arc(p.x, p.y, p.size * Math.max(0.3, p.life / p.maxLife), 0, TAU); g.fill();
    }
    g.globalAlpha = 1;
  },

  drawFloaters(g) {
    g.textAlign = 'center';
    for (const f of this.floaters) {
      g.globalAlpha = clamp(f.life / 0.5, 0, 1);
      g.font = font(f.big ? 22 : 16, 800);
      g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,.8)'; g.strokeText(f.text, f.x, f.y);
      g.fillStyle = f.color; g.fillText(f.text, f.x, f.y);
    }
    g.globalAlpha = 1;
  },
};
