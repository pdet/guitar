import { chordNote, type Chart, type ChartNote } from '../course/chart';
import { chordEffort } from '../course/shapes';
import { OPEN_MIDI, shiftChord, STRING_NUMBERS } from '../music';
import { barsOf, strumOf, timeAt, type Song } from './song';
import type { Strumming } from './strumming';

/** For chords: one strum per chord, one per beat, or the strumming pattern of the song. */
export type Level = 'easy' | 'medium' | 'full';
export type Part = 'chords' | 'melody';

export interface Section {
  /** Bars, counted from 0. `to` is not included. */
  from: number;
  to: number;
}

export interface Arrangement {
  chart: Chart;
  pulses: { beat: number; strong: boolean }[];
  capo: number;
  /** The stretch of the recording that belongs to it, in seconds. Can begin before 0. */
  start: number;
  end: number;
}

/** Highest note in first position: fret 4 on the thinnest string. */
const TOP = 68;
const BOTTOM = 40;
const THIN_FIRST = [...STRING_NUMBERS].reverse();
/** Seconds between two notes that a player of each level can manage. */
const CLOSEST: Record<Level, number> = { easy: 0.4, medium: 0.24, full: 0.15 };

/** The capo position that turns the song's chords into the easiest shapes. */
export function bestCapo(song: Song): number {
  let best = Infinity;
  let answer = 0;
  for (let capo = 0; capo <= 7; capo++) {
    let effort = capo * 0.025;
    let n = 0;
    for (const c of song.chords) {
      if (!c) continue;
      n++;
      effort += chordEffort(shiftChord(c, -capo)) / song.chords.length;
    }
    if (!n) return 0;
    if (effort < best - 1e-9) {
      best = effort;
      answer = capo;
    }
  }
  return answer;
}

export function arrange(song: Song, part: Part, level: Level, section?: Section): Arrangement {
  const bars = barsOf(song);
  const from = section?.from ?? 0;
  const to = Math.min(bars.length, section?.to ?? bars.length);
  const firstBeat = bars[from]!.from;
  const lastBeat = bars[to - 1]!.from + song.meter;
  const start = timeAt(song, firstBeat);
  const end = Math.min(timeAt(song, lastBeat), Math.max(song.seconds, start + 1));
  // Real beats are never perfectly even, so notes keep their real time.
  const place = (seconds: number) => ((seconds - start) * song.bpm) / 60;

  const pulses = Array.from({ length: lastBeat - firstBeat }, (_, i) => ({ beat: place(timeAt(song, firstBeat + i)), strong: i % song.meter === 0 }));
  const capo = part === 'chords' ? (song.capo ?? bestCapo(song)) : 0;
  const notes = part === 'chords' ? strums() : melody();
  return { chart: { notes, beats: place(end) }, pulses, capo, start, end };

  function strums(): ChartNote[] {
    const hits: { position: number; chord: string; up: boolean }[] = [];
    for (const bar of bars.slice(from, to)) {
      const strokes = strumOf(song);
      const pattern = level === 'full' ? [...strokes].flatMap((c, k): [number, boolean][] => (c === '.' ? [] : [[(k * song.meter) / strokes.length, c === 'u']])) : bar.chords.map((_, i): [number, boolean] => [i, false]);
      for (const [offset, up] of pattern) {
        const chord = bar.chords[Math.floor(offset)]!;
        const changes = offset > 0 && Number.isInteger(offset) && chord !== bar.chords[offset - 1];
        if (level === 'easy' && offset !== 0 && !changes) continue;
        const position = bar.from + offset;
        const at = timeAt(song, position);
        if (chord && at >= 0 && at < end - 0.1) hits.push({ position, chord, up });
      }
    }
    return hits.map((hit, i) => {
      const beat = place(timeAt(song, hit.position));
      const next = hits[i + 1] ? place(timeAt(song, hits[i + 1]!.position)) : place(end);
      return chordNote(i, beat, Math.min(song.meter, next - beat), shiftChord(hit.chord, -capo), { up: hit.up, capo });
    });
  }

  function melody(): ChartNote[] {
    // Grid per level: whole beats, half beats, everything that was heard.
    const grid = level === 'easy' ? 1 : level === 'medium' ? 0.5 : 0.25;
    const inside = song.tune.filter((n) => n.at >= start - 0.05 && n.at < end - 0.15);
    const shift = octaveShift(song);
    const kept: typeof inside = [];
    let slotTaken = -Infinity;
    for (const n of inside) {
      const position = beatAt(song, n.at);
      const slot = Math.round(position / grid);
      if (level !== 'full' && Math.abs(position / grid - slot) > 0.32) continue;
      const last = kept.at(-1);
      if (slot === slotTaken || (last && n.at - last.at < CLOSEST[level])) {
        // Of two notes fighting for one place, the longer one carries the tune.
        if (last && n.length * n.strength > last.length * last.strength * 1.3) kept[kept.length - 1] = n;
        continue;
      }
      slotTaken = slot;
      kept.push(n);
    }
    return kept.map((n, i) => {
      const beat = Math.max(0, place(n.at));
      const next = kept[i + 1] ? place(kept[i + 1]!.at) : place(end);
      const midi = fold(n.midi + shift);
      const string = THIN_FIRST.find((s) => OPEN_MIDI[s] <= midi)!;
      const fret = midi - OPEN_MIDI[string];
      return { id: i, beat, beats: Math.max(0.25, Math.min(next - beat, (n.length * song.bpm) / 60 + 0.25)), midi, string, fret, finger: fret };
    });
  }
}

/** A strumming pattern over one chord per bar, for practising it without a song. */
export function strumChart(bar: Strumming, meter: number, chords: string[]): Chart {
  const hits = chords.flatMap((chord, b) => [...bar].flatMap((c, k) => (c === '.' ? [] : [{ beat: b * meter + (k * meter) / bar.length, chord, up: c === 'u' }])));
  const beats = chords.length * meter;
  return { beats, notes: hits.map((hit, i) => chordNote(i, hit.beat, (hits[i + 1]?.beat ?? beats) - hit.beat, hit.chord, { up: hit.up })) };
}

const fold = (midi: number) => {
  while (midi > TOP) midi -= 12;
  while (midi < BOTTOM) midi += 12;
  return midi;
};

/** Moves the whole tune by octaves until most of it lies under the hand. */
function octaveShift(song: Song): number {
  let best = -1;
  let answer = 0;
  for (const shift of [0, 12, -12, 24, -24]) {
    const good = song.tune.filter((n) => n.midi + shift >= 50 && n.midi + shift <= TOP).length;
    if (good > best) {
      best = good;
      answer = shift;
    }
  }
  return answer;
}

/** The opposite of `timeAt`. */
export function beatAt(song: Song, seconds: number): number {
  const { beats } = song;
  const step = 60 / song.bpm;
  if (seconds <= beats[0]!) return (seconds - beats[0]!) / step;
  let low = 0;
  let high = beats.length - 1;
  if (seconds >= beats[high]!) return high + (seconds - beats[high]!) / step;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (beats[mid]! <= seconds) low = mid;
    else high = mid;
  }
  return low + (seconds - beats[low]!) / (beats[high]! - beats[low]!);
}
