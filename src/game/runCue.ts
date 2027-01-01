import * as THREE from 'three';
import { RUN_RINGS } from '../config';
import { wrapAngle } from '../core/mathx';
import type { BallPredictor } from '../physics/predict';
import { simulateApproach, type ApproachPlan } from './approach';
import { planFor, type AttackTarget } from './approachAssist';
import { Athlete } from './athlete';
import { attackHeight } from './plays';

/**
 * When to start the run and when to press jump for the attack coming to the player: a straight
 * full sprint from where they stand, the way a new player runs in (Shift+W at the ball), planned
 * with the planner the AI hitters use. The run-up guide's timing rings close on these moments
 * (`runRings`). While the player waits for the run it is planned again as they move or turn;
 * once the run is under way it holds.
 *
 * Every ball that can be set to you has a run to time, wherever you stand (the owner, 2026-12-28:
 * the hint came on some balls and not on others). While you are away from your run's start, or can't
 * make the ball from where you are (too far, or turned to watch the pass), it is the run of a hitter
 * waiting at the start (`planFromStart`). Before, those balls had no rings at all: what you did
 * between two passes decided whether there was a hint. Pure: no scene, no DOM.
 */
export class RunCue {
  /** the run the rings are timed for (null: none) */
  plan: ApproachPlan | null = null;
  /** where that run plants: the line to jump from (null: no run) */
  plant: { x: number; z: number } | null = null;
  private key: unknown = undefined;
  private fromX = 0;
  private fromZ = 0;
  private yaw = 0;
  private plannedAt = -Infinity;
  /** the hitting hand the run was planned for: a hand changed in Settings plans it again */
  private hand = 0;
  /** you were away from your run's start when the run was planned: once you get there it is planned again, from where you stand */
  private away = false;

  /**
   * The run for `target` at sim time `now`; `pred` gives the ball's prediction, asked only for a ball
   * in the air. `start`: where your run starts, and whether you are still `away` from it.
   */
  update(
    me: Athlete,
    target: AttackTarget | null,
    now: number,
    pred: () => BallPredictor,
    start: { x: number; z: number; away: boolean } | null = null,
  ): ApproachPlan | null {
    if (!target || target.kind === 'start') {
      this.plan = null;
      this.plant = null;
      this.key = undefined;
      return null;
    }
    const R = RUN_RINGS.replan;
    const p = this.plan;
    const waiting = !p || (now < p.tStart && me.state === 'ground');
    const moved = Math.hypot(me.pos.x - this.fromX, me.pos.z - this.fromZ) > R.dist || Math.abs(wrapAngle(me.yaw - this.yaw)) > R.yaw;
    const swapped = !!p && me.hand !== this.hand && me.state === 'ground';
    const away = !!start?.away;
    const arrived = waiting && this.away && !away;
    // (a run timed from the start is the same run wherever you walk meanwhile)
    const again = waiting && moved && !(away && this.away && p) && now - this.plannedAt >= R.gap;
    if (target.key !== this.key || swapped || arrived || again) {
      const own = away ? null : planFor(me, target, now, pred, false);
      if (own && own.error < RUN_RINGS.miss) {
        this.plan = own;
        this.plant = plantOf(me, own, now);
      } else {
        const from = start ? planFromStart(me, start, target, now, pred) : null;
        this.plan = from?.plan ?? null;
        this.plant = from?.plant ?? null;
      }
      this.key = target.key;
      this.away = away;
      this.fromX = me.pos.x;
      this.fromZ = me.pos.z;
      this.yaw = me.yaw;
      this.hand = me.hand;
      this.plannedAt = now;
    }
    return this.plan;
  }
}

/** where a run plants: the line to jump from */
export function plantOf(a: Athlete, p: ApproachPlan, now: number): { x: number; z: number } {
  const at = simulateApproach(a, now, p.tStart, p.tPress, p.hold, p.dir, p.runYaw, p.airYaw, p.tPress).pos;
  return { x: at.x, z: at.z };
}

/**
 * The run to `target` of a hitter with your body who waits at `start`, facing the net: planned from
 * `RUN_RINGS.lead` s before the ball is met (a quick: before the take-off), whatever the time is `now`.
 * So a run that should already be under way keeps its time (the run ring has been, the jump ring still
 * closes), and no more is simulated than the run: planned from now, a pass's worth of standing still
 * was simulated too, and the frame of our pass took 14 to 22 ms. Null: a ball that never comes to the hand.
 */
export function planFromStart(
  me: Athlete,
  start: { x: number; z: number },
  target: Exclude<AttackTarget, { kind: 'start' }>,
  now: number,
  pred: () => BallPredictor,
): { plan: ApproachPlan; plant: { x: number; z: number } } | null {
  const a = new Athlete(me.role, me.side);
  a.copyBody(me);
  a.place(start.x, start.z, me.side === 1 ? 0 : Math.PI);
  let to = target;
  if (to.kind === 'ball') {
    // (where the ball comes down to the hand, read now: the prediction knows nothing of before the set)
    const ball = pred();
    const tc = ball.descendThrough(attackHeight(a), now);
    if (tc < 0) return null;
    const contact = new THREE.Vector3();
    ball.posAt(tc, contact);
    to = { kind: 'point', contact, tc, key: to.key, behind: to.behind };
  }
  const since = (to.kind === 'quick' ? to.tTakeoff : to.tc) - RUN_RINGS.lead;
  const plan = planFor(a, to, since, pred, false);
  return plan && { plan, plant: plantOf(a, plan, since) };
}

/**
 * Seconds until each timing ring closes at sim time `now` (null: that ring is not shown): the run
 * ring on `tGo`, the jump ring on `tPlant`. A ring shows for the last `RUN_RINGS.lead` s before its
 * moment and `RUN_RINGS.flash` s after it; none once the player has left the floor, and none
 * without a run (`tGo` < 0).
 */
export function runRings(tGo: number, tPlant: number, now: number, onFloor: boolean): { run: number | null; jump: number | null } {
  if (!onFloor || tGo < 0) return { run: null, jump: null };
  const until = (t: number) => {
    const u = t - now;
    return u <= RUN_RINGS.lead && u > -RUN_RINGS.flash ? u : null;
  };
  return { run: until(tGo), jump: until(tPlant) };
}

/** a timing ring's radius `until` s before its moment: `from` at `RUN_RINGS.lead` s out, closing at one speed to `to` */
export function ringSize(until: number, from: number, to: number): number {
  return to + (from - to) * Math.min(1, Math.max(0, until / RUN_RINGS.lead));
}

/**
 * A timing ring has just met its circle: it was closing last frame (`was` s to go) and is at or past
 * its moment now. Once, on that frame: the word (RUN, JUMP) pops then. A ring that goes without
 * meeting it (you left the floor first) never has.
 */
export function ringMet(was: number | null, until: number | null): boolean {
  return was !== null && was > 0 && until !== null && until <= 0;
}

/** a timing ring's opacity: full while it closes, fading over `RUN_RINGS.flash` s after its moment */
export function ringFade(until: number): number {
  return until >= 0 ? 1 : Math.max(0, 1 + until / RUN_RINGS.flash);
}

/**
 * Where the run-up guide's spot goes: where you take off, once there is a run to time; while our
 * pass goes up, where your run starts (wait there for the set). Null: nothing to show.
 */
export function guideSpot(target: AttackTarget | null, plan: ApproachPlan | null): { x: number; z: number } | null {
  if (plan) return { x: plan.feet.x, z: plan.feet.z };
  return target?.kind === 'start' ? { x: target.x, z: target.z } : null;
}
