import type { Harmony } from './chords';
import type { LyricLine } from './lyrics';
import type { TuneNote } from './melody';
import type { Rhythm } from './rhythm';
import { PRESETS, slotsPerBeat, stroke, unhurried, type Strumming } from './strumming';

/** A recording the player brought along, and everything worked out from it. */
export interface Song {
  id: string;
  title: string;
  added: number;
  videoId?: string;
  seconds: number;
  bpm: number;
  /** Seconds of every beat. */
  beats: number[];
  meter: 3 | 4;
  /** Index of the first beat that opens a bar. */
  downbeat: number;
  /** Chord sounding on every beat. Empty where nothing clear is playing. */
  chords: string[];
  tune: TuneNote[];
  /** How much of what sounds is the tune itself: near 1 for a single instrument, low for a band. */
  clarity: number;
  /** Fret of the capo, or null to let the app choose. */
  capo: number | null;
  /** One bar of strumming as it was heard, and the player's own choice. Songs from before version 2 have neither. */
  heardStrum?: Strumming;
  strum?: Strumming;
  /** The words, pasted by the player. */
  lyrics?: LyricLine[];
  /** Original timestamps before automatic vocal alignment. */
  originalLyrics?: LyricLine[];
  /** Which edition of the analysis made this. */
  version?: number;
  /** When it was listened to. Changes with every new analysis. */
  heardAt?: number;
}

/** Goes up when the analysis hears songs better than before, so that older ones can be heard again. */
export const ANALYSIS = 4;

/** Since version 2 only strumming is heard better. That can be heard again on the beats as they are, with everything the player corrected. */
export const lacksOnlyStrumming = (song: Song) => (song.version ?? 1) >= 2;

/** Brings a stored song as far as that goes without listening to it again. */
export function upToDate(song: Song): Song {
  if (!lacksOnlyStrumming(song)) return song;
  // Version 2 wrote slow patterns for a hand twice as fast, and version 4 knows more patterns for fast songs.
  const bar = song.heardStrum;
  const heardStrum = song.version === 2 && bar?.length === 4 * song.meter ? unhurried(bar) : bar;
  return { ...song, heardStrum, version: slotsPerBeat(song.bpm) === 4 ? ANALYSIS : Math.max(3, song.version!) };
}

/** A song with another analysis. Everything else in it is what the player chose and wrote, and stays. */
export function reheard(song: Song, { seconds, bpm, beats, meter, downbeat, chords, tune, clarity, heardStrum, version, heardAt }: Song): Song {
  return { ...(song.meter === meter ? song : setMeter(song, meter)), seconds, bpm, beats, meter, downbeat, chords, tune, clarity, heardStrum, version, heardAt };
}

/** The first stroke of a bar carries the new chord, so it is played even where the recording has none. */
const opened = (bar: Strumming): Strumming => stroke(0) + bar.slice(1);
export const heardStrumOf = (song: Song) => song.heardStrum && opened(song.heardStrum);
export const strumOf = (song: Song): Strumming => opened(song.strum ?? song.heardStrum ?? PRESETS[song.meter][0]!.bar);

export function makeSong(title: string, seconds: number, rhythm: Rhythm, harmony: Harmony, tune: TuneNote[], clarity: number, heardStrum: Strumming): Song {
  const chords = new Array<string>(rhythm.beats.length).fill('');
  for (const c of harmony.chords) chords.fill(c.name, c.beat, c.beat + c.beats);
  return {
    id: crypto.randomUUID(),
    title,
    added: Date.now(),
    seconds,
    bpm: rhythm.bpm,
    beats: rhythm.beats,
    meter: rhythm.meter,
    downbeat: rhythm.downbeat,
    chords,
    tune,
    clarity,
    capo: null,
    heardStrum,
    version: ANALYSIS,
    heardAt: Date.now(),
  };
}

/** Seconds at a beat position, also between beats and beyond both ends of the recording. */
export function timeAt(song: Song, position: number): number {
  const { beats } = song;
  const last = beats.length - 1;
  const step = 60 / song.bpm;
  if (position <= 0) return beats[0]! + position * step;
  if (position >= last) return beats[last]! + (position - last) * step;
  const i = Math.floor(position);
  return beats[i]! + (beats[i + 1]! - beats[i]!) * (position - i);
}

export interface Bar {
  /** Index of its first beat. Can lie just before the recording starts. */
  from: number;
  /** One chord name per beat. */
  chords: string[];
}

export function barsOf(song: Song): Bar[] {
  const bars: Bar[] = [];
  const first = song.downbeat > 0 ? song.downbeat - song.meter : 0;
  for (let from = first; from < song.beats.length; from += song.meter) {
    bars.push({ from, chords: Array.from({ length: song.meter }, (_, i) => song.chords[from + i] ?? '') });
  }
  return bars;
}

// --- corrections by the player ------------------------------------------------

const directed = (slots: boolean[]): Strumming => slots.map((on, k) => (on ? stroke(k) : '.')).join('');

/** Changes both the heard and the chosen strumming. */
function restrum(song: Song, change: (slots: boolean[]) => boolean[]): Pick<Song, 'heardStrum' | 'strum'> {
  const apply = (bar: Strumming) => directed(change([...bar].map((c) => c !== '.')));
  return { ...(song.heardStrum ? { heardStrum: apply(song.heardStrum) } : {}), ...(song.strum ? { strum: apply(song.strum) } : {}) };
}

/** Twice as many beats: for songs that were felt too slowly. */
export function doubleTempo(song: Song): Song {
  const beats: number[] = [];
  const chords: string[] = [];
  song.beats.forEach((b, i) => {
    beats.push(b, (b + (song.beats[i + 1] ?? b + 60 / song.bpm)) / 2);
    chords.push(song.chords[i]!, song.chords[i]!);
  });
  // The bar is now half as long.
  const strum = restrum(song, (s) => {
    const half = s.slice(0, s.length / 2);
    return s.length / song.meter > 2 ? half : half.flatMap((on) => [on, false]);
  });
  return { ...song, ...strum, bpm: song.bpm * 2, beats, chords, downbeat: (song.downbeat * 2) % song.meter };
}

export function halveTempo(song: Song): Song {
  // Keep the beats that open bars.
  const from = song.downbeat % 2;
  const keep = <T,>(list: T[]) => list.filter((_, i) => i % 2 === from);
  const strum = restrum(song, (s) => (s.length / song.meter > 2 ? [...s, ...s].filter((_, i) => i % 2 === 0) : [...s, ...s]));
  return { ...song, ...strum, bpm: song.bpm / 2, beats: keep(song.beats), chords: keep(song.chords), downbeat: Math.floor(song.downbeat / 2) % song.meter };
}

export const shiftBars = (song: Song): Song => ({
  ...song,
  ...restrum(song, (s) => s.map((_, k) => s[(k + s.length / song.meter) % s.length]!)),
  downbeat: (song.downbeat + 1) % song.meter,
});

export const setMeter = (song: Song, meter: 3 | 4): Song => ({
  ...song,
  // Leave out the last beat, or play it like the one before.
  ...restrum(song, (s) => {
    const beat = s.length / song.meter;
    return meter === 3 ? s.slice(0, 3 * beat) : [...s, ...s.slice(-beat)];
  }),
  meter,
  downbeat: song.downbeat % meter,
});

/** Puts another chord on some beats, or everywhere the old one was heard. */
export function changeChord(song: Song, from: number, count: number, name: string, everywhere = false): Song {
  const old = song.chords[from] ?? '';
  const chords = song.chords.map((c, i) => ((i >= from && i < from + count) || (everywhere && c === old) ? name : c));
  return { ...song, chords };
}
