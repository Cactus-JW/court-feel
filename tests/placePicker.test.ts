import { describe, expect, it } from 'vitest';
import { POSITIONS, type PositionId } from '../src/config';
import { drillKeyRows } from '../src/ui/drillInfo';
import { placeView, savedPlace } from '../src/ui/placePicker';

/** what stands at each place, `*` on you, and the places you may not pick in brackets */
const court = (pos: PositionId, at?: number) =>
  placeView(pos, at)
    .cells.map((row) => row.map((c) => `${c.ok ? '' : '('}${c.who}${c.you ? '*' : ''} ${c.at}${c.ok ? '' : ')'}`).join(' '))
    .join(' / ');

describe('Stand at, on the Spike Drill panel', () => {
  it('shows the team in its rotation round the place you pick, the libero on for the back-row middle', () => {
    expect(court('OH')).toBe('OH* 4 S 3 MB 2 / L 5 OPP 6 OH 1');
    expect(court('OPP', 1)).toBe('S 4 MB 3 OH 2 / OH 5 L 6 OPP* 1');
    expect(placeView('OPP', 1).setterAt).toBe(4);
  });

  it('gives each row its routes', () => {
    expect(placeView('OH', 6).routes).toEqual(['High', 'Bic', 'Back bic', 'Behind']);
    expect(placeView('OPP', 1).routes).toEqual(['D', 'Fast D', 'High D']);
    expect(placeView('OH', 6).note).toMatch(/pipe.*behind the 3 m line/);
  });

  it('leaves a middle and a setter the front row, and a libero nothing', () => {
    const open = (pos: PositionId) =>
      placeView(pos)
        .cells.flat()
        .filter((c) => c.ok)
        .map((c) => c.at);
    expect(open('MB')).toEqual([4, 3, 2]);
    expect(open('S')).toEqual([4, 3, 2]);
    expect(open('L')).toEqual([]);
    expect(placeView('L').note).toMatch(/may not attack above the net/);
    expect(
      placeView('L')
        .cells.flat()
        .find((c) => c.you)?.who,
    ).toBe('L');
  });

  it('takes a saved place only when that position may attack from it', () => {
    expect(savedPlace('OH', 6)).toBe(6);
    for (const bad of [0, 7, 2.5, '6', null, undefined]) expect(savedPlace('OH', bad)).toBeNull();
    expect(savedPlace('MB', 6)).toBeNull();
    expect(savedPlace('L', 4)).toBeNull();
  });

  // the keys sit beside the picker: what a position adds goes under what they all have, so none of those moves
  it('keeps the keys every position has at the top, in one order', () => {
    const rows = (Object.keys(POSITIONS) as PositionId[]).map((pos) => drillKeyRows('spike', pos).keys.map((k) => k.k));
    const shortest = rows.reduce((a, b) => (b.length < a.length ? b : a));
    for (const r of rows) expect(r.slice(0, shortest.length)).toEqual(shortest);
    expect(drillKeyRows('spike', 'OPP').keys.map((k) => k.k)).toContain('G');
    expect(shortest).not.toContain('G');
  });
});
