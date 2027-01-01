import { PERF_MONITOR, type PerfMonitorId } from '../config';

/** what the performance monitor shows */
export interface PerfInfo {
  fps: number;
  /** the rate of the slowest 1% of frames (null: not known yet) */
  low: number | null;
  workMs: number;
  /** null: the browser does not report it */
  gpuMs: number | null;
  /** what a frame should take at the player's frame rate limit */
  dueMs: number;
}

/**
 * The performance monitor (Settings, Graphics): one line of text, the frame rate alone or with the
 * stutters and what the processor and the graphics card take. Turned down: a card with a graph and seven
 * rows, which covered the court with numbers nobody plays by (F3 has the draw calls and triangles).
 */
export class PerfMonitor {
  private readonly el = document.createElement('div');
  private readonly fps = this.item('', ' FPS');
  private readonly low = this.item('1% low ');
  private readonly cpu = this.item('CPU ', ' ms');
  private readonly gpu = this.item('GPU ', ' ms');
  private mode: PerfMonitorId = 'off';

  constructor(parent: HTMLElement) {
    this.el.className = 'perf';
    // (numbers that change twice a second are nothing for a screen reader to read out)
    this.el.setAttribute('aria-hidden', 'true');
    parent.append(this.el);
  }

  private item(before: string, after = ''): HTMLElement {
    const value = document.createElement('b');
    const span = document.createElement('span');
    span.append(before, value, after);
    this.el.append(span);
    return value;
  }

  show(mode: PerfMonitorId): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.el.className = mode === 'off' ? 'perf' : `perf on ${mode}`;
  }

  update(p: PerfInfo): void {
    if (this.mode === 'off') return;
    this.el.classList.toggle('slow', p.fps > 0 && p.fps * p.dueMs < 1000 * PERF_MONITOR.slow);
    const set = (at: HTMLElement, value: number | null, digits = 0) => {
      const text = value ? value.toFixed(digits) : '–';
      if (at.textContent !== text) at.textContent = text;
    };
    set(this.fps, p.fps);
    if (this.mode !== 'detailed') return;
    set(this.low, p.low);
    set(this.cpu, p.workMs, 1);
    set(this.gpu, p.gpuMs, 1);
    // no number to show in this browser: no label either
    this.gpu.parentElement!.hidden = p.gpuMs === null;
  }
}
