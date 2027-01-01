import { FRAME_PACE } from '../config';

/** a screen's rate until it has been measured, and the slowest usual one */
const USUAL_HZ = 60;

/**
 * Which screen refreshes the game draws on, so that it draws no more frames a second than the player's
 * limit (`FPS_LIMITS`). It draws every nth refresh, so frames stay evenly spaced: a timer of its own would
 * drift against the screen, and now and then hold a frame for one refresh more than its neighbours.
 */
export class FramePacer {
  private last = -Infinity;
  private drawn = -Infinity;
  private readonly gaps: number[] = [];
  /** the time between two refreshes (ms) */
  private interval = 1000 / USUAL_HZ;

  /** the screen refreshes at `now` (ms): draw on it? `limit`: the most frames a second (Infinity: every refresh) */
  due(now: number, limit: number): boolean {
    this.measure(now - this.last);
    this.last = now;
    // half a refresh of slack: a late or early callback still counts as the refresh it belongs to
    if (now - this.drawn < (this.every(limit) - 0.5) * this.interval) return false;
    this.drawn = now;
    return true;
  }

  private measure(gap: number): void {
    if (gap <= 0 || gap > FRAME_PACE.longestGapMs) return;
    this.gaps.push(gap);
    if (this.gaps.length < FRAME_PACE.gaps) return;
    this.gaps.sort((a, b) => a - b);
    const middle = this.gaps[this.gaps.length >> 1];
    // the same screen measured again: every 4th refresh one second and every 5th the next would be uneven
    if (Math.abs(middle / this.interval - 1) > FRAME_PACE.same) this.interval = middle;
    this.gaps.length = 0;
  }

  /**
   * how far apart the frames drawn at this limit should be (ms). A machine that cannot keep up with its
   * screen looks the same from here as a slower screen: under `USUAL_HZ` it is taken for the machine
   */
  gap(limit: number): number {
    return Math.min(this.every(limit) * this.interval, 1000 / Math.min(limit, USUAL_HZ));
  }

  private every(limit: number): number {
    return Math.max(1, Math.floor(1000 / this.interval / limit + FRAME_PACE.give));
  }
}
