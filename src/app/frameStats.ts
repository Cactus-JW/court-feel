import { PERF_MONITOR } from '../config';

/** what the last frames were like */
export interface FrameReading {
  /** frames drawn a second (0: none yet) */
  fps: number;
  /** the rate of the slowest 1% of the last seconds' frames: what a stutter feels like (null: too few frames to say) */
  low: number | null;
  /** how long the processor worked on a frame: the play, the bodies and handing the picture to the graphics card (ms) */
  workMs: number;
}

const NOTHING: FrameReading = { fps: 0, low: null, workMs: 0 };

/** how fast the game is drawn (`PERF_MONITOR`): each frame goes in, and a reading that stands still for a moment comes out */
export class FrameStats {
  now: FrameReading = NOTHING;
  /** the time to each of the last frames from the one before (ms), oldest first */
  private readonly gaps: number[] = [];
  private total = 0;
  private frames = 0;
  private time = 0;
  private work = 0;

  /** a frame was drawn `gap` ms after the last one, and took the processor `work` ms */
  add(gap: number, work: number): void {
    // the tab was in the background: no frame took this long
    if (gap > PERF_MONITOR.awayMs) return;
    this.gaps.push(gap);
    this.total += gap;
    while (this.total > PERF_MONITOR.windowMs) this.total -= this.gaps.shift()!;
    this.frames++;
    this.time += gap;
    this.work += work;
    if (this.time < PERF_MONITOR.refreshMs) return;
    this.now = {
      fps: (1000 * this.frames) / this.time,
      low: this.low(),
      workMs: this.work / this.frames,
    };
    this.frames = this.time = this.work = 0;
  }

  /** the picture has changed: what was measured before says nothing about it */
  clear(): void {
    this.now = NOTHING;
    this.gaps.length = 0;
    this.total = this.frames = this.time = this.work = 0;
  }

  private low(): number | null {
    const n = Math.floor(this.gaps.length * PERF_MONITOR.lowShare);
    if (!n) return null;
    const slowest = [...this.gaps].sort((a, b) => b - a).slice(0, n);
    return (1000 * n) / slowest.reduce((sum, g) => sum + g, 0);
  }
}
