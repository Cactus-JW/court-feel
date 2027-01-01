import { POSITIONS, type PositionId } from '../config';
import { callCss } from '../game/callRuns';
import { COURT_POSITIONS, PLACES, Rotation, USER_MEMBER, type CourtPos, type Starter } from '../game/rotation';
import { routeKey } from '../game/routes';
import { spikePlace, spikePlaceFor, type SpikePlace } from '../game/spikePlaces';

/** the court from above, the net at the top: the front row from the left, then the back row */
const ROWS: readonly (readonly CourtPos[])[] = [
  [4, 3, 2],
  [5, 6, 1],
];
/** the libero is on for the back-row middle, and passes from the middle of the back row */
const LIBERO_AT: CourtPos = 6;

export interface PlaceCell {
  at: CourtPos;
  /** the position of whoever stands there */
  who: PositionId;
  you: boolean;
  /** you may attack from there */
  ok: boolean;
}

export interface PlaceView {
  cells: PlaceCell[][];
  setterAt: CourtPos;
  /** the lead of the line under the court, and the rest of it */
  lead: string;
  note: string;
  routes: readonly string[];
  /** the colour of those routes, as in the drill */
  color: string;
}

const upper = (s: string) => s[0].toUpperCase() + s.slice(1);

function noteOf(pos: PositionId, p: SpikePlace): string {
  if (pos === 'S') return 'front row. You attack the second ball. From the back row you may not.';
  if (pos === 'MB') return 'front row. Quicks with the setter. In the back row the libero is on for you.';
  if (p.back) return `back row. You hit the ${pos === 'OH' ? 'pipe' : 'D'}. Take off behind the 3 m line or it is a fault.`;
  if (p.setterAt === 1) return `setter at 1. Off their serve you hit the first ball from the ${p.key === 'OH' ? 'left' : 'right'} pin.`;
  return pos === 'OH' ? 'front row. You hit from the left pin and inside.' : 'front row. You hit from the right pin and behind the setter.';
}

/** what the picker shows for `pos` standing at `at` (none: the position's own place) */
export function placeView(pos: PositionId, at?: number | null): PlaceView {
  const place = spikePlaceFor(pos, at);
  const mine = USER_MEMBER[pos];
  const rot = new Rotation();
  // (the libero stands in the place of the middle they are on for)
  const seated: Starter = mine === 'L' ? 'MBa' : mine;
  rot.seat(seated, place?.at ?? LIBERO_AT);
  const role = (m: Starter): PositionId => (m === 'S' || m === 'OPP' ? m : m.startsWith('OH') ? 'OH' : rot.frontRow(m) ? 'MB' : 'L');
  const cells = ROWS.map((row) =>
    row.map((p) => ({ at: p, who: role(rot.at(p)), you: rot.at(p) === seated, ok: spikePlace(pos, p) !== null })),
  );
  const shared = { cells, setterAt: rot.posOf('S') };
  if (!place)
    return {
      ...shared,
      lead: 'A libero',
      note: 'may not attack above the net, so there is no spike to practise.',
      routes: [],
      color: '',
    };
  const key = place.key;
  const hue = !key ? null : key === 'PIPE' ? key : routeKey({ position: key, row: place.back ? 'back' : 'front' });
  return {
    ...shared,
    lead: `${upper(PLACES[place.at - 1])} (${place.at}),`,
    note: noteOf(pos, place),
    routes: place.plays?.map((r) => r.short) ?? ['Attack on two'],
    color: callCss(hue),
  };
}

/**
 * "Stand at": your half of the court, with the team standing on it. Press a place and the team turns
 * to that rotation, you there. Every place keeps its spot and its size whatever is chosen, and the
 * lines under the court keep their room, so nothing on the panel moves as you look through them.
 */
export class PlacePicker {
  readonly el = document.createElement('div');
  private setter = document.createElement('span');
  private note = document.createElement('div');
  private routes = document.createElement('div');
  /** the six places, and a libero's way to the drill that is theirs: the menu says what a press of each does */
  readonly cells = new Map<CourtPos, HTMLButtonElement>();
  readonly instead = document.createElement('button');

  constructor() {
    this.el.className = 'block place';
    const head = document.createElement('div');
    head.className = 'block-head';
    const title = document.createElement('div');
    title.className = 'eyebrow';
    title.textContent = 'Stand at';
    this.setter.className = 'place-setter';
    head.append(title, this.setter);
    const court = document.createElement('div');
    court.className = 'place-court';
    court.setAttribute('role', 'group');
    court.setAttribute('aria-label', 'Your place in the rotation, the net at the top');
    ROWS.forEach((row, i) => {
      if (i) {
        const line = document.createElement('div');
        line.className = 'place-3m';
        line.textContent = '3 m';
        line.setAttribute('aria-hidden', 'true');
        court.append(line);
      }
      for (const at of row) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'place-cell';
        b.append(document.createElement('b'), document.createElement('span'));
        b.lastElementChild!.textContent = String(at);
        this.cells.set(at, b);
        court.append(b);
      }
    });
    this.note.className = 'block-note place-note';
    this.routes.className = 'place-routes';
    this.el.append(head, court, this.note, this.routes);
    this.instead.type = 'button';
    this.instead.className = 'link';
    this.instead.textContent = 'Serve Receive is your drill';
  }

  draw(pos: PositionId, at: number | null | undefined): void {
    const v = placeView(pos, at);
    this.setter.textContent = `Setter at ${v.setterAt}`;
    for (const c of v.cells.flat()) {
      const b = this.cells.get(c.at)!;
      b.firstElementChild!.textContent = POSITIONS[c.who].short;
      b.classList.toggle('on', c.you);
      b.disabled = !c.ok;
      b.setAttribute('aria-pressed', String(c.you));
      const who = c.you ? 'you' : POSITIONS[c.who].name;
      b.setAttribute('aria-label', `${upper(PLACES[c.at - 1])}, place ${c.at}: ${who}${c.ok ? '' : ', no attack from here'}`);
    }
    const lead = document.createElement('b');
    lead.textContent = v.lead;
    this.note.replaceChildren(lead, ` ${v.note}`);
    this.routes.style.setProperty('--c', v.color);
    this.routes.replaceChildren(
      ...v.routes.map((r) => {
        const e = document.createElement('span');
        e.textContent = r;
        return e;
      }),
    );
    if (!v.routes.length) this.routes.append(this.instead);
  }
}

/** a saved place, checked: one this position may attack from, else none */
export function savedPlace(pos: PositionId, at: unknown): number | null {
  return typeof at === 'number' && COURT_POSITIONS.includes(at) && spikePlace(pos, at) ? at : null;
}
