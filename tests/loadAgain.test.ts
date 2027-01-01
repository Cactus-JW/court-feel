import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

/** the script in index.html that runs before the game's own files are asked for */
const script = /<script>([\s\S]*?)<\/script>/.exec(readFileSync(new URL('../index.html', import.meta.url), 'utf8'))?.[1] ?? '';

type Listener = (e: { target: unknown }) => void;
const GAME = { tagName: 'SCRIPT' };
const STYLES = { tagName: 'LINK', rel: 'stylesheet' };

/** one load of the page in a tab: `store` is the tab's session storage (null: the browser refuses it) */
function openPage(store: Map<string, string> | null) {
  const on: Record<string, Set<Listener>> = { error: new Set(), load: new Set(), DOMContentLoaded: new Set() };
  const page = { said: [] as string[], buttons: 0, waits: [] as number[], reloads: 0 };
  const element = (tag: string) => ({
    style: {},
    setAttribute() {},
    append() {},
    addEventListener() {
      if (tag === 'button') page.buttons++;
    },
    set textContent(t: string) {
      if (tag === 'p') page.said.push(t);
    },
  });
  const storage = () => {
    if (!store) throw new Error('storage is off');
    return store;
  };
  runInNewContext(script, {
    addEventListener: (type: string, f: Listener) => on[type].add(f),
    removeEventListener: (type: string, f: Listener) => on[type].delete(f),
    document: { body: { append() {} }, createElement: element },
    sessionStorage: {
      getItem: (k: string) => storage().get(k) ?? null,
      setItem: (k: string, v: string) => storage().set(k, v),
      removeItem: (k: string) => storage().delete(k),
    },
    location: { reload: () => page.reloads++ },
    setTimeout: (f: () => void, ms: number) => {
      page.waits.push(ms / 1000);
      f();
    },
  });
  const fire = (type: string, target: unknown = null) => [...on[type]].forEach((f) => f({ target }));
  return { page, fire };
}

describe("the page when the game's files do not load", () => {
  it('says so and loads again by itself, for the game and for its styles', () => {
    for (const file of [GAME, STYLES]) {
      const { page, fire } = openPage(new Map());
      fire('error', file);
      expect(page.said).toHaveLength(1);
      expect(page.reloads).toBe(1);
      expect(page.buttons).toBe(0);
    }
  });

  it('loads again once when both files are missing', () => {
    const { page, fire } = openPage(new Map());
    fire('error', GAME);
    fire('error', STYLES);
    expect(page.reloads).toBe(1);
  });

  it('keeps trying for the minute an update can take, then stops and leaves it to a RELOAD button', () => {
    const tab = new Map<string, string>();
    const waits: number[] = [];
    let last = openPage(tab);
    last.fire('error', GAME);
    while (last.page.reloads) {
      waits.push(...last.page.waits);
      expect(waits.length).toBeLessThan(20);
      last = openPage(tab);
      last.fire('error', GAME);
    }
    expect(waits.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(60);
    expect(last.page.buttons).toBe(1);
    // and RELOAD gets the whole minute again
    const after = openPage(tab);
    after.fire('error', GAME);
    expect(after.page.waits).toEqual([waits[0]]);
  });

  it('a page that loads forgets the tries, and is never reloaded for an error in the game', () => {
    const tab = new Map<string, string>();
    openPage(tab).fire('error', GAME);
    expect(tab.size).toBe(1);
    const { page, fire } = openPage(tab);
    fire('error', null); // an uncaught error in the game is the crash screen's
    fire('load');
    expect(tab.size).toBe(0);
    fire('error', GAME);
    expect(page.reloads).toBe(0);
  });

  it('never reloads by itself where it cannot count the tries', () => {
    const { page, fire } = openPage(null);
    fire('error', GAME);
    expect(page.reloads).toBe(0);
    expect(page.buttons).toBe(1);
  });
});
