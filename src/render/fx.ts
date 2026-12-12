import { Container, Graphics, type Ticker } from "pixi.js";

/** Easing curves (t in 0..1). */
export const ease = {
  linear: (t: number) => t,
  outCubic: (t: number) => 1 - (1 - t) ** 3,
  inCubic: (t: number) => t ** 3,
  outBack: (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2,
};

type Numeric = Record<string, number>;

interface Tween {
  target: Container;
  from: Numeric;
  to: Numeric;
  ms: number;
  elapsed: number;
  ease: (t: number) => number;
  done?: () => void;
}

interface Particle {
  g: Graphics;
  vx: number;
  vy: number;
  gravity: number;
  life: number;
  age: number;
  spin: number;
}

/** Read/write numeric props, with "scale" and "x"/"y" of nested points flattened. */
function get(t: Container, k: string): number {
  if (k === "scale") return t.scale.x;
  return (t as unknown as Numeric)[k];
}
function set(t: Container, k: string, v: number) {
  if (k === "scale") t.scale.set(v);
  else (t as unknown as Numeric)[k] = v;
}

const star = (r: number, color: number) => {
  const pts: number[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const rr = i % 2 === 0 ? r : r * 0.45;
    pts.push(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  return new Graphics().poly(pts).fill(color).stroke({ width: 1.5, color: 0x1d1712 });
};

/**
 * Small animation engine driven by the app ticker: property tweens and particles.
 * Everything it owns lives in `layer`, which GameView never rebuilds, so effects survive render().
 */
export class Fx {
  readonly layer = new Container();
  private tweens: Tween[] = [];
  private particles: Particle[] = [];

  constructor(ticker: Ticker) {
    this.layer.eventMode = "none";
    ticker.add((t) => this.update(t.deltaMS));
  }

  /** Animate numeric props of `target` to `to` (from their current values). Replaces running tweens of the same props. */
  tween(target: Container, to: Numeric, ms: number, easing = ease.outCubic, done?: () => void) {
    this.tweens = this.tweens.filter((tw) => tw.target !== target || !Object.keys(to).some((k) => k in tw.to));
    const from: Numeric = {};
    for (const k of Object.keys(to)) from[k] = get(target, k);
    this.tweens.push({ target, from, to, ms, elapsed: 0, ease: easing, done });
  }

  /** Burst of stars and dots at (x, y). */
  burst(x: number, y: number, color: number, count = 10, power = 1) {
    for (let i = 0; i < count; i++) {
      const g = i % 3 === 0 ? star(4 + Math.random() * 3, 0xffe14d) : new Graphics().circle(0, 0, 2 + Math.random() * 2.5).fill(color);
      g.position.set(x, y);
      const a = Math.random() * Math.PI * 2;
      const v = (1.2 + Math.random() * 2.2) * power;
      this.layer.addChild(g);
      this.particles.push({ g, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1, gravity: 0.08, life: 520 + Math.random() * 260, age: 0, spin: (Math.random() - 0.5) * 0.3 });
    }
  }

  /** A single slow twinkle (for final-tier and special dishes). */
  twinkle(x: number, y: number) {
    const g = star(3.5, 0xfff3a0);
    g.position.set(x, y);
    g.scale.set(0.2);
    this.layer.addChild(g);
    this.particles.push({ g, vx: 0, vy: -0.25, gravity: 0, life: 700, age: 0, spin: 0.06 });
  }

  /** Confetti falling from a line at `y` across `w` (stage cleared). */
  confetti(x: number, y: number, w: number, count = 26) {
    const colors = [0xe0483a, 0xffd34d, 0x3fa34d, 0x5cc8f0, 0xf08a24, 0xd4a5c0];
    for (let i = 0; i < count; i++) {
      const g = new Graphics().rect(-3, -1.5, 6, 3).fill(colors[i % colors.length]);
      g.position.set(x + Math.random() * w, y - Math.random() * 40);
      this.layer.addChild(g);
      this.particles.push({ g, vx: (Math.random() - 0.5) * 1.6, vy: 0.5 + Math.random() * 1.5, gravity: 0.025, life: 1800 + Math.random() * 900, age: 0, spin: (Math.random() - 0.5) * 0.4 });
    }
  }

  /** Fly a display object from where it is to (x, y), shrinking and fading at the end, then remove it. */
  fly(node: Container, x: number, y: number, ms = 520, delay = 0, done?: () => void) {
    this.layer.addChild(node);
    node.alpha = delay > 0 ? 0 : 1;
    const go = () => {
      node.alpha = 1;
      this.tween(node, { x, y }, ms, ease.inCubic);
      this.tween(node, { scale: node.scale.x * 0.6 }, ms, ease.inCubic, () => {
        node.destroy({ children: true });
        done?.();
      });
    };
    if (delay > 0) this.wait(delay, go);
    else go();
  }

  /** Run `fn` after `ms`. */
  wait(ms: number, fn: () => void) {
    const dummy = new Container();
    this.tweens.push({ target: dummy, from: {}, to: {}, ms, elapsed: 0, ease: ease.linear, done: fn });
  }

  private update(dt: number) {
    const running = this.tweens;
    this.tweens = [];
    const finished: Tween[] = [];
    for (const tw of running) {
      if (tw.target.destroyed) continue;
      tw.elapsed += dt;
      const p = Math.min(1, tw.elapsed / tw.ms);
      const e = tw.ease(p);
      for (const k of Object.keys(tw.to)) set(tw.target, k, tw.from[k] + (tw.to[k] - tw.from[k]) * e);
      if (p < 1) this.tweens.push(tw);
      else finished.push(tw);
    }
    // Callbacks may start new tweens, so run them after the list is rebuilt.
    for (const tw of finished) tw.done?.();

    this.particles = this.particles.filter((pt) => {
      pt.age += dt;
      if (pt.age >= pt.life) {
        pt.g.destroy();
        return false;
      }
      const k = dt / 16.7;
      pt.vy += pt.gravity * k;
      pt.g.x += pt.vx * k;
      pt.g.y += pt.vy * k;
      pt.g.rotation += pt.spin * k;
      const p = pt.age / pt.life;
      pt.g.alpha = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;
      if (pt.gravity === 0) pt.g.scale.set(Math.min(1, 0.2 + p * 3) * (1 - p * 0.5));
      return true;
    });
  }
}
