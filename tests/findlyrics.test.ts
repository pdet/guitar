import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { guessNames, lookUp, syncedLyrics, type LookupError } from '../src/import/findlyrics';
import { applyTaps, readSheet } from '../src/import/lyrics';
import { clock } from '../src/ui/findlyrics';

describe('title and artist from a file name', () => {
  it.each([
    ['Some Band - Paper Boat', 'Paper Boat', 'Some Band'],
    ['Some Band - Paper Boat (Official Video) [aB3_xY9-kLm]', 'Paper Boat', 'Some Band'],
    ['Some Band - Paper Boat (Official Music Video)-aB3xY9zkLmQ', 'Paper Boat', 'Some Band'],
    ['Some Band – Paper Boat | Official Lyric Video HD', 'Paper Boat', 'Some Band'],
    ['Some Band - Paper Boat - 2011 Remaster', 'Paper Boat', 'Some Band'],
    ['Some Band - First Album - 03 - Paper Boat', 'Paper Boat', 'Some Band'],
    ['somesite.com - Some Band - Paper Boat 320kbps', 'Paper Boat', 'Some Band'],
    ['Some Band - Paper Boat (Live (at Home)) lyrics', 'Paper Boat', 'Some Band'],
    ['Some Band - Paper Boat (Official Vid', 'Paper Boat', 'Some Band'],
    ['www.somesite.com - Some Band - Paper Boat 720p', 'Paper Boat', 'Some Band'],
    ['01 Some Band - Paper Boat', 'Paper Boat', 'Some Band'],
    ['Some Band - 03 Paper Boat', 'Paper Boat', 'Some Band'],
    ['03 Paper Boat', 'Paper Boat', ''],
    ['99 Boats', '99 Boats', ''],
    ['Paper-Boat Self-Destruction', 'Paper-Boat Self-Destruction', ''],
    ['Some Band - 1999', '1999', 'Some Band'],
    ['Hdden Lyrics of Hope', 'Hdden Lyrics of Hope', ''],
    ['(Paper Boat)', '(Paper Boat)', ''],
    ['', '', ''],
  ])('%s', (name, title, artist) => expect(guessNames(name)).toEqual({ title, artist }));
});

describe('looking lyrics up', () => {
  const record = (more: object) => ({ trackName: 'Paper Boat', artistName: 'Some Band', duration: 200, instrumental: false, plainLyrics: 'la la\nlo lo', syncedLyrics: null, ...more });
  const site = vi.fn<typeof fetch>();
  const answer = (body: unknown, init?: ResponseInit) => site.mockResolvedValueOnce(new Response(typeof body === 'string' ? body : JSON.stringify(body), init));
  const problem = () => lookUp('Paper Boat', '', 200).then(() => 'none', (e: LookupError) => e.problem);
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.stubGlobal('fetch', site);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    site.mockReset();
  });

  it('sends the title and the artist and nothing else about the song', async () => {
    answer([record({})]);
    await lookUp('Paper & Boat', 'Some Band', 200);
    expect(site.mock.calls[0]![0]).toBe('https://lrclib.net/api/search?track_name=Paper+%26+Boat&artist_name=Some+Band');
    expect(site.mock.calls[0]![1]).toMatchObject({ headers: { 'Lrclib-Client': expect.any(String) }, credentials: 'omit', referrerPolicy: 'no-referrer', signal: expect.any(AbortSignal) });
  });

  it('puts versions as long as the recording first, those with times before the others', async () => {
    const synced = '[00:01.00] la la\n[00:05.00] lo lo\n[00:09.00] ';
    answer([record({ duration: 260 }), record({ duration: 201 }), record({ duration: 197, syncedLyrics: synced }), record({ duration: 197, syncedLyrics: synced, albumName: 'Again' }), record({ duration: 'long', plainLyrics: 'le le' }), record({ duration: 1e6, plainLyrics: 'li li' })]);
    const found = await lookUp('Paper Boat', '', 200);
    expect(found.map((f) => [f.seconds, f.timed])).toEqual([[197, true], [201, false], [260, false], [0, false], [0, false]]);
    expect(found[0]!.words).toBe(synced.trim());
  });

  it('only auto-selects timed lines for the right artist, title and duration', async () => {
    const synced = '[00:01.00] Test one\n[00:04.25] Test two';
    answer([record({ syncedLyrics: synced, duration: 202 }), record({ syncedLyrics: '[00:01] Wrong', artistName: 'Another Band' })]);
    expect(await syncedLyrics('Some Band - Paper Boat (Official Video)', 200)).toEqual([
      { text: 'Test one', at: 1 }, { text: 'Test two', at: 4.25 },
    ]);
    answer([record({ syncedLyrics: synced, duration: 207 }), record({ syncedLyrics: synced, trackName: 'Paper Boat Remix' }), record({})]);
    expect(await syncedLyrics('Some Band - Paper Boat', 200)).toBeUndefined();
  });

  it('skips ambiguous versions and unavailable searches without failing the import', async () => {
    const syncedLyricsText = '[00:01] Test line';
    answer([record({ syncedLyrics: syncedLyricsText }), record({ syncedLyrics: '[00:02] Different line', artistName: 'Another Band' })]);
    expect(await syncedLyrics('Paper Boat', 200)).toBeUndefined();
    site.mockRejectedValueOnce(new TypeError('offline'));
    expect(await syncedLyrics('Some Band - Paper Boat', 200)).toBeUndefined();
  });

  it('takes the plain words when the times are broken', async () => {
    answer([record({ syncedLyrics: 'no times in here' })]);
    expect(await lookUp('Paper Boat', '', 200)).toMatchObject([{ timed: false, words: 'la la\nlo lo' }]);
  });

  it('says what went wrong', async () => {
    answer([]);
    expect(await problem()).toBe('nothing');
    answer([record({ plainLyrics: null })]);
    expect(await problem()).toBe('nothing');
    answer([record({ plainLyrics: null, instrumental: true })]);
    expect(await problem()).toBe('instrumental');
    for (const odd of ['<html>', '', 'null', '{"trackName":"x"}', '[1,null,{}]']) {
      answer(odd);
      expect(await problem(), odd).toBe('strange');
    }
    answer([record({ plainLyrics: 'x'.repeat(1e6) })]);
    expect(await problem()).toBe('nothing');
    answer('Oops', { status: 500 });
    expect(await problem()).toBe('silent');
    site.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await problem()).toBe('silent');
    vi.stubGlobal('navigator', { onLine: false });
    expect(await problem()).toBe('offline');
  });

  it('leaves the site alone for as long as it asks', async () => {
    answer('', { status: 429, headers: { 'Retry-After': '30' } });
    expect(await problem()).toBe('busy');
    vi.setSystemTime(Date.now() + 29_000);
    expect(await problem()).toBe('busy');
    expect(site).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + 2000);
    answer('', { status: 503 });
    expect(await problem()).toBe('busy');
    vi.setSystemTime(Date.now() + 59_000);
    expect(await problem()).toBe('busy');
    expect(site).toHaveBeenCalledTimes(2);
    vi.setSystemTime(Date.now() + 2000);
    answer([record({})]);
    expect(await problem()).toBe('none');
  });

  it('is not held up by an entry made of brackets', () => {
    const start = performance.now();
    expect(readSheet('['.repeat(100_000))).toHaveLength(1);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('writes lengths as minutes and seconds', () => expect([0, 59.4, 59.6, 185].map(clock)).toEqual(['0:00', '0:59', '1:00', '3:05']));
});

describe('tapping lines in time', () => {
  it('moves the lines after the last tap along with it', () => {
    const lines = [{ text: 'la', at: 10 }, { text: '', at: 14 }, { text: 'lo', at: 15 }, { text: '', at: 20 }, { text: 'le', at: 40 }, { text: 'li', at: 95 }];
    expect(applyTaps(lines, [16], 100)).toEqual([{ text: 'la', at: 16 }, { text: '', at: 20 }, { text: 'lo', at: 21 }, { text: '', at: 26 }, { text: 'le', at: 46 }, { text: 'li', at: 100 }]);
    expect(applyTaps(lines, [16, 23], 100).map((l) => l.at)).toEqual([16, 23, 28, 48, 100]);
  });

  it('spreads lines that never had a time at the usual distance', () => {
    const lines = ['la', 'lo', 'le', 'li'].map((text) => ({ text, at: null }));
    expect(applyTaps(lines, [5, 11], 100).map((l) => l.at)).toEqual([5, 11, 17, 23]);
  });
});
