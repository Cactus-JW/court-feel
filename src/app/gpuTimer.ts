import { PERF_MONITOR } from '../config';

interface TimerExt {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
}

/**
 * How long the graphics card works on a frame, where the browser reports it (Chrome and Edge on most
 * computers). The answer comes a few frames later, and nothing waits for it. Turned down: where it is not
 * reported, a stopwatch until the card is done. Waiting for the card slows down the very frame it times.
 */
export class GpuTimer {
  private readonly ext: TimerExt | null;
  private readonly waiting: WebGLQuery[] = [];
  private readonly readings: number[] = [];
  private timing = false;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExt | null;
  }

  /** a frame is about to be drawn */
  begin(): void {
    if (!this.ext || this.waiting.length >= PERF_MONITOR.gpuWaiting) return;
    const q = this.gl.createQuery();
    // (the graphics context is lost)
    if (!q) return;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.waiting.push(q);
    this.timing = true;
  }

  /** the frame has been handed over */
  end(): void {
    if (!this.ext) return;
    if (this.timing) this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.timing = false;
    // the card slept or changed speed on the way: what it says about these frames means nothing
    if (this.gl.getParameter(this.ext.GPU_DISJOINT_EXT)) return this.drop();
    while (this.waiting.length && this.gl.getQueryParameter(this.waiting[0], this.gl.QUERY_RESULT_AVAILABLE)) {
      const q = this.waiting.shift()!;
      this.readings.push((this.gl.getQueryParameter(q, this.gl.QUERY_RESULT) as number) / 1e6);
      this.gl.deleteQuery(q);
      if (this.readings.length > PERF_MONITOR.gpuFrames) this.readings.shift();
    }
  }

  private drop(): void {
    for (const q of this.waiting.splice(0)) this.gl.deleteQuery(q);
  }

  /** the picture has changed: what was read before says nothing about it */
  clear(): void {
    this.drop();
    this.readings.length = 0;
  }

  /** ms a frame (null: the browser does not say, or has not yet) */
  get ms(): number | null {
    return this.readings.length ? this.readings.reduce((sum, v) => sum + v, 0) / this.readings.length : null;
  }
}
