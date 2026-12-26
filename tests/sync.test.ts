import { afterEach, describe, expect, it, vi } from 'vitest';
import { alignImport } from '../src/import/sync';

const original = [{ text: 'Test one', at: 2 }, { text: 'Test two', at: 5 }];
const aligned = original.map((l) => ({ ...l, at: l.at + 1 }));
const file = new Blob(['fixture']);

describe('automatic lyric alignment on import', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function setup(reply: object) {
    const terminate = vi.fn();
    vi.stubGlobal('OfflineAudioContext', class {
      async decodeAudioData() {
        return { numberOfChannels: 1, getChannelData: () => new Float32Array(16) };
      }
    });
    vi.stubGlobal('Worker', class {
      terminate = terminate;
      onmessage!: (message: { data: object }) => void;
      postMessage() {
        this.onmessage({ data: { progress: 0.5 } });
        this.onmessage({ data: reply });
      }
    });
    vi.stubGlobal('location', { href: 'http://localhost:4173/' });
    return terminate;
  }

  it('uses the matched timestamps and keeps an undo copy', async () => {
    const stopped = setup({ lines: aligned });
    const progress = vi.fn();
    expect(await alignImport(file, original, new AbortController().signal, progress))
      .toEqual({ lyrics: aligned, originalLyrics: original });
    expect(progress.mock.calls).toEqual([[0], [0.5]]);
    expect(stopped).toHaveBeenCalledOnce();
  });

  it.each([{ lines: null }, { error: 'model unavailable' }])('keeps supplied times on %o', async (reply) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const stopped = setup(reply);
    expect(await alignImport(file, original, new AbortController().signal, vi.fn())).toEqual({ lyrics: original });
    expect(stopped).toHaveBeenCalledOnce();
  });

  it('ignores a late result when the player skips the sync', async () => {
    const stopped = setup({ lines: aligned });
    const controller = new AbortController();
    const result = await alignImport(file, original, controller.signal, (part) => {
      if (part > 0) controller.abort();
    });
    expect(result).toEqual({ lyrics: original });
    expect(stopped).toHaveBeenCalledOnce();
  });
});
