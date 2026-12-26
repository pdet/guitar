import { expect, test, vi } from 'vitest';

test('flames earned in another tab survive a save in this one', async () => {
  const shelf = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => shelf.get(k) ?? null, setItem: (k: string, v: string) => void shelf.set(k, v) });
  const here = await import('../src/progress');
  vi.resetModules();
  const there = await import('../src/progress');

  const open = here.saved.settings; // as the settings dialog holds it
  there.completeLesson('open', 3, 900);
  here.readAgain(); // what the browser's storage event calls
  open.music = 0.3;
  here.save();

  const kept = JSON.parse(shelf.get('emberstring.v1')!);
  expect(kept.stars).toEqual({ open: 3 });
  expect(kept.settings.music).toBe(0.3);
  vi.unstubAllGlobals();
});
