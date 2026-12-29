import { describe, expect, it } from 'vitest';
import { AI, BALL, COURT, SPIKE_DRILL, type PositionId } from '../src/config';
import type { ContactEvent } from '../src/game/contact';
import { idleIntent } from '../src/game/intent';
import type { SpikeDrill } from '../src/game/modes/spikeDrill';
import { SETTER_PLAYS } from '../src/game/plays';
import { COURT_POSITIONS, Rotation, USER_MEMBER, type Starter } from '../src/game/rotation';
import { acrossRow, spikePlace, spikePlaceFor } from '../src/game/spikePlaces';
import { parseLaunchParams } from '../src/app/launch';
import { headlessGame } from './headlessGame';

// Where you stand in the rotation decides what you may attack, and from where (FIVB 7.4, 13.3.3):
// the Spike Drill's places, and the drill played from the back row.

const shorts = (pos: PositionId, at: number) => spikePlace(pos, at)?.plays?.map((p) => p.short) ?? null;

describe('the places of the Spike Drill', () => {
  it('the back-row outside hits the pipe, from any of the three back-row places', () => {
    for (const at of [1, 5, 6]) {
      expect(shorts('OH', at), `at ${at}`).toEqual(['High', 'Bic', 'Back bic', 'Behind']);
      expect(spikePlace('OH', at)!.back).toBe(true);
    }
  });

  it('the back-row opposite hits the D, from any of the three back-row places', () => {
    for (const at of [1, 5, 6]) expect(shorts('OPP', at), `at ${at}`).toEqual(['D']);
  });

  it('in the front row each hits from their own pin, but with the setter at 1 from the other one', () => {
    expect(spikePlace('OH', 4)!.plays).toBe(SETTER_PLAYS.OH);
    expect(spikePlace('OH', 3)!.plays).toBe(SETTER_PLAYS.OH);
    expect(spikePlace('OPP', 2)!.plays).toBe(SETTER_PLAYS.OPP);
    expect(spikePlace('OPP', 3)!.plays).toBe(SETTER_PLAYS.OPP);
    expect(spikePlace('OH', 2)).toMatchObject({ setterAt: 1, key: 'OPP', plays: SETTER_PLAYS.OPP });
    expect(spikePlace('OPP', 4)).toMatchObject({ setterAt: 1, key: 'OH', plays: SETTER_PLAYS.OH });
  });

  it('a middle and a setter attack from the front row only, and a libero never (FIVB 13.3.3, 19.3.1.2)', () => {
    for (const at of [2, 3, 4]) {
      expect(spikePlace('MB', at)!.plays).toBe(SETTER_PLAYS.MB);
      expect(spikePlace('S', at)).not.toBeNull();
    }
    for (const at of [1, 5, 6]) {
      expect(spikePlace('MB', at)).toBeNull();
      expect(spikePlace('S', at)).toBeNull();
    }
    for (const at of COURT_POSITIONS) expect(spikePlace('L', at)).toBeNull();
  });

  it('the setter is where the rotation puts them', () => {
    for (const pos of ['OH', 'OPP', 'MB', 'S'] as const)
      for (const at of COURT_POSITIONS) {
        const rot = new Rotation();
        const me = USER_MEMBER[pos] as Starter;
        rot.seat(me, at);
        expect(rot.at(at)).toBe(me);
        const p = spikePlace(pos, at);
        if (p) expect(p.setterAt).toBe(rot.posOf('S'));
      }
  });

  it('the other row is three turns away: the place across the 3 m line and on the diagonal', () => {
    expect(COURT_POSITIONS.map(acrossRow)).toEqual([4, 5, 6, 1, 2, 3]);
  });

  it('no place, or one you may not attack from, is the position’s own', () => {
    expect(spikePlaceFor('OH')!.at).toBe(SPIKE_DRILL.place.OH);
    expect(spikePlaceFor('MB', 6)!.at).toBe(SPIKE_DRILL.place.MB);
    expect(spikePlaceFor('OPP', 1)!.at).toBe(1);
    expect(spikePlaceFor('OPP', 9)!.at).toBe(SPIKE_DRILL.place.OPP);
    expect(spikePlaceFor('L', 4)).toBeNull();
  });
});

describe('a link to the Spike Drill', () => {
  it('names the place with at=, and an unknown one is left out', () => {
    expect(parseLaunchParams('?mode=spike&pos=OPP&at=1')).toMatchObject({ pos: 'OPP', at: 1 });
    for (const bad of ['', '0', '7', '1.5', 'x']) expect(parseLaunchParams(`?mode=spike&pos=OPP&at=${bad}`)!.at, bad).toBeNull();
  });

  it('a libero has no spike to practise: the link opens the drill as the outside', () => {
    expect(parseLaunchParams('?mode=spike&pos=L')!.pos).toBe('OH');
    expect(parseLaunchParams('?mode=receive&pos=L')!.pos).toBe('L');
  });
});

/** the drill at a place, a while in: `keys` are pressed once at the start */
function drill(pos: PositionId, at?: number, keys: string[] = []) {
  const g = headlessGame('spike', pos, 2024, { at });
  const mode = g.mode as SpikeDrill;
  const press = (...codes: string[]) => g.frame({ ...idleIntent(), keys: codes });
  if (keys.length) press(...keys);
  /** play on until `done` (false: `secs` went by first) */
  const until = (secs: number, done: () => boolean) => {
    for (let f = 0; f < secs * 60; f++) {
      if (done()) return true;
      g.frame();
    }
    return done();
  };
  return { ...g, mode, press, until };
}

/** the player hits the ball at `y`, off the floor at `z` */
function hit(g: ReturnType<typeof drill>, z: number, y: number, kind: 'spike' | 'tip' = 'spike') {
  const me = g.host.me;
  me.place(me.pos.x, z, 0);
  g.mode.onContact({ athlete: me, kind, grade: 'Good', speed: 25, point: { x: me.pos.x, y, z: 2 } } as unknown as ContactEvent);
}
const inFlight = (g: ReturnType<typeof drill>) => g.until(8, () => g.sim.ball.lastTouch?.kind === 'set');
const banners = (g: { said: string[] }) => g.said.filter((s) => s.startsWith('banner'));

describe('the Spike Drill from the back row', () => {
  it('starts you behind the 3 m line, and the setter sets the pipe and the D', () => {
    for (const [pos, x] of [
      ['OH', -0.4],
      ['OPP', 4.2],
    ] as const) {
      const g = drill(pos, 6);
      expect(g.host.me.pos.z).toBeGreaterThan(COURT.attackLine);
      expect(inFlight(g), pos).toBe(true);
      const met = g.sim.ball.ensurePrediction(g.sim.env);
      const p = { x: 0, y: 0, z: 0 };
      met.posAt(met.descendThrough(3.1, g.sim.simTime), p);
      expect(p.x, pos).toBeCloseTo(x, 0);
      expect(p.z, pos).toBeGreaterThan(1.5);
    }
  });

  it('the D is hit from the right pin, not from inside it: met about a ball or two in from the sideline, on a run that starts at the sideline', () => {
    // men's back-row attacks from the right at London 2012: 21 of 22 hitters met the ball within
    // 0.7 m of the sideline, half of them within 0.23 m (`D_PLAY`)
    const g = drill('OPP', 6);
    expect(COURT.halfWidth - g.host.me.pos.x).toBeLessThan(0.5);
    expect(inFlight(g)).toBe(true);
    const p = { x: 0, y: 0, z: 0 };
    const met = g.sim.ball.ensurePrediction(g.sim.env);
    met.posAt(met.descendThrough(3.1, g.sim.simTime), p);
    expect(p.x).toBeGreaterThan(COURT.halfWidth - 0.7);
    expect(p.x).toBeLessThan(COURT.halfWidth);
  });

  it('every back-row run is timed to leave the floor clear of the line, as the AI’s is', () => {
    for (const [pos, n] of [
      ['OH', 4],
      ['OPP', 1],
    ] as const)
      for (let i = 0; i < n; i++) {
        const g = drill(pos, 6, [`Digit${i + 1}`]);
        expect(inFlight(g)).toBe(true);
        g.frame();
        const at = g.mode.userAttack()!;
        expect(at.kind === 'ball' || at.kind === 'point').toBe(true);
        expect((at as { behind?: number }).behind).toBe(COURT.attackLine + AI.backRow.clear);
        const plant = g.mode.approachLine().plant!;
        expect(plant.z, `${pos} ${i + 1}`).toBeGreaterThan(COURT.attackLine);
      }
  });

  // out of position the run shown is that of a hitter waiting at its start (`planFromStart`): it stops at the line too
  it('the run shown when you are caught out of position plants where the run from your start does, behind the line', () => {
    for (const pos of ['OH', 'OPP'] as const) {
      const plantFrom = (wander: boolean) => {
        const g = drill(pos, 6);
        // (across the court as the ball leaves the coach: too far to make this one)
        g.until(8, () => g.sim.ball.lastTouch?.kind === 'feed');
        if (wander) g.host.me.place(pos === 'OH' ? 4 : -4, 8.5, 0);
        expect(inFlight(g)).toBe(true);
        g.frame();
        return g.mode.approachLine().plant!.z;
      };
      expect(plantFrom(true), pos).toBeCloseTo(plantFrom(false), 1);
    }
  });

  it('a take-off on or over the 3 m line is BACK-ROW ATTACK and scores nothing (FIVB 13.3.3)', () => {
    for (const z of [COURT.attackLine, 2.4]) {
      const g = drill('OH', 6);
      inFlight(g);
      hit(g, z, COURT.netHeightMen + 0.6);
      expect(banners(g).at(-1)).toContain('BACK-ROW ATTACK');
      expect(g.mode.score).toBe(0);
      expect(g.mode.reps).toBe(1);
      expect(g.mode.streak).toBe(0);
    }
  });

  it('from behind the line, or with the ball not wholly above the net, or from the front row, it is no fault', () => {
    const cases: [number, number, number][] = [
      [6, COURT.attackLine + 0.05, COURT.netHeightMen + 0.6],
      [6, 2.4, COURT.netHeightMen + BALL.radius],
      [4, 2.4, COURT.netHeightMen + 0.6],
    ];
    for (const [at, z, y] of cases) {
      const g = drill('OH', at);
      inFlight(g);
      hit(g, z, y);
      expect(banners(g), `${at} ${z} ${y}`).toEqual([]);
    }
  });

  it('G is the other row and G again is back, each with its own routes', () => {
    const g = drill('OPP');
    expect(g.mode.routes()).toMatchObject({ row: 'front', position: 'OPP' });
    g.press('KeyG');
    expect(g.mode.routes()!.plays.map((p) => p.short)).toEqual(['D']);
    expect(g.mode.routes()).toMatchObject({ row: 'back' });
    expect(g.mode.courtPlace()).toBe(5);
    g.press('KeyG');
    expect(g.mode.routes()!.plays).toBe(SETTER_PLAYS.OPP);
    expect(g.mode.courtPlace()).toBe(2);
  });

  it('G after the toss is for the next ball: the set in the air is still the one you were running for', () => {
    const g = drill('OH');
    expect(g.until(8, () => g.sim.ball.lastTouch?.kind === 'feed')).toBe(true);
    g.press('KeyG');
    expect(inFlight(g)).toBe(true);
    const pred = g.sim.ball.ensurePrediction(g.sim.env);
    const p = { x: 0, y: 0, z: 0 };
    pred.posAt(pred.descendThrough(3.1, g.sim.simTime), p);
    expect(p.x).toBeLessThan(-3.5);
    // a front-row rep is judged as one, whatever row you have asked for next
    hit(g, 1.5, COURT.netHeightMen + 0.6);
    expect(banners(g)).toEqual([]);
  });

  it('G does nothing for a middle or a setter, and says why', () => {
    for (const pos of ['MB', 'S'] as const) {
      const g = drill(pos);
      const before = g.mode.courtPlace();
      g.press('KeyG');
      expect(g.mode.courtPlace()).toBe(before);
      expect(g.said.at(-1)).toMatch(/back.row/i);
      expect(g.seat.intent.keys).toEqual([]);
    }
  });

  it('with the setter at 1 the opposite is set at the left pin', () => {
    const g = drill('OPP', 4);
    expect(g.host.me.pos.x).toBeLessThan(-4);
    expect(g.mode.routes()).toMatchObject({ position: 'OH', row: 'front' });
  });
});
