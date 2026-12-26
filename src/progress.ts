import type { StrumDifficulty } from './game/session';
import { MODULES } from './course/modules';

interface Saved {
  stars: Record<string, number>;
  bestScore: Record<string, number>;
  settings: {
    lefty: boolean;
    strumDifficulty: StrumDifficulty;
    music: number;
    click: number;
    micId: string | null;
    /** Measured click-to-microphone delay in seconds, and the output latency it was measured with. */
    roundTrip: { total: number; output: number } | null;
  };
}

const KEY = 'emberstring.v1';

const fresh = (): Saved => ({
  stars: {},
  bestScore: {},
  settings: { lefty: false, strumDifficulty: 'Medium', music: 0.7, click: 0.7, micId: null, roundTrip: null },
});

function load(): Saved {
  const base = fresh();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!raw) return base;
    return {
      stars: { ...raw.stars },
      bestScore: { ...raw.bestScore },
      settings: {
        ...base.settings, ...raw.settings,
        strumDifficulty: ['Easy', 'Hard'].includes(raw.settings?.strumDifficulty) ? raw.settings.strumDifficulty : 'Medium',
      },
    };
  } catch {
    return base; // Storage blocked or damaged: play on without saved progress.
  }
}

export const saved = load();

/** Another tab has saved: without this, the next save here would undo it. */
export function readAgain() {
  const { settings, ...rest } = load();
  Object.assign(saved, rest);
  // The same object as before, because the open settings write to it.
  Object.assign(saved.settings, settings);
}

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    // Private browsing: progress simply lasts for this visit.
  }
}

export const isDone = (id: string) => id in saved.stars;

/** The first lesson still to do in a module, or the last one when all are done. */
export function nextLesson(module: number) {
  const { lessons } = MODULES[module]!;
  const i = lessons.findIndex((l) => !isDone(l.id));
  return i < 0 ? lessons.length - 1 : i;
}

/** The first module with something left to do, after the last one that was started. */
export function nextModule() {
  const started = MODULES.findLastIndex((m) => m.lessons.some((l) => isDone(l.id)));
  if (started < 0) return 0;
  const finished = MODULES[started]!.lessons.every((l) => isDone(l.id));
  return Math.min(MODULES.length - 1, started + (finished ? 1 : 0));
}

export function completeLesson(id: string, stars: number, score: number) {
  saved.stars[id] = Math.max(saved.stars[id] ?? 0, stars);
  saved.bestScore[id] = Math.max(saved.bestScore[id] ?? 0, score);
  save();
}

export function resetProgress() {
  saved.stars = {};
  saved.bestScore = {};
  save();
}
