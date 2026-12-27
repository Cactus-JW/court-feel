import { describe, expect, it } from 'vitest';
import { playLevel, poolCards, type LevelCard, type TeamCard } from './levelProbe';

// One of the facts a level has to keep (`tests/levels.test.ts`), in a file of its own because it plays hours of rallies: the
// files of a suite run side by side, the tests in one of them do not.

// (900 s a level is one seed of the level card: about 60 attacks a side, enough that one early swing
// more or less does not decide a fact. The rally is seeded, so it plays the same every run. These are
// the facts that hold by a wide margin; `npm run levels` plays an hour a level on four seeds and
// prints the whole card, for tuning)
describe('a league against your team (all-AI Mini Rally, 900 s a level, your slot a Pro stand-in)', () => {
  const played = new Map<string, LevelCard>();
  /** the runs of `level` on these dice, pooled (one played for another test is not played again) */
  const runs = (level: 'rec' | 'pro', seeds: number[]) =>
    poolCards(
      seeds.map((seed) => {
        const key = `${level} ${seed}`;
        const card = played.get(key) ?? playLevel(level, 900, seed);
        played.set(key, card);
        return card;
      }),
    );
  const HOUR = [7, 2024, 11, 99];
  const rec = runs('rec', [7]);
  const pro = runs('pro', [7]);
  const share = (n: number, of: number) => (of ? n / of : 0);
  // (a light hit is played as a tip contact, so the card's `tips` are the attacks played soft: tips
  // and light hits)
  const soft = (t: TeamCard) => share(t.tips, t.attacks);
  const kills = (t: TeamCard) => share(t.kills, t.attacks);

  it('a Rec side plays soft far more often than a Pro one (tips and light hits), and hardly ever hits out or into the net', () => {
    // (on all four seeds of the level card, an hour a level: one seed is about 60 attacks a side, and
    // there the dice alone can put the ratio under 2 (2026-12-20). Here, 2026-12-20: Rec played 108
    // of 263 soft, 41 tips and 67 light hits; Pro 42 of 211, all tips (Pro plays no light hit). About
    // 2.1 times as often. Rec on its tips alone (16%) is below Pro (20%): its hitters play light hits
    // in place of many tips (`AI.lightHit`). Rec's errors are judged on the same hour: 5 of 263, where
    // one error more or less is under half a point)
    const recHour = runs('rec', HOUR);
    expect(soft(recHour.theirs)).toBeGreaterThan(2 * soft(runs('pro', HOUR).theirs));
    expect(share(recHour.theirs.errors, recHour.theirs.attacks)).toBeLessThan(0.05);
  }, 300_000);

  it('a Rec side’s attack kills far less often than a Pro one’s: the points are yours to win', () => {
    expect(kills(rec.theirs)).toBeLessThan(0.7 * kills(pro.theirs));
  });

  it('against a Rec side a decent hit scores: their block is small and soft and their diggers shank it', () => {
    // (your slot is a Pro stand-in: it hits as well as it can. You attack about 15 to 20 times in one
    // run, and one run in six or so then kills under 60% by luck. It is about 71%: 69% of 316 and 73% of 358 in six
    // hours each on either side of a change to how a float is passed. So three hours: two came out at 59%)
    const { you } = runs('rec', [...HOUR, 1, 2, 3, 4, 5, 6, 8, 9]);
    expect(share(you.kills, you.attacks)).toBeGreaterThan(0.6);
    expect(share(you.kills, you.attacks)).toBeGreaterThan(share(pro.you.kills, pro.you.attacks));
    // (hardly ever stuffed. The level card has Rec at about 2%: a block that is late and soft still meets
    // a ball now and then)
    expect(you.stuffed / you.attacks).toBeLessThan(0.1);
  }, 300_000);

  it('at Rec both teams pass well: most sets are in system', () => {
    expect(share(rec.yours.inSystem, rec.yours.sets)).toBeGreaterThan(0.6);
    expect(share(rec.theirs.inSystem, rec.theirs.sets)).toBeGreaterThan(0.6);
  });

  it('a Rec middle hits its quick (as before the levels) and a Rec side never dives; at Pro both happen', () => {
    // (both setters set at the level; your team digs at Pro, so only theirs never dives)
    expect(rec.theirs.quicks + rec.yours.quicks).toBeGreaterThan(0);
    expect(rec.theirs.dives).toBe(0);
    expect(pro.theirs.quicks + pro.yours.quicks).toBeGreaterThan(0);
    expect(pro.theirs.dives).toBeGreaterThan(0);
  });

  it('a Rec hitter who cannot hit a ball sets it back over with the hands, and somebody plays it', () => {
    // (about seven in a run, none at all in one of twelve)
    const { yours, theirs } = runs('rec', HOUR);
    expect(theirs.setOvers + yours.setOvers).toBeGreaterThan(0);
    expect(theirs.setOverDrops + yours.setOverDrops).toBe(0);
  });
});
