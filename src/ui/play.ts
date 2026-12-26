import { pitchHeld, pluckHeard, strumHeard, type PitchFrame, type Pluck, type Strum } from '../audio/detector';
import type { AudioEngine } from '../audio/engine';
import type { Chart, ChordSpan } from '../course/chart';
import { Session, type SessionNote, type SessionResult } from '../game/session';
import { FINGER_NAME, noteName, OPEN_MIDI, shiftChord, STRING_COLOR, STRING_NUMBERS } from '../music';
import type { Stage } from '../scene/stage';
import { button, h } from './dom';
import { NeckDiagram } from './neck';
import { strumRow } from './strumrow';

/** Anything that can be played on the highway. */
export interface Piece {
  title: string;
  /** wait: notes stop at the line until played. beat: keep time. */
  mode: 'wait' | 'beat';
  chart: Chart;
  /** Tempo of the chart at full speed. */
  bpm: number;
  meter?: number;
  band?: ChordSpan[];
  /** Semitones the capo raises every string. */
  capo?: number;
  /** A recording to play along to, already at the chosen speed, starting on beat 0. */
  recording?: { buffer: AudioBuffer; pulses: { beat: number; strong: boolean }[] };
  /** One bar of strumming, shown as arrows. */
  strum?: string;
  /** Words to show, in order, from their beat on. */
  lyrics?: { beat: number; text: string }[];
}

export type PlayOutcome = SessionResult | 'quit' | 'restart' | 'skip';

/** Runs one chart on the highway until it ends or the player leaves. */
export function play(
  ui: HTMLElement,
  stage: Stage,
  audio: AudioEngine,
  piece: Piece,
  { speed = 1, demo }: { speed?: number; demo: boolean },
): Promise<PlayOutcome> {
  return new Promise((resolve) => {
    const { chart, meter = 4, capo = 0 } = piece;
    const bpm = piece.bpm * speed;
    const timed = demo || piece.mode === 'beat';
    const spb = 60 / bpm;
    const track = audio.track();
    const neck = new NeckDiagram();

    // --- HUD
    const score = h('div', { class: 'score' }, '0');
    const chip = h('span', { class: 'mult' }, '1×');
    const streak = h('span', { class: 'streak' }, '');
    const bar = h('i');
    const call = h('div', { class: 'call', 'aria-live': 'polite' });
    const hint = h('div', { class: 'hint', 'aria-live': 'polite' });
    const count = h('div', { class: 'count' });
    const name = h('div', { class: 'now-name' });
    const how = h('div', { class: 'now-how' });
    const heard = h('b', {}, '–');
    const level = h('i');
    const strums = piece.strum ? strumRow(piece.strum, meter) : null;
    const pulses = piece.recording?.pulses;
    /** Beats since the bar began. The beats of a recording are never quite even. */
    let pulse = 0;
    let opened = 0;
    const placeInBar = (beat: number) => {
      if (!pulses || beat < (pulses[0]?.beat ?? 0)) return ((beat % meter) + meter) % meter;
      while (pulse + 1 < pulses.length && pulses[pulse + 1]!.beat <= beat) if (pulses[++pulse]!.strong) opened = pulse;
      const from = pulses[pulse]!.beat;
      const length = (pulses[pulse + 1]?.beat ?? from + 1) - from;
      return pulse - opened + Math.min(0.999, (beat - from) / length);
    };
    const words = piece.lyrics ?? [];
    const line = h('p');
    const following = h('p');
    let shownLine = -2;
    const showWords = (beat: number) => {
      // A moment early, to have time to read.
      const now = words.findLastIndex((w) => w.beat <= beat + 0.3);
      if (now === shownLine) return;
      shownLine = now;
      line.textContent = words[now]?.text ?? '';
      following.textContent = words[now + 1]?.text ?? '';
    };
    const hud = h(
      'section',
      { class: 'hud' },
      h('div', { class: 'hud-score', hidden: demo }, score, h('div', { class: 'hud-streak' }, chip, streak)),
      h('div', { class: 'hud-title' }, h('span', {}, demo ? `Listen: ${piece.title}` : piece.title), h('div', { class: 'progress' }, bar)),
      h('div', { class: 'hud-buttons' }, demo ? null : button('Skip', () => leave('skip')), button(demo ? 'Stop' : 'Pause', () => pause())),
      words.length ? h('div', { class: 'lyrics' }, line, following) : null,
      count,
      call,
      hint,
      h(
        'div',
        { class: `hud-neck${strums ? ' strummed' : ''}` },
        h('div', { class: 'now' }, name, how),
        strums ? h('div', {}, strums.element, neck.element) : neck.element,
        h('div', { class: 'ear', hidden: demo }, h('span', {}, 'I hear '), heard, h('div', { class: 'meter' }, level)),
      ),
    );
    ui.replaceChildren(hud);

    // --- game
    const roundTrip = audio.roundTrip;
    /** What was heard lately, on the chart's clock, to explain misses. */
    const recent: { what: number | string; at: number }[] = [];
    let unheard = 0;
    const flashCall = (word: string, cls: string) => {
      call.textContent = word;
      call.className = 'call';
      void call.offsetWidth; // restart the animation
      call.className = `call show ${cls}`;
    };
    let hintTimer = 0;
    const showHint = (message: string) => {
      hint.textContent = message;
      hint.classList.add('show');
      clearTimeout(hintTimer);
      hintTimer = window.setTimeout(() => hint.classList.remove('show'), piece.mode === 'wait' ? 6000 : 2200);
    };
    const refresh = () => {
      score.textContent = session.score.toLocaleString('en');
      chip.textContent = `${session.multiplier}×`;
      chip.dataset.level = String(session.multiplier);
      streak.textContent = session.streak > 1 ? `${session.streak} in a row` : '';
      stage.world.heat = demo ? 0.6 : session.warmth;
      stage.world.aurora = demo ? 0 : [0, 0, 0, 0.45, 1][session.multiplier]!;
      stage.highway.charge = stage.world.aurora;
    };

    const session = new Session(
      chart,
      piece.mode,
      bpm,
      {
        hit(note) {
          stage.highway.hit(note.id, note.grade === 'perfect' ? 1 : 0.4);
          hint.classList.remove('show');
          if (!demo) flashCall(praise(note, piece.mode), note.grade!);
          refresh();
        },
        miss(note) {
          stage.highway.miss(note.id);
          const due = note.beat * spb;
          const near = recent.find((r) => r.what === (note.tones ? sounding(note, capo) : note.midi) && Math.abs(r.at - due) < Math.min(0.7, spb * 0.8));
          flashCall(near ? (near.at < due ? 'Too early' : 'Too late') : 'Missed', 'miss');
          if (++unheard >= 4) showHint('I cannot hear your guitar. Move closer to the microphone, or check it in Settings.');
          refresh();
        },
        // On speakers the sound check measured the delay exactly, so there is nothing to guess.
        ...(audio.onSpeakers
          ? {}
          : {
              aligned(seconds: number) {
                audio.adjustRoundTrip(seconds);
                showHint(`Every note arrives about ${Math.round(Math.abs(seconds) * 1000)} ms ${seconds > 0 ? 'late' : 'early'}. That is usually the equipment, so I adjusted the timing.`);
                refresh();
              },
            }),
        wrong(note, what) {
          if (note.state === 'missed') stage.highway.miss(note.id);
          flashCall('Not quite', 'miss');
          showHint(typeof what === 'string' ? explainChord(note, what, capo) : explain(note, what - capo));
          refresh();
        },
        finish: () => leave(session.result(), 500),
      },
      demo,
    );

    stage.highway.load(chart.notes, { meter, pulses: piece.recording?.pulses });
    stage.highway.show(true);
    stage.setShot({ kind: 'play' });
    refresh();

    const zero = audio.now + 0.9 + meter * spb;
    if (timed) {
      // A recording keeps time by itself after the count-in.
      for (let b = -meter; b < (piece.recording ? 0 : chart.beats); b++) track.click(zero + b * spb, ((b % meter) + meter) % meter === 0);
      if (piece.recording) track.recording(piece.recording.buffer, zero);
      if (piece.band) track.band(piece.band, zero, spb, meter);
      if (demo) {
        for (const n of chart.notes) {
          const length = n.beats * spb * 1.05;
          if (n.shape) track.strum(n.shape.map((p) => OPEN_MIDI[p.string] + p.fret + capo), zero + n.beat * spb, length, n.up ?? false);
          else track.pluck(n.midi, zero + n.beat * spb, length, n.technique && n.technique !== 'harmonic' ? 0.45 : 0.8);
        }
      }
    }

    // The audio clock ticks in coarse steps; glide between them so notes move smoothly.
    let clock = audio.now;
    let paused = false;
    let over = false;
    const tick = (dt: number) => {
      if (paused || over) return session.beat;
      if (timed) {
        clock += dt;
        const drift = audio.now - clock;
        clock += Math.abs(drift) > 0.06 ? drift : drift * 0.08;
        session.seek(clock - zero - audio.outputDelay, roundTrip - audio.outputDelay);
        const b = Math.floor(session.beat);
        count.textContent = session.beat < 0 && b >= -meter ? String(b + meter + 1) : '';
      } else {
        session.advance(dt);
      }
      strums?.light(placeInBar(session.beat));
      if (words.length) showWords(session.beat);
      const pending = session.notes.filter((n) => n.state === 'pending');
      const now = pending[0];
      neck.show(now, pending[1]);
      name.textContent = now ? (now.chord ?? noteName(now.midi - capo)) : '';
      name.style.color = now ? STRING_COLOR[now.string] : '';
      how.textContent = now ? describe(now) : '';
      bar.style.width = `${Math.min(100, Math.max(0, (session.beat / chart.beats) * 100))}%`;
      return session.beat;
    };
    stage.onFrame = tick;

    // --- microphone
    const onPluck = (p: Pluck) => {
      if (paused || over) return;
      if (p.final) {
        const midi = pluckHeard(p);
        // While a chord is due, single notes of the strum mean nothing.
        if (midi !== null && !session.target?.tones) {
          heard.textContent = noteName(midi);
          unheard = 0;
          recent.unshift({ what: midi, at: p.time - zero - roundTrip });
          recent.length = Math.min(recent.length, 8);
        }
      }
      session.pluck(p, p.time - zero - roundTrip);
    };
    const onStrum = (st: Strum) => {
      if (paused || over) return;
      if (st.final && session.target?.tones) {
        const chord = strumHeard(st);
        if (chord !== null) {
          heard.textContent = shiftChord(chord, -capo);
          unheard = 0;
          recent.unshift({ what: chord, at: st.time - zero - roundTrip });
          recent.length = Math.min(recent.length, 8);
        }
      }
      session.strum(st, st.time - zero - roundTrip);
    };
    const onFrame = (f: PitchFrame) => {
      level.style.width = `${Math.max(0, Math.min(100, (f.level + 75) * 1.7))}%`;
      const held = paused || over ? null : pitchHeld(f);
      if (held) session.sounding(held.midi, held.time - zero - roundTrip);
      if (!paused && !over) session.listen(f, zero + roundTrip);
    };
    if (!demo) {
      audio.plucks.add(onPluck);
      audio.strums.add(onStrum);
      audio.frames.add(onFrame);
    }

    // --- pause and leave
    let menu: HTMLElement | null = null;
    const pause = (title = 'Paused') => {
      if (demo) return leave('quit');
      if (paused || over) return;
      paused = true;
      void audio.ctx.suspend();
      menu = h(
        'div',
        { class: 'veil' },
        h(
          'div',
          { class: 'sign small', role: 'dialog', 'aria-label': title },
          h('h2', {}, title),
          h('div', { class: 'stack' }, button('Keep playing', resume, 'primary'), button('Start over', () => leave('restart')), button('Skip this exercise', () => leave('skip')), button('Back to the lesson', () => leave('quit'))),
        ),
      );
      hud.append(menu);
      menu.querySelector('button')!.focus();
    };
    const resume = () => {
      menu?.remove();
      menu = null;
      void (async () => {
        await audio.ctx.resume();
        if (!audio.micReady) await audio.openMic().catch(() => undefined);
        clock = audio.now;
        paused = false;
      })();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (paused) resume();
      else pause();
    };
    const onHide = () => {
      if (document.hidden) pause();
    };
    addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onHide);
    audio.onMicLost = () => pause('The microphone went away');

    const leave = (outcome: PlayOutcome, delay = 0) => {
      if (over) return;
      over = true;
      audio.onMicLost = () => {};
      audio.plucks.delete(onPluck);
      audio.strums.delete(onStrum);
      audio.frames.delete(onFrame);
      removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onHide);
      clearTimeout(hintTimer);
      track.stop();
      void audio.ctx.resume();
      setTimeout(() => {
        stage.highway.show(false);
        stage.world.aurora = 0;
        stage.highway.charge = 0;
        resolve(outcome);
      }, delay);
    };
  });
}

function praise(note: SessionNote, mode: 'wait' | 'beat') {
  if (mode === 'wait') return note.wrongTries ? 'Got it' : (note.chord ?? noteName(note.midi));
  if (note.grade === 'perfect') return 'Perfect';
  const side = (note.delta ?? 0) < 0 ? 'early' : 'late';
  return note.grade === 'good' ? `Good, a bit ${side}` : `Too ${side}`;
}

/** The plain chord a note is heard as: with a capo it sounds higher than its shape is called. */
const sounding = (n: SessionNote, capo: number) => shiftChord(n.chord!.replace(/^([A-G]#?m?)(?!aj).*$/, '$1'), capo);

export function explainChord(note: SessionNote, heard: string, capo: number): string {
  if (heard === sounding(note, capo)) return `Nearly. Strum all ${note.shape!.length} strings of ${note.chord} so every one rings.`;
  return `That sounded like ${shiftChord(heard, -capo)}. You are looking for ${note.chord}.`;
}

function describe(n: SessionNote) {
  if (n.together) return `Pluck strings ${n.shape!.map((p) => p.string).join(' and ')} together`;
  if (n.technique === 'hammer') return `Hammer finger ${n.finger} onto fret ${n.fret}. Do not pluck`;
  if (n.technique === 'pull') return `Pull off to ${n.fret ? `fret ${n.fret}` : 'the open string'}. Do not pluck`;
  if (n.technique === 'slide') return `Slide to fret ${n.fret}. Do not pluck`;
  if (n.technique === 'harmonic') return `String ${n.string}: touch it lightly right above the wire of fret ${n.fret}`;
  if (n.shape) return n.up ? 'Strum up' : n.shape.length === 6 ? 'Strum all strings' : `Strum the ${n.shape.length} thinnest strings`;
  if (n.fret === 0) return `String ${n.string}, open`;
  return `String ${n.string}, fret ${n.fret}, ${FINGER_NAME[n.finger]} finger`;
}

/** Turn "you played X instead of Y" into something a beginner can act on. */
export function explain(note: SessionNote, heard: number): string {
  const open = OPEN_MIDI[note.string];
  if (note.together) return `I only heard ${noteName(heard)}. Pluck strings ${note.shape!.map((p) => p.string).join(' and ')} at the same moment.`;
  if (note.technique === 'harmonic' && heard !== note.midi) return 'Touch the string without pressing it down, exactly above the metal wire, and lift off as it rings.';
  if (note.fret > 0 && heard === open) {
    return `That was the open string. Press fret ${note.fret} firmly, just behind the wire.`;
  }
  const otherOpen = STRING_NUMBERS.find((n) => n !== note.string && OPEN_MIDI[n] === heard);
  if (otherOpen) return `That was string ${otherOpen}. Aim for string ${note.string}.`;
  const fret = heard - open;
  if (fret > 0 && fret <= 4) {
    return note.fret === 0 ? `That was fret ${fret}. Lift your finger and play string ${note.string} open.` : `That was fret ${fret}. Move to fret ${note.fret}.`;
  }
  if (heard % 12 === note.midi % 12) return `Right note name, but too ${heard < note.midi ? 'low' : 'high'}. Play it on string ${note.string}${note.fret ? `, fret ${note.fret}` : ', open'}.`;
  return `That was ${noteName(heard)}. You are looking for ${noteName(note.midi)} on string ${note.string}.`;
}
