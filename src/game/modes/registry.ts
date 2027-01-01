import type { PositionId } from '../../config';
import type { DrillHost, Mode, ModeId } from './mode';
import { SpikeDrill } from './spikeDrill';
import { BlockDrill } from './blockDrill';
import { ReceiveDrill } from './receiveDrill';
import { SetterDrill } from './setterDrill';
import { ServeDrill } from './serveDrill';
import { FreePlay } from './freePlay';
import { Match } from './match';
import { MiniRally } from './miniRally';

/** `at`: your place in the rotation, 1 to 6, for the drill that asks (the Spike Drill); none is the position's own */
export function createMode(id: ModeId, g: DrillHost, pos: PositionId, at?: number | null): Mode {
  switch (id) {
    case 'free':
      return new FreePlay(g, pos);
    case 'rally':
      return new MiniRally(g, pos);
    case 'match':
      return new Match(g, pos);
    case 'block':
      return new BlockDrill(g, pos);
    case 'receive':
      return new ReceiveDrill(g, pos);
    case 'setter':
      return new SetterDrill(g, pos);
    case 'serve':
      return new ServeDrill(g, pos);
    case 'spike':
    default:
      return new SpikeDrill(g, pos, at);
  }
}
