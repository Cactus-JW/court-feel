import { AI, BALL, COURT } from '../config';
import type { Athlete } from './athlete';

/** the ball is wholly above the top of the net (FIVB 13.3.3, 19.3.1.2): `y` is its centre. An attack on a lower ball is nobody's fault */
export function whollyAbove(y: number, netTop: number): boolean {
  return y - BALL.radius > netTop;
}

/** how far off the net a back-row run is planned to leave the floor (m): behind the 3 m line, as far as an AI's (`AI.backRow`) */
export function backRowTakeoff(): number {
  return COURT.attackLine + AI.backRow.clear;
}

/** the player left the floor (or stands) in the front zone, which the 3 m line is part of (FIVB 1.3.4): no attack above the net from there by a back-row player (13.3.3) */
export function fromFrontZone(a: Athlete): boolean {
  return Math.abs((a.airborne ? a.takeoffPos : a.pos).z) <= COURT.attackLine;
}
