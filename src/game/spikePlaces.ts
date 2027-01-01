import { MATCH, SPIKE_DRILL, type PositionId } from '../config';
import { D_PLAYS, SETTER_PLAYS, type SetPlay } from './plays';
import { COURT_POSITIONS, Rotation, USER_MEMBER, type CourtPos } from './rotation';
import type { SetterKey } from './setterCalls';

/**
 * The Spike Drill's places: where you stand in the rotation, and what you attack from there. The
 * team stands as it does in a Match (`MATCH.order`, `Rotation`), so your place says where the setter
 * is, and with that your routes. The six places come down to three kinds of practice: the front
 * row, the back row (the pipe, the D), and the other pin with the setter at 1.
 */
export interface SpikePlace {
  /** your place in the rotation, 1 to 6 */
  at: CourtPos;
  /** the setter's */
  setterAt: CourtPos;
  /** you are in the back row: take off behind the 3 m line */
  back: boolean;
  /** whose routes you run: the pin you hit from (the opposite's from the left with the setter at 1, as `Rotation.oppositeLeft`), or the pipe. Null: the setter's attack on two */
  key: SetterKey | null;
  /** the routes you call (null: the setter attacks on two, and has none) */
  plays: readonly SetPlay[] | null;
}

/**
 * What `pos` attacks standing at `at`, or null: nothing. A libero may not attack above the net from
 * anywhere (FIVB 19.3.1.2), and neither may a back-row player who took off in the front zone
 * (13.3.3), which is where a setter's attack on two and a middle's quick are hit. (A back-row middle
 * is off the court too, for the libero.)
 */
export function spikePlace(pos: PositionId, at: CourtPos): SpikePlace | null {
  if (pos === 'L' || !COURT_POSITIONS.includes(at)) return null;
  const rot = new Rotation();
  const me = USER_MEMBER[pos];
  if (me === 'L') return null;
  rot.seat(me, at);
  const back = !rot.frontRow(me);
  const place = { at, setterAt: rot.posOf('S'), back };
  if (pos === 'S') return back ? null : { ...place, key: null, plays: null };
  if (pos === 'MB') return back ? null : { ...place, key: 'MB', plays: SETTER_PLAYS.MB };
  if (back) return pos === 'OH' ? { ...place, key: 'PIPE', plays: SETTER_PLAYS.PIPE } : { ...place, key: 'OPP', plays: D_PLAYS };
  const key = (pos === 'OH') === rot.oppositeLeft ? 'OPP' : 'OH';
  return { ...place, key, plays: SETTER_PLAYS[key] };
}

/** the place asked for, or the position's own when it was not, or is not one to attack from (null: a libero) */
export function spikePlaceFor(pos: PositionId, at?: number | null): SpikePlace | null {
  return (at ? spikePlace(pos, at) : null) ?? (pos === 'L' ? null : spikePlace(pos, SPIKE_DRILL.place[pos]));
}

/** the place three turns of the rotation away: the same player in the other row */
export function acrossRow(at: CourtPos): CourtPos {
  const n = COURT_POSITIONS.length;
  return ((at - 1 + MATCH.rows.front.length) % n) + 1;
}
