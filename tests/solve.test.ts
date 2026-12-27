import { describe, expect, it } from 'vitest';
import { BALL } from '../src/config';
import { Rng } from '../src/core/mathx';
import { aeroAccel, makeBall, R, type V3 } from '../src/physics/ball';
import { flyFor, flyUntilY } from '../src/physics/solve';

const H = 1 / 240;
const v3 = (): V3 => ({ x: 0, y: 0, z: 0 });

/** the ball's own air, a step at a time: what the solvers' written-out flight has to be */
function flown(p: V3, v: V3, w: V3, T: number, floor = -Infinity): { t: number; at: V3; top: number } {
  const s = makeBall();
  Object.assign(s.p, p);
  Object.assign(s.v, v);
  Object.assign(s.w, w);
  const a = v3();
  let t = 0;
  let top = p.y;
  const whole = floor > -Infinity;
  while (whole ? t < T : t < T - 1e-12) {
    const h = whole ? H : Math.min(H, T - t);
    const was = { ...s.p };
    aeroAccel(s, a);
    for (const k of ['x', 'y', 'z'] as const) {
      s.v[k] += a[k] * h;
      s.p[k] += s.v[k] * h;
      s.w[k] *= Math.exp(-h / BALL.spinDecayTime);
    }
    t += h;
    top = Math.max(top, s.p.y);
    if (s.v.y < 0 && s.p.y <= floor) {
      const f = (was.y - floor) / (was.y - s.p.y || 1);
      return { t: t - H + f * H, at: { x: was.x + (s.p.x - was.x) * f, y: floor, z: was.z + (s.p.z - was.z) * f }, top };
    }
  }
  return { t: T, at: { ...s.p }, top };
}

describe("a planner's ball flies as the real one does", () => {
  it('to the last bit: hits, sets and serves, with any spin or none, one after the other', () => {
    const rng = new Rng(11);
    const at = (lo: number, hi: number) => lo + (hi - lo) * rng.next();
    const out = v3();
    let w = v3();
    for (let i = 0; i < 300; i++) {
      const p = { x: at(-4, 4), y: at(0.3, 3.5), z: at(-9, 9) };
      const v = { x: at(-12, 12), y: at(-14, 11), z: at(-30, 30) };
      // (two flights with the same spin, as a solver's are, now and then none, and a third with one side of it another)
      if (i % 3 === 0) w = i % 9 === 0 ? v3() : { x: at(-60, 60), y: at(-20, 20), z: at(-20, 20) };
      if (i % 3 === 2) w = { ...w, [['x', 'y', 'z'][((i % 9) / 3) | 0]!]: at(-20, 20) };
      const T = at(0.05, 2);
      const a = flown(p, v, w, T);
      expect([flyFor(p, v, w, T, out), { ...out }]).toEqual([a.top, a.at]);
      const b = flown(p, v, w, 4, R);
      expect([flyUntilY(p, v, w, R, out), { ...out }]).toEqual([b.t, b.at]);
    }
  });
});
