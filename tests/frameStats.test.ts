import { describe, expect, it } from 'vitest';
import { PERF_MONITOR } from '../src/config';
import { FrameStats } from '../src/app/frameStats';
import { GpuTimer } from '../src/app/gpuTimer';

// The performance monitor has to tell a player the truth about their machine: a number that hides the
// stutters, or that makes a slow machine look better than it is, sends them to the wrong setting.

/** the reading after frames this far apart (ms), over and over, for `sec` seconds */
function after(gaps: number[], sec = 12, stats = new FrameStats()): FrameStats {
  let t = 0;
  for (let i = 0; t < sec * 1000; i++) {
    const gap = gaps[i % gaps.length];
    t += gap;
    stats.add(gap, gap / 4);
  }
  return stats;
}

describe('the frames a second shown', () => {
  it('is the frames drawn in the time they took, at any rate', () => {
    for (const hz of [8, 30, 60, 120, 240]) expect(after([1000 / hz]).now.fps, `${hz} Hz`).toBeCloseTo(hz, 0);
    // half the frames take 10 ms and half 30: that is 50 a second, not the 67 the mean of each frame's rate would say
    expect(after([10, 30]).now.fps).toBeCloseTo(50, 0);
  });

  it('stands still long enough to be read', () => {
    const s = new FrameStats();
    const shown = new Set<number>();
    for (let i = 0; i < 60; i++) {
      s.add(i % 2 ? 12 : 21, 1);
      shown.add(s.now.fps);
    }
    // (none yet, and one or two a second)
    expect(shown.size).toBeLessThanOrEqual(1 + 1000 / PERF_MONITOR.refreshMs);
  });

  it('the 1% low shows the stutters the rate hides', () => {
    const smooth = after([1000 / 60]).now;
    expect(smooth.low).toBeCloseTo(60, 0);
    // one frame in a hundred takes a tenth of a second
    const stutters = after([...Array<number>(99).fill(1000 / 60), 100]).now;
    expect(stutters.fps).toBeGreaterThan(50);
    expect(stutters.low).toBeLessThan(15);
  });

  it('no 1% low is made up before there are a hundred frames', () => {
    const s = new FrameStats();
    for (let i = 0; i < 99; i++) s.add(16, 1);
    expect(s.now.low).toBeNull();
  });

  it('a stutter is forgotten once it is out of the last seconds', () => {
    const s = after([1000 / 60], 3);
    s.add(300, 1);
    after([1000 / 60], 3, s);
    expect(s.now.low).toBeLessThan(30);
    after([1000 / 60], PERF_MONITOR.windowMs / 1000, s);
    expect(s.now.low).toBeCloseTo(60, 0);
  });

  it('time in a background tab is no frame, and a new picture starts afresh', () => {
    const s = after([1000 / 60]);
    s.add(60_000, 1);
    after([1000 / 60], 3, s);
    expect(s.now.low).toBeCloseTo(60, 0);
    s.clear();
    expect(s.now).toEqual({ fps: 0, low: null, workMs: 0 });
  });
});

describe('the time the graphics card takes', () => {
  /** a stand-in for the part of WebGL that times: an answer comes `late` frames after it was asked for */
  function card(ms: number, late = 2, reports = true) {
    const asked: number[] = [];
    let frame = 0;
    const state = { disjoint: false, open: 0, made: 0, gone: 0, step: () => frame++ };
    const gl = {
      QUERY_RESULT: 1,
      QUERY_RESULT_AVAILABLE: 2,
      getExtension: () => (reports ? { TIME_ELAPSED_EXT: 3, GPU_DISJOINT_EXT: 4 } : null),
      createQuery: () => ({ id: state.made++ }),
      deleteQuery: () => state.gone++,
      beginQuery: (_: number, q: { id: number }) => ((asked[q.id] = frame), state.open++),
      endQuery: () => state.open--,
      getParameter: () => state.disjoint,
      getQueryParameter: (q: { id: number }, what: number) => (what === 2 ? frame - asked[q.id] >= late : ms * 1e6),
    };
    return { gl: gl as unknown as WebGL2RenderingContext, state };
  }
  const run = (t: GpuTimer, state: { step: () => number }, frames: number) => {
    for (let i = 0; i < frames; i++) {
      t.begin();
      t.end();
      state.step();
    }
  };

  it('is what the card says, and nothing it is asked is left lying about', () => {
    const { gl, state } = card(4.2);
    const t = new GpuTimer(gl);
    run(t, state, 200);
    expect(t.ms).toBeCloseTo(4.2, 5);
    expect(state.open).toBe(0);
    expect(state.made - state.gone).toBeLessThanOrEqual(PERF_MONITOR.gpuWaiting);
  });

  it('a card slow to answer is not asked more and more', () => {
    const { gl, state } = card(4, 1e9);
    run(new GpuTimer(gl), state, 500);
    expect(state.made).toBe(PERF_MONITOR.gpuWaiting);
  });

  it('answers from a card that was interrupted are thrown away', () => {
    const { gl, state } = card(900);
    const t = new GpuTimer(gl);
    state.disjoint = true;
    run(t, state, 50);
    expect(t.ms).toBeNull();
    expect(state.made).toBe(state.gone);
  });

  it('a browser that does not tell gives no number, not a guess', () => {
    const { gl, state } = card(4, 2, false);
    const t = new GpuTimer(gl);
    run(t, state, 50);
    expect(t.ms).toBeNull();
    expect(state.made).toBe(0);
  });
});
