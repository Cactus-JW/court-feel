import { isLevelId, isPositionId, isVenueId, type Hand, type LevelId, type PositionId, type VenueId } from '../config';
import { isBotQuality, type BotQuality } from './bot';
import { isModeId, playable, type ModeId } from '../game/modes/mode';
import { COURT_POSITIONS } from '../game/rotation';

/** a quick-start link: ?mode=spike&pos=OH&cam=fp&bot=perfect&hand=left&level=rec, or ?mode=spike&pos=OPP&at=1 */
export interface LaunchParams {
  mode: ModeId;
  pos: PositionId;
  /** camera override, or null to keep the saved setting */
  cam: 'fp' | 'tp' | null;
  /** autopilot for automated runs, or null */
  bot: BotQuality | null;
  /** hitting hand override, or null to keep the saved setting */
  hand: Hand | null;
  /** the Mini Rally's level of play, or null to keep the saved setting */
  level: LevelId | null;
  /** your place in the rotation (Spike Drill), or null for the position's own */
  at: number | null;
}

/**
 * Quick-start links are shared by hand, so every value is checked: an unknown mode means no
 * quick start (the start menu opens as usual), an unknown position falls back to Outside
 * Hitter, and an unknown camera, bot, hand, level or place is ignored. A libero has no attack to
 * practise (FIVB 19.3.1.2), so a link to the Spike Drill as one opens it as the outside.
 */
export function parseLaunchParams(search: string): LaunchParams | null {
  const q = new URLSearchParams(search);
  const mode = q.get('mode');
  if (!isModeId(mode)) return null;
  const pos = q.get('pos');
  const at = Number(q.get('at'));
  const cam = q.get('cam');
  const bot = q.get('bot');
  const hand = q.get('hand');
  const level = q.get('level');
  return {
    mode,
    pos: isPositionId(pos) && playable(mode, pos) ? pos : 'OH',
    cam: cam === 'fp' || cam === 'tp' ? cam : null,
    bot: isBotQuality(bot) ? bot : null,
    hand: hand === 'left' || hand === 'right' ? hand : null,
    level: isLevelId(level) ? level : null,
    at: COURT_POSITIONS.includes(at) ? at : null,
  };
}

/** `venue=seaside` on any link draws the court there for this visit (the saved setting is not changed); anything unknown is ignored */
export function parseVenueParam(search: string): VenueId | null {
  const venue = new URLSearchParams(search).get('venue');
  return isVenueId(venue) ? venue : null;
}
