import { pinchMatches, type PitchFrame, type Pluck, pluckHeard, pluckMatches, type Strum, strumHeard, strumMatches, struckAgain, struckAnew, turned, wrongNote } from '../audio/detector';
import type { Chart, ChartNote } from '../course/chart';
import { OPEN_MIDI } from '../music';

export type Grade = 'perfect' | 'good' | 'ok';

export interface SessionNote extends ChartNote {
  /** unheard: the detector could not listen when it was due, so nobody knows. */
  state: 'pending' | 'hit' | 'missed' | 'unheard';
  grade?: Grade;
  /** Seconds early (negative) or late (positive). */
  delta?: number;
  wrongTries: number;
}

export interface SessionEvents {
  hit(note: SessionNote): void;
  /**
   * `off`: the right stroke was played, but this many seconds too early (negative) or too late.
   * A very late one is only heard after the miss, which is then reported once more.
   */
  miss(note: SessionNote, off?: number): void;
  /** A clearly different note was played instead of `note`. In beat mode the note is then missed. */
  wrong(note: SessionNote, heard: number | string): void;
  finish(): void;
  /**
   * Plucks keep arriving `seconds` off: the sound delay was wrong and is now corrected.
   * Leave this out when the delay is known exactly, to keep the timing strict.
   */
  aligned?(seconds: number): void;
}

export interface SessionResult {
  /** Without the unheard ones, which count neither for nor against the player. */
  total: number;
  unheard: number;
  /** False when so much went unheard that the rest says little about the player. */
  rated: boolean;
  hits: number;
  /** 0..1. In wait mode, notes found first try; in beat mode, notes hit in time. */
  accuracy: number;
  score: number;
  bestStreak: number;
  stars: 0 | 1 | 2 | 3;
  /** Median timing error in seconds, beat mode only. */
  tendency: number | null;
}

const WINDOW: [Grade, number][] = [
  ['perfect', 0.07],
  ['good', 0.13],
  ['ok', 0.2],
];
/** Beginners get a wide window, as long as it cannot reach into the next note. */
const WIDEST = 0.32;
const NARROWEST = 0.2;
export type StrumDifficulty = 'Easy' | 'Medium' | 'Hard';
const STRUM_SCALE: Record<StrumDifficulty, number> = { Easy: 1.25, Medium: 1, Hard: 0.6 };
/** Consistent offsets above this are the sound path, not the player. */
const ALIGN_FROM = 0.09;
/** Extra time before calling a miss: the detector reports up to this long after a pluck. */
const REPORT_DELAY = 0.17;
const CHORD_REPORT_DELAY = 0.25;
/** The detector tells how far it is only now and then, so on any computer it seems up to this much behind. */
const STEP = 0.06;
/** Longer than this without listening, and strokes may have been lost ... */
const GAP = 0.1;
/** ... just before and after it as well. */
const BLUR = 0.2;
/** After the last note: how long to wait for a detector that has gone silent. */
const PATIENCE = 3;
/** A run with a larger share of unheard notes is not rated. */
const UNHEARD = 0.25;
/** Wait mode: how far ahead of the line a faint or unplucked note already counts. */
const EARLIEST_BEATS = 2.1;
/** ... and how many seconds after the last one it can be a stroke of its own on a string that already rings. */
const SAME_STROKE = 0.3;
/** Beat mode: an up-stroke this close (seconds) to its time, right after a stroke that counted, was hardly anything else. */
const SWING = 0.1;
const POINTS: Record<Grade, number> = { perfect: 100, good: 75, ok: 50 };

const middle = (list: number[]) => [...list].sort((a, b) => a - b)[list.length >> 1]!;
const mean = (list: number[]) => list.reduce((a, v) => a + v, 0) / list.length;

/** Played without plucking: these are recognised by the pitch changing, not by an attack. */
const legato = (n: ChartNote) => n.technique !== undefined && n.technique !== 'harmonic';

export const starsFor = (accuracy: number): 0 | 1 | 2 | 3 =>
  accuracy >= 0.9 ? 3 : accuracy >= 0.7 ? 2 : accuracy >= 0.4 ? 1 : 0;

/** Tracks one run through a chart. Knows nothing about audio devices or graphics. */
export class Session {
  readonly notes: SessionNote[];
  /** Chart position in beats. Negative during the count-in. */
  beat: number;
  score = 0;
  streak = 0;
  bestStreak = 0;
  finished = false;
  /**
   * How far the detector has listened, on the clock of `pluck`. No note is missed before that.
   * Infinity: nobody listens, so there is nothing to wait for.
   */
  heard = Infinity;

  /** The present, and when the detector last said something, both on that clock too. */
  private now = -Infinity;
  private heardAt = -Infinity;
  /** Beat mode: notes that may have been played while nobody listened. */
  private readonly unsure = new Set<number>();
  /** Wait mode: the audio clock, now and when the last note was credited. */
  private clock = 0;
  private creditedAt = 0;
  private readonly secondsPerBeat: number;
  /** Plucks and strums that counted for a note. */
  readonly used = new Set<number>();
  private readonly limits: number[];
  /** Nothing but strums. */
  private readonly strummed: boolean;
  /** For a note whose string still rings with that very note from a strum: all notes of that strum. */
  private readonly ringing: (number[] | null)[];
  /** Beat mode: other notes heard while a note was due. */
  private readonly suspects = new Map<number, number | string>();
  private readonly played: { id: number; fits: (n: ChartNote) => boolean; seconds: number }[] = [];
  /** Beat mode: right strokes that came too far off to count, in seconds. */
  private readonly strays = new Map<number, number>();
  private held = { midi: -1, count: 0 };
  private readonly frames: PitchFrame[] = [];
  private shift = 0;
  private rushTo = -Infinity;
  private lastHit: { midi: number; pluckTime: number } | null = null;
  /** Wait mode: when the chord that is due was last heard, credited or not. */
  private lastStroke = -Infinity;

  constructor(
    readonly chart: Chart,
    readonly mode: 'wait' | 'beat',
    readonly bpm: number,
    private readonly events: SessionEvents,
    /** Plays itself: used by "listen first". */
    readonly auto = false,
    difficulty: StrumDifficulty = 'Medium',
  ) {
    this.notes = chart.notes.map((n) => ({ ...n, state: 'pending', wrongTries: 0 }));
    this.strummed = this.notes.every((n) => n.tones);
    this.secondsPerBeat = 60 / bpm;
    this.beat = mode === 'wait' && !auto ? -2 : -4;
    this.limits = this.notes.map((n, i) => {
      const gaps = [this.notes[i - 1], this.notes[i + 1]].flatMap((o) => (o ? [Math.abs(o.beat - n.beat)] : []));
      const room = 0.42 * Math.min(4, ...gaps) * this.secondsPerBeat;
      const normal = Math.max(NARROWEST, Math.min(WIDEST, room));
      return n.tones && mode === 'beat' ? normal * STRUM_SCALE[difficulty] : normal;
    });
    this.ringing = this.notes.map((n, i) => {
      if (n.shape || n.technique) return null;
      const touched = this.notes.slice(0, i).findLast((o) => (o.shape ?? [o]).some((q) => q.string === n.string));
      if (!touched?.tones || !touched.shape!.some((q) => q.string === n.string && q.fret === n.fret)) return null;
      const capo = n.midi - OPEN_MIDI[n.string] - n.fret;
      return touched.shape!.map((q) => OPEN_MIDI[q.string] + q.fret + capo);
    });
  }

  private fits(p: Pluck, n: ChartNote) {
    if (n.together) return pinchMatches(p, n.together);
    const chord = this.ringing[n.id];
    return chord ? struckAgain(p, n.midi, chord, this.mode === 'wait') : pluckMatches(p, n.midi);
  }

  get multiplier() {
    return 1 + Math.min(3, Math.floor(this.streak / 6));
  }

  get target(): SessionNote | undefined {
    return this.notes.find((n) => n.state === 'pending');
  }

  /** The notes still to play. One that is over may stay pending until the detector has listened that far. */
  get ahead(): SessionNote[] {
    return this.notes.filter((n) => n.state === 'pending' && this.now <= this.deadline(n));
  }

  /** When a note counts as missed, on the clock of `pluck`. */
  private deadline(note: SessionNote) {
    return note.beat * this.secondsPerBeat + this.limits[note.id]! + (note.tones ? CHORD_REPORT_DELAY : REPORT_DELAY);
  }

  /** Beat mode: move to `seconds` after beat 0, as heard by the player. */
  seek(seconds: number, latency: number) {
    this.beat = seconds / this.secondsPerBeat;
    this.now = seconds - latency;
    if (this.auto) for (const note of this.notes) if (note.state === 'pending' && seconds >= note.beat * this.secondsPerBeat) this.register(note, 'perfect', 0);
    this.settle();
    if (this.beat < this.chart.beats + 0.5) return;
    if (this.heard < Infinity && this.now - this.heardAt > PATIENCE) for (const n of this.notes) if (n.state === 'pending') n.state = 'unheard';
    if (!this.target) this.end();
  }

  /** Calls the misses, as far as the detector has listened. */
  private settle() {
    for (const note of this.notes) {
      if (note.state !== 'pending') continue;
      const deadline = this.deadline(note);
      if (this.now <= deadline || this.heard < deadline + this.shift - STEP) continue;
      if (this.unsure.has(note.id)) {
        note.state = 'unheard';
        continue;
      }
      note.state = 'missed';
      this.streak = 0;
      const instead = this.suspects.get(note.id);
      if (instead === undefined) this.events.miss(note, this.strays.get(note.id));
      else this.events.wrong(note, instead);
    }
  }

  /** Notes around a stretch that was passed over are no longer missed for sure. */
  private heardTo(seconds: number) {
    if (seconds - this.heard > GAP) {
      for (const n of this.notes) {
        const due = n.beat * this.secondsPerBeat + this.shift;
        const limit = this.limits[n.id]! + BLUR;
        if (due + limit > this.heard && due - limit < seconds) this.unsure.add(n.id);
      }
    }
    this.heard = seconds;
    this.heardAt = this.now;
    this.settle();
  }

  /** Wait mode: roll forward, but stop at the next unplayed note. `clock` is the one of `Pluck.time`. */
  advance(dt: number, clock = 0) {
    this.clock = clock;
    const target = this.target;
    const rush = this.beat < this.rushTo ? 5 : 1;
    const next = this.beat + (dt / this.secondsPerBeat) * rush;
    this.beat = target ? Math.min(next, target.beat) : next;
    const last = this.notes.at(-1);
    if (!target && last && this.beat >= last.beat + 1.5) this.end();
  }

  /** A string is sounding this note now. Only matters for notes that are not plucked. `late`: seconds to take off `time`. */
  sounding(midi: number, time: number, late = 0) {
    const same = this.held.midi === midi ? this.held.count + 1 : 1;
    this.held = { midi, count: same };
    if (same < 2 || this.finished || this.auto) return;
    if (this.mode === 'wait') {
      const target = this.target;
      if (!target || !legato(target) || target.midi !== midi || target.beat - this.beat > EARLIEST_BEATS) return;
      this.rushTo = target.beat;
      this.lastHit = { midi, pluckTime: time };
      this.register(target, target.wrongTries ? 'ok' : 'perfect', null);
      return;
    }
    const at = time - late - this.shift;
    const note = this.notes.find((n) => n.state === 'pending' && legato(n) && n.midi === midi && Math.abs(at - n.beat * this.secondsPerBeat) <= this.limits[n.id]!);
    // The note it starts from comes first.
    if (!note || this.notes[note.id - 1]?.state === 'pending') return;
    const delta = at - note.beat * this.secondsPerBeat;
    this.register(note, WINDOW.find(([, w]) => Math.abs(delta) <= w)?.[0] ?? 'ok', delta);
  }

  /** The detector has reported everything up to this frame. `late`: seconds to take off frame times. */
  listen(frame: PitchFrame, late: number) {
    this.frames.push(frame);
    if (this.frames.length > 24) this.frames.shift();
    if (this.finished || this.auto) return;
    this.turn(frame, late);
    this.heardTo(frame.time - late);
  }

  /** Hammer-ons and the like while other strings ring: one string goes from one note to the next. */
  private turn(frame: PitchFrame, late: number) {
    const wanted = this.mode === 'wait' ? [this.target] : this.notes.filter((n) => n.state === 'pending' && legato(n) && Math.abs(frame.time - late - this.shift - n.beat * this.secondsPerBeat) <= this.limits[n.id]! + 0.1);
    for (const note of wanted) {
      const from = note && this.notes[note.id - 1];
      if (!note || !legato(note) || !from || from.state === 'pending') continue;
      const time = turned(this.frames, from.midi, note.midi);
      if (time === null) continue;
      if (this.mode === 'wait') {
        if (note.beat - this.beat > EARLIEST_BEATS) return;
        this.rushTo = note.beat;
        this.lastHit = { midi: note.midi, pluckTime: time };
        this.register(note, note.wrongTries ? 'ok' : 'perfect', null);
        return;
      }
      const delta = time - late - this.shift - note.beat * this.secondsPerBeat;
      if (Math.abs(delta) > this.limits[note.id]!) continue;
      this.register(note, WINDOW.find(([, w]) => Math.abs(delta) <= w)?.[0] ?? 'ok', delta);
      return;
    }
  }

  /** A whole strum, for notes that are chords. */
  strum(s: Strum, seconds: number) {
    if (this.finished || this.auto) return;
    if (this.mode === 'beat' && s.final && this.strummed) this.checkAlignment({ id: s.id, fits: (n) => strumMatches(s, n.tones!), seconds: seconds - this.shift });
    if (this.used.has(s.id)) return;
    if (this.mode === 'wait') {
      const target = this.target;
      if (!target?.tones || (s.faint && target.beat - this.beat > EARLIEST_BEATS)) return;
      // A slow strum sounds like several attacks, each close behind the one before.
      const right = strumMatches(s, target.tones);
      const credited = this.lastHit?.pluckTime ?? -Infinity;
      const close = s.time - Math.max(credited, this.lastStroke) < 0.16;
      if (right) this.lastStroke = Math.max(this.lastStroke, s.time);
      if (s.time - credited < 0.3 && (!right || close)) return;
      // A chord that rings on: only one or two of its notes swell now and then, never many at once.
      if (s.faint && s.faint.length < 5 && this.lastHit?.midi === target.midi) return;
      if (right) {
        this.used.add(s.id);
        this.rushTo = target.beat;
        this.lastHit = { midi: target.midi, pluckTime: s.time };
        this.register(target, target.wrongTries ? 'ok' : 'perfect', null);
      } else if (s.final && target.beat - this.beat <= 1 && this.answers(s.time)) {
        const heard = strumHeard(s);
        // Say nothing about a chord that rings on, or about a single string brushed by accident.
        if (heard === null) return;
        target.wrongTries++;
        this.streak = 0;
        this.events.wrong(target, heard);
      }
      return;
    }
    const at = seconds - this.shift;
    const distance = (n: SessionNote) => Math.abs(at - n.beat * this.secondsPerBeat);
    const around = this.notes.filter((n) => n.tones && distance(n) <= this.limits[n.id]!).sort((a, b) => distance(a) - distance(b));
    const near = around.filter((n) => n.state === 'pending');
    // An up-stroke brushes a few strings of a chord that rings. In the swing of a pattern, little proof is enough.
    const best = near.find((n) => strumMatches(s, n.tones!, n.up && distance(n) < SWING && this.notes[n.id - 1]?.state === 'hit'));
    // One stroke heard twice must not also earn the stroke next to it.
    if (best && around[0]!.state === 'hit' && distance(best) > distance(around[0]!) + 0.05) return;
    if (best) {
      this.used.add(s.id);
      const delta = at - best.beat * this.secondsPerBeat;
      this.register(best, WINDOW.find(([, w]) => Math.abs(delta) <= w)?.[0] ?? 'ok', delta);
    } else if (s.final) {
      this.stray(at, (n) => n.tones !== undefined && strumMatches(s, n.tones));
      const heard = strumHeard(s);
      if (!near[0] || heard === null) return;
      near[0].wrongTries++;
      this.suspects.set(near[0].id, heard);
    }
  }

  /** A stroke that did not count was meant for the nearest note it is right for. */
  private stray(at: number, fits: (n: SessionNote) => boolean) {
    let off = Math.min(0.7, this.secondsPerBeat * 0.8);
    let meant: SessionNote | undefined;
    for (const n of this.notes) {
      const away = at - n.beat * this.secondsPerBeat;
      if (Math.abs(away) < Math.abs(off) && fits(n)) [meant, off] = [n, away];
    }
    if (!meant || Math.abs(off) <= this.limits[meant.id]!) return;
    if (meant.state === 'pending') this.strays.set(meant.id, off);
    else if (meant.state === 'missed') this.events.miss(meant, off);
  }

  /** `seconds` is when the pluck happened, on the same clock as `seek`. */
  pluck(p: Pluck, seconds: number) {
    if (this.finished || this.auto) return;
    if (this.mode === 'wait') this.pluckWaiting(p);
    else {
      this.pluckInTime(p, seconds - this.shift);
      // A light stroke that names no note says nothing about the delay.
      if (p.final && !this.strummed && p.faint?.length !== 0) this.checkAlignment({ id: p.id, fits: (n) => !n.tones && this.fits(p, n), seconds: seconds - this.shift });
    }
  }

  /**
   * With an unknown sound delay (Bluetooth, mostly) every pluck lands late by the same amount.
   * When the right notes keep arriving consistently off, move the ruler instead of blaming the player.
   */
  private checkAlignment(stroke: (typeof this.played)[number]) {
    if (!this.events.aligned) return;
    this.played.push(stroke);
    const delay = this.strummed ? this.strumDelay() : this.noteDelay();
    if (delay === null || Math.abs(delay) < ALIGN_FROM) return;

    this.shift += delay;
    const strokes = this.played.splice(0).map((s) => ({ ...s, seconds: s.seconds - delay }));
    // Give back notes that were only missed because of the wrong delay.
    for (const note of this.notes) {
      if (note.state === 'hit') continue;
      const due = note.beat * this.secondsPerBeat;
      const match = strokes.find((s) => !this.used.has(s.id) && Math.abs(s.seconds - due) <= this.limits[note.id]! && s.fits(note));
      if (!match) continue;
      this.used.add(match.id);
      this.register(note, 'good', match.seconds - due);
    }
    this.events.aligned(delay);
  }

  private noteDelay(): number | null {
    const offsets: number[] = [];
    for (const { fits, seconds } of this.played.slice(-7)) {
      let nearest = Infinity;
      for (const n of this.notes) {
        const off = seconds - n.beat * this.secondsPerBeat;
        if (Math.abs(off) < Math.min(0.6, Math.abs(nearest)) && fits(n)) nearest = off;
      }
      if (nearest !== Infinity) offsets.push(nearest);
    }
    if (offsets.length < 6) return null;
    offsets.sort((a, b) => a - b);
    const steady = offsets[offsets.length - 2]! - offsets[1]! < 0.1;
    return steady ? offsets[offsets.length >> 1]! : null;
  }

  /**
   * One strum sounds like the next, so only their rhythm can tell which was which. An even rhythm
   * fits more than one delay: then the smallest is right, and strokes that come early are the player's.
   */
  private strumDelay(): number | null {
    const offsets = this.played.slice(-8).map(({ fits, seconds }) =>
      this.notes.flatMap((n) => {
        const off = seconds - n.beat * this.secondsPerBeat;
        return off > -NARROWEST && off < 0.6 && fits(n) ? [off] : [];
      }),
    );
    let best: number[] = [];
    for (const d of offsets.flat()) {
      const same = offsets.flatMap((list) => list.find((o) => Math.abs(o - d) < 0.06) ?? []);
      if (same.length >= 7 && (!best.length || Math.abs(middle(same)) < Math.abs(middle(best)))) best = same;
    }
    // Who drags falls behind more and more. A sound path is always as late.
    const drift = mean(best.slice(-3)) - mean(best.slice(0, 3));
    return best.length && middle(best) > 0 && drift < 0.03 ? middle(best) : null;
  }

  private pluckWaiting(p: Pluck) {
    if (this.used.has(p.id)) return;
    const target = this.target;
    if (!target || target.tones) return;
    const away = target.beat - this.beat;
    // Playing a note as soon as it is asked for is fine: nobody has to wait for the line. A faint one may be nothing.
    if (p.faint && away > EARLIEST_BEATS) return;
    // What still rings must not tick off a note, nor may one stroke count twice, like the end of a slow strum.
    const rang = this.ringing[target.id] !== null;
    const separate = !this.lastHit || p.time - this.lastHit.pluckTime > SAME_STROKE;
    if (rang ? !separate : p.faint && this.lastHit?.midi === target.midi && !(separate && struckAnew(p, target.midi))) return;
    if (this.fits(p, target)) {
      this.used.add(p.id);
      this.lastHit = { midi: target.midi, pluckTime: p.time };
      this.rushTo = target.beat;
      this.register(target, target.wrongTries ? 'ok' : 'perfect', null);
      return;
    }
    if (!p.final || away > 1 || !this.answers(p.time)) return;
    const heard = wrongNote(p);
    if (heard === null) return;
    // The tail of the note just played is not a mistake.
    if (this.lastHit && heard === this.lastHit.midi && p.time - this.lastHit.pluckTime < 0.35) return;
    // To try a hammer-on again, the string has to be struck again: on the note before it, or where the run began.
    const before = this.notes.slice(0, target.id);
    if (legato(target) && (heard === before.at(-1)?.midi || heard === before.findLast((n) => !legato(n))?.midi)) return;
    if (heard === target.midi) {
      // Only the lowest string of a pinch came through. That may be the fault of the microphone, so it costs nothing.
      if (target.together) this.events.wrong(target, heard);
      return;
    }
    target.wrongTries++;
    this.streak = 0;
    this.events.wrong(target, heard);
  }

  /** Wait mode: when the last credit came late, whatever was played until then was not meant for this note. */
  private answers(time: number) {
    return time > this.creditedAt || !this.lastHit || this.creditedAt - this.lastHit.pluckTime < 0.35;
  }

  private pluckInTime(p: Pluck, seconds: number) {
    if (this.used.has(p.id)) return;
    let best: SessionNote | null = null;
    let nearest: SessionNote | null = null;
    const distance = (n: SessionNote) => Math.abs(seconds - n.beat * this.secondsPerBeat);
    for (const note of this.notes) {
      if (note.tones || note.state !== 'pending' || distance(note) > this.limits[note.id]!) continue;
      if (!nearest || distance(note) < distance(nearest)) nearest = note;
      if (this.fits(p, note) && (!best || distance(note) < distance(best))) best = note;
    }
    if (best) {
      this.used.add(p.id);
      const delta = seconds - best.beat * this.secondsPerBeat;
      const grade = WINDOW.find(([, limit]) => Math.abs(delta) <= limit)?.[0] ?? 'ok';
      this.register(best, grade, delta);
    } else if (p.final) {
      const sounded = pluckHeard(p);
      // While a chord is due, single notes of the strum mean nothing.
      if (!this.notes.some((n) => n.tones && distance(n) <= this.limits[n.id]!)) this.stray(seconds, (n) => !n.tones && n.midi === sounded);
      const heard = wrongNote(p);
      if (!nearest || heard === null || (heard === nearest.midi && !nearest.together)) return;
      // Say so only if the right note never comes: it may already be on its way.
      nearest.wrongTries++;
      this.suspects.set(nearest.id, heard);
    }
  }

  private register(note: SessionNote, grade: Grade, delta: number | null) {
    note.state = 'hit';
    note.grade = grade;
    if (delta !== null) note.delta = delta;
    this.streak++;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    this.score += POINTS[grade] * this.multiplier;
    this.creditedAt = this.clock;
    this.events.hit(note);
  }

  private end() {
    if (this.finished) return;
    this.finished = true;
    this.events.finish();
  }

  /** Share of the last eight decided notes that were hit; drives the fire. */
  get warmth() {
    const decided = this.notes.filter((n) => n.state === 'hit' || n.state === 'missed').slice(-8);
    if (!decided.length) return 0.5;
    const good = decided.filter((n) => n.state === 'hit').length;
    return good / Math.max(4, decided.length);
  }

  result(): SessionResult {
    const hits = this.notes.filter((n) => n.state === 'hit');
    const clean = this.mode === 'wait' ? hits.filter((n) => n.wrongTries === 0) : hits;
    const unheard = this.notes.filter((n) => n.state === 'unheard').length;
    const total = this.notes.length - unheard;
    const accuracy = total ? clean.length / total : 0;
    const deltas = hits.map((n) => n.delta).filter((d): d is number => d !== undefined);
    deltas.sort((a, b) => a - b);
    return {
      total,
      unheard,
      rated: unheard <= UNHEARD * this.notes.length,
      hits: hits.length,
      accuracy,
      score: this.score,
      bestStreak: this.bestStreak,
      stars: starsFor(accuracy),
      tendency: this.mode === 'beat' && deltas.length >= 4 ? deltas[deltas.length >> 1]! : null,
    };
  }
}
