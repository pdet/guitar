import { describe, expect, it } from 'vitest';
import { chordChanges, findChords } from '../src/import/chords';
import { arrange, strumChart } from '../src/import/arrange';
import { readSheet, timeLyrics } from '../src/import/lyrics';
import { FPS, KEYS, LOWEST_KEY, type Roll } from '../src/import/model';
import { findRhythm } from '../src/import/rhythm';
import { barsOf, changeChord, doubleTempo, halveTempo, makeSong, reheard, setMeter, shiftBars, strumOf, timeAt, upToDate, type Song } from '../src/import/song';
import { findStrumming, PRESETS } from '../src/import/strumming';

const TONES: Record<string, number[]> = { C: [48, 52, 55, 60], G: [43, 50, 55, 59], D: [50, 57, 62, 66], Em: [40, 47, 52, 55], A: [45, 52, 57, 61], Am: [45, 52, 57, 60], F: [41, 48, 53, 57], Dm: [50, 57, 62, 65] };

/** A song as the note model and the attack curve would show it: one chord per bar, struck where the pattern says. */
function record(bpm: number, meter: 3 | 4, chords: string[], bar: string, bars: number, up = 2.4, start = 0.8) {
  const spb = 60 / bpm;
  const seconds = start + bars * meter * spb + 1;
  const frames = Math.ceil(seconds * FPS);
  const sounding = new Float32Array(frames * KEYS);
  const curve = new Float32Array(frames);
  for (let b = 0; b < bars; b++) {
    const from = start + b * meter * spb;
    for (const midi of TONES[chords[b % chords.length]!]!) {
      for (let f = Math.round(from * FPS); f < (from + meter * spb) * FPS && f < frames; f++) sounding[f * KEYS + midi - LOWEST_KEY] = 0.6;
    }
    [...bar].forEach((c, k) => {
      if (c === '.') return;
      const f = Math.round((from + (k * meter * spb) / bar.length) * FPS);
      curve[f] = c === 'd' ? 3 : up;
    });
  }
  const roll: Roll = { frames, sounding, struck: new Float32Array(frames * KEYS) };
  return { roll, curve, seconds };
}

const songOf = (bpm: number, meter: 3 | 4, chords: string[], bar: string, bars = 32, up?: number): Song => {
  const { roll, curve, seconds } = record(bpm, meter, chords, bar, bars, up);
  const rhythm = findRhythm(curve, chordChanges(roll));
  return makeSong('Test', seconds, rhythm, findChords(roll, rhythm), [], 0.1, findStrumming(curve, rhythm));
};

describe('hearing a song', () => {
  it.each([
    // Off-beat strumming at 150 used to be heard as 100, two thirds of it.
    [150, 4, ['D', 'G', 'Em', 'A'], 'd.du.udu'],
    [148, 4, ['D', 'G', 'Em', 'A'], 'd..u..d.'],
    [120, 4, ['C', 'G', 'Am', 'F'], 'd.d.d.d.'],
    [132, 3, ['G', 'Em', 'C', 'D'], 'd.d.d.'],
    [80, 4, ['C', 'Am', 'F', 'G'], 'd...d.d...d.d.d.'],
  ] as const)('finds tempo, bars and chords at %i beats per minute in %i', (bpm, meter, chords, bar) => {
    const song = songOf(bpm, meter, [...chords], bar);
    expect(song.bpm / bpm).toBeCloseTo(1, 1);
    expect(song.meter).toBe(meter);
    const heard = barsOf(song).filter((b) => b.from >= 0).map((b) => b.chords);
    expect(heard.slice(2, 10).every((c) => new Set(c).size === 1)).toBe(true);
    const first = chords.indexOf(heard[2]![0]! as never);
    expect(heard.slice(2, 10).map((c) => c[0])).toEqual(Array.from({ length: 8 }, (_, i) => chords[(first + i) % 4]));
  });

  it('fills silent beats and nothing else, also in a bar that begins before the recording', () => {
    const heard = songOf(120, 4, ['C', 'G', 'Am', 'F'], 'd.d.d.d.');
    const song = { ...heard, downbeat: 1, chords: ['C', '', ...heard.chords.slice(2)] };
    const { from, chords } = barsOf(song)[0]!;
    expect([from, chords]).toEqual([-3, ['', '', '', 'C']]);
    expect(changeChord(song, from, 1, 'D', true).chords).toEqual(song.chords.map((c) => c || 'D'));
  });

  it('hears up-strokes that are much softer than the down-strokes', () => {
    for (const bar of ['d.d.d.du', 'd.d.dudu', 'd.dududu', 'd.d.d.d.']) expect(songOf(118, 4, ['G', 'C', 'Em', 'D'], bar, 32, 1.2).heardStrum).toBe(bar);
  });

  it('hears the strumming pattern', () => {
    expect(songOf(150, 4, ['D', 'G', 'Em', 'A'], 'd.du.udu').heardStrum).toBe('d.du.udu');
    expect(songOf(132, 3, ['G', 'Em', 'C', 'D'], 'd.d.d.').heardStrum).toBe('d.d.d.');
  });

  it.each([66, 84, 99, 104, 150])('hears down and up as they were played, also at %i beats per minute', (bpm) => {
    for (const meter of [3, 4] as const) {
      const beats = Array.from({ length: 30 * meter }, (_, i) => 0.8 + (i * 60) / bpm);
      const heard = (bar: string) => findStrumming(record(bpm, meter, ['G'], bar, 30).curve, { bpm, meter, downbeat: 0, beats });
      for (const { bar } of PRESETS[meter]) expect(heard(bar)).toBe(bar);
      // Only strokes between the half beats make the hand go twice as fast.
      if (bpm < 100) for (const bar of ['d.dud.dud.dud.du', 'd..ud.dud..ud.du']) expect(heard(bar.slice(0, 4 * meter))).toBe(bar.slice(0, 4 * meter));
    }
  });

  it('does not take a soft drum on the third beat for a stroke', () => {
    const bpm = 150;
    const { curve } = record(bpm, 4, ['G'], 'd.du.udu', 30);
    for (let b = 0; b < 30; b++) curve[Math.round((0.8 + ((b * 4 + 2) * 60) / bpm) * FPS)] = 1.3;
    const beats = Array.from({ length: 120 }, (_, i) => 0.8 + (i * 60) / bpm);
    expect(findStrumming(curve, { bpm, meter: 4, downbeat: 0, beats })).toBe('d.du.udu');
  });
});

describe('strumming', () => {
  const song = songOf(150, 4, ['D', 'G', 'Em', 'A'], 'd.du.udu');

  it('plays the pattern in every bar, down on the beat and up in between', () => {
    const { chart } = arrange({ ...song, capo: 0 }, 'chords', 'full', { from: 2, to: 4 });
    expect(chart.notes.map((n) => !!n.up)).toEqual([false, false, true, true, false, true, false, false, true, true, false, true]);
    const beats = chart.notes.slice(0, 6).map((n) => Math.round(2 * (n.beat - chart.notes[0]!.beat)) / 2);
    expect(beats).toEqual([0, 1, 1.5, 2.5, 3, 3.5]);
  });

  it('prefers the choice of the player', () => {
    expect(strumOf(song)).toBe('d.du.udu');
    expect(strumOf({ ...song, strum: 'd...d...' })).toBe('d...d...');
    expect(arrange({ ...song, strum: 'd...d...' }, 'chords', 'full', { from: 2, to: 4 }).chart.notes).toHaveLength(4);
  });

  it('works for songs saved before patterns existed', () => {
    const { heardStrum: _, version: __, ...old } = song;
    expect(arrange(old, 'chords', 'full').chart.notes.length).toBeGreaterThan(100);
  });

  it('rewrites the slow patterns of version 2 and leaves the corrections of the player alone', () => {
    const old = { ...song, bpm: 75, version: 2, heardStrum: 'd...d.d...d.d.d.', strum: 'd...d..ud.d.d.d.', chords: ['F#m', ...song.chords.slice(1)] };
    expect(upToDate(old)).toEqual({ ...old, version: 4, heardStrum: 'd.du.udu' });
    // Strokes between the half beats, or two slots per beat from the start: as before.
    for (const heardStrum of ['d.dud.dud.dud.du', 'd.d.d.d.']) expect(upToDate({ ...old, heardStrum })).toEqual({ ...old, version: 4, heardStrum });
    // Version 1 heard less, and version 4 hears fast songs better, so these are still offered to be heard again.
    expect(upToDate({ ...old, version: 1 }).version).toBe(1);
    for (const version of [2, 3]) expect(upToDate({ ...old, bpm: 150, version }).version).toBe(3);
  });

  it('keeps what the player chose and wrote when the song is heard again', () => {
    const lyrics = [{ text: 'made up line', at: 3 }];
    const mine = { ...song, title: 'Mine', capo: 2, strum: 'd...d...', lyrics };
    const heard = songOf(120, 4, ['C', 'G', 'Am', 'F'], 'd.d.d.d.');
    expect(reheard(mine, heard)).toEqual({ ...heard, id: song.id, title: 'Mine', added: song.added, capo: 2, strum: 'd...d...', lyrics });
    // The chosen strumming follows the new count, as it does when the player changes that.
    expect(reheard(mine, setMeter(heard, 3)).strum).toBe('d...d.');
    // Neither may the video and the original times of the lyrics get lost.
    expect(reheard({ ...mine, videoId: 'x', originalLyrics: lyrics }, heard)).toMatchObject({ videoId: 'x', originalLyrics: lyrics });
  });

  it('comes back to where it was after moving the bars all the way round', () => {
    for (const bar of ['d.du.udu', 'd..u..d.', 'd...d...']) {
      let s: Song = { ...song, heardStrum: bar, strum: bar };
      for (let i = 0; i < 4; i++) {
        s = shiftBars(s);
        expect(strumOf(s)[0]).toBe('d');
      }
      expect(strumOf(s)).toBe(bar);
      expect(s.heardStrum).toBe(bar);
    }
  });

  it('keeps its shape when beats and bars are corrected', () => {
    expect(halveTempo(song).heardStrum).toBe('d.du.udud.du.udu'.replace(/[du]/g, 'x').replace(/x|\./g, (c, i: number) => (c === '.' ? '.' : i % 2 ? 'u' : 'd')));
    expect(doubleTempo(halveTempo(song)).heardStrum).toBe('d.du.udu');
    expect(doubleTempo(song).heardStrum).toBe('d...d.d.');
    expect(setMeter(song, 3).heardStrum).toBe('d.du.u');
    expect(shiftBars(song).heardStrum).toHaveLength(8);
    for (const s of [halveTempo(song), doubleTempo(song), setMeter(song, 3), shiftBars(song)]) expect(strumOf(s).length % s.meter).toBe(0);
  });

  it('makes an exercise out of a pattern', () => {
    const chart = strumChart('d.du.udu', 4, ['G', 'D']);
    expect(chart.beats).toBe(8);
    expect(chart.notes.map((n) => n.chord).join(' ')).toBe('G G G G G G D D D D D D');
    expect(chart.notes.at(-1)).toMatchObject({ beat: 7.5, up: true });
  });
});

describe('lyrics', () => {
  const song = songOf(120, 4, ['D', 'G', 'Em', 'A'], 'd.d.d.d.', 24);
  const barStart = (n: number) => 0.8 + n * 2;

  it('reads a chord sheet', () => {
    const lines = readSheet('[Verse]\nD        G\nfirst made up line\n\nEm  A7/C#\nsecond line\n[Solo]\nD G');
    expect(lines.map((l) => l.text)).toEqual(['first made up line', 'second line', '']);
    expect(lines[0]!.chords).toEqual([{ name: 'D', column: 0 }, { name: 'G', column: 9 }]);
    expect(lines[1]!.chords.map((c) => c.name)).toEqual(['Em', 'A7/C#']);
  });

  it('does not take words for chords', () => {
    const lines = readSheet('A cab for Dad\nE agora\nAm I here');
    expect(lines.map((l) => l.text)).toEqual(['A cab for Dad', 'E agora', 'Am I here']);
    expect(lines.every((l) => !l.chords.length)).toBe(true);
  });

  it('reads chords in brackets between the words', () => {
    const [line] = readSheet('[D]one [G]two');
    expect(line).toMatchObject({ text: 'one two', chords: [{ name: 'D', column: 0 }, { name: 'G', column: 4 }] });
  });

  it('takes the times of an .lrc file, repeated lines too', () => {
    expect(timeLyrics('[ar:Nobody]\n[00:12.50]one\n[00:20.00][00:03.25]two', song)).toEqual([{ text: 'two', at: 3.25 }, { text: 'one', at: 12.5 }, { text: 'two', at: 20 }]);
  });

  it('lays a chord sheet along the recording, also in another key', () => {
    for (const [a, b, c, d] of [['D', 'G', 'Em', 'A'], ['C', 'F', 'Dm', 'G']] as const) {
      const lines = timeLyrics(`${a}      ${b}\nline one is here\n${c}     ${d}\nline two is here\n${a}      ${b}\nline three is here\n${c}     ${d}\nline four is here`, song);
      expect(lines).toHaveLength(4);
      const steps = lines.slice(1).map((l, i) => l.at! - lines[i]!.at!);
      for (const s of steps) expect(s).toBeCloseTo(4, 0);
      const off = (lines[0]!.at! - barStart(0)) / 8;
      expect(Math.abs(off - Math.round(off)) * 8).toBeLessThan(0.3);
    }
  });

  it('leaves plain words without times', () => {
    expect(timeLyrics('one\n\ntwo', song)).toEqual([{ text: 'one', at: null }, { text: 'two', at: null }]);
  });
});

it('knows the time of every beat, also outside the recording', () => {
  const song = songOf(120, 4, ['D', 'G', 'Em', 'A'], 'd.d.d.d.');
  expect(timeAt(song, 1.5)).toBeCloseTo((song.beats[1]! + song.beats[2]!) / 2, 6);
  expect(timeAt(song, -2)).toBeLessThan(song.beats[0]!);
  expect(timeAt(song, song.beats.length + 3)).toBeGreaterThan(song.beats.at(-1)!);
});
