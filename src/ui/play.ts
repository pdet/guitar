import { pitchHeld, pluckHeard, strumHeard, type PitchFrame, type Pluck, type Strum } from '../audio/detector';
import type { AudioEngine } from '../audio/engine';
import type { Chart, ChordSpan } from '../course/chart';
import { Session, type SessionNote, type SessionResult } from '../game/session';
import { FINGER_NAME, noteName, OPEN_MIDI, shiftChord, STRING_COLOR, STRING_NUMBERS } from '../music';
import { saved } from '../progress';
import type { Stage } from '../scene/stage';
import { button, h } from './dom';
import { handPictures } from './hands';
import { NeckDiagram } from './neck';
import { clearPreview } from './preview';
import { isStrummed, reach, strumLane } from './strumlane';

/** Anything that can be played on the neck or on the strumming lane. */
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
  /** The beats of a real recording, never quite even. `strong` opens a bar. */
  pulses?: { beat: number; strong: boolean }[];
  /** A recording to play along to, already at the chosen speed, starting on beat 0. */
  recording?: AudioBuffer;
  /** Words to show, in order, from their beat on. */
  lyrics?: { beat: number; text: string }[];
}

export const NOT_QUIET = 'That was not quiet enough. Let the strings rest and say nothing for a moment. I listen once more.';

export type PlayOutcome = SessionResult | 'quit' | 'restart' | 'skip';

/** Runs one chart until it ends or the player leaves. */
export function play(
  ui: HTMLElement,
  stage: Stage,
  audio: AudioEngine,
  piece: Piece,
  { speed = 1, demo }: { speed?: number; demo: boolean },
): Promise<PlayOutcome> {
  return new Promise((resolve) => {
    const { chart, meter = 4, capo = 0, pulses } = piece;
    const bpm = piece.bpm * speed;
    const timed = demo || piece.mode === 'beat';
    const spb = 60 / bpm;
    let track = audio.track();
    // Strums run along the lane, with chord pictures below. Everything else comes down the neck.
    const lane = isStrummed(chart.notes) ? strumLane(chart.notes, { meter, pulses, waits: !timed }) : null;
    const hands = lane && handPictures(chart.notes);
    const neck = lane ? null : new NeckDiagram();

    // --- HUD
    const score = h('div', { class: 'score' }, '0');
    const chip = h('span', { class: 'mult' }, '1×');
    const streak = h('span', { class: 'streak' }, '');
    const bar = h('i');
    // In time there are several verdicts a second, far too many to be read aloud.
    const call = h('div', { class: 'call', 'aria-live': timed ? null : 'polite' });
    const hint = h('div', { class: 'hint', 'aria-live': 'polite' });
    const count = h('div', { class: 'count' });
    const name = h('div', { class: 'now-name' });
    const how = h('div', { class: 'now-how' });
    /** Note by note the music waits, so a screen reader has to say for what. */
    const due = h('p', { class: 'unseen', role: 'status' });
    const called = (n: SessionNote) => n.chord ?? noteName(n.midi - capo);
    /** The note that the instruction is about. */
    let told: SessionNote | null = null;
    const tell = (n: SessionNote) => {
      if (n === told) return;
      how.textContent = describe(n);
      const spoken = `${called(n)}. ${how.textContent}.`;
      if (!timed && spoken !== due.textContent) due.textContent = spoken;
      told = n;
    };
    const heard = h('b', {}, '–');
    const level = h('i');
    const words = piece.lyrics ?? [];
    const title = h('span', {}, demo ? `Listen: ${piece.title}` : piece.title);
    const line = h('p', { dir: 'auto' });
    const following = h('p', { dir: 'auto' });
    const lyrics = words.length ? h('div', { class: 'lyrics', hidden: true }, line, following) : null;
    let shownLine = -2;
    let preview = false;
    const showWords = (beat: number) => {
      // Keep the title during a long intro. Cue the next line four beats before it starts.
      const now = words.findLastIndex((w) => w.beat <= beat);
      const soon = (words[now + 1]?.beat ?? Infinity) <= beat + 4;
      if (now === shownLine && preview === soon) return;
      shownLine = now;
      preview = soon;
      line.textContent = words[now]?.text ?? '';
      following.textContent = soon ? words[now + 1]!.text : '';
      title.hidden = !!(line.textContent || following.textContent);
      lyrics!.hidden = !title.hidden;
    };
    const ear = h('div', { class: 'ear', hidden: demo }, h('span', {}, 'I hear '), heard, h('div', { class: 'meter' }, level));
    const strip = lane && h('div', { class: 'hud-lane' }, lane.element);
    const pauseButton = button(demo ? 'Stop' : 'Pause', () => pause());
    const hud = h(
      'section',
      { class: `hud${lane ? ' strummed' : ''}` },
      h('div', { class: 'hud-score', hidden: demo }, score, h('div', { class: 'hud-streak' }, chip, streak)),
      h('div', { class: 'hud-title' }, title, lyrics, h('div', { class: 'progress' }, bar)),
      h('div', { class: 'hud-buttons' }, demo ? null : button('Skip', () => leave('skip')), pauseButton),
      ...(hands
        ? [h('div', { class: 'air' }, count, call, hint), strip, h('div', { class: 'hud-hands' }, hands.element, how, ear)]
        : [count, call, hint, h('div', { class: 'hud-neck' }, h('div', { class: 'now' }, name, how), neck!.element, ear)]),
      due,
    );
    clearPreview(stage);
    ui.replaceChildren(hud);
    pauseButton.focus();

    // --- game
    let roundTrip = audio.roundTrip;
    /** What the session has already added to it after noticing that every note comes late. */
    let aligned = 0;
    let unheard = 0;
    const hears = (what: string) => {
      heard.textContent = what;
      unheard = 0;
    };
    let callTimer = 0;
    let readBy = 0;
    const flashCall = (word: string, cls: string) => {
      const standing = call.classList.contains('show') && call.textContent === word;
      if (!lane) {
        call.className = 'call';
        void call.offsetWidth; // restart the animation
      } else if (!standing) {
        // Strokes come up to five times a second. Praise waits until the last word has been read,
        // but not for long after a miss, which is only known when the next stroke is due.
        const wait = readBy - performance.now();
        if (timed && cls !== 'miss' && wait > 0) {
          clearTimeout(callTimer);
          callTimer = window.setTimeout(() => flashCall(word, cls), wait);
          return;
        }
        readBy = performance.now() + (cls === 'miss' ? 300 : 700);
      }
      call.textContent = word;
      call.className = `call show ${cls}`;
      if (!lane) return;
      clearTimeout(callTimer);
      callTimer = window.setTimeout(() => call.classList.remove('show'), 1100);
    };
    let hintTimer = 0;
    /** The detector lags by more than a second. Other hints would be about notes long gone. */
    let busy = false;
    const showHint = (message: string) => {
      if (busy) return;
      if (hint.textContent !== message) hint.textContent = message;
      hint.className = 'hint show';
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

    const board = lane ?? stage.highway;
    const session = new Session(
      chart,
      piece.mode,
      bpm,
      {
        hit(note) {
          board.hit(note.id, note.grade === 'perfect' ? 1 : 0.4);
          if (!busy) hint.classList.remove('show');
          hears(called(note));
          if (!demo) flashCall(piece.mode === 'beat' ? praise(note) : note.wrongTries ? 'Got it' : called(note), note.grade!);
          refresh();
        },
        miss(note, off) {
          board.miss(note.id);
          flashCall(off === undefined ? 'Missed' : off < 0 ? 'Too early' : 'Too late', 'miss');
          if (off !== undefined) unheard = 0;
          else if (++unheard >= 4) showHint('I cannot hear your guitar. Move closer to the microphone, or check it in Settings.');
          refresh();
        },
        // On speakers the sound check measured the delay exactly, so there is nothing to guess.
        ...(audio.onSpeakers
          ? {}
          : {
              aligned(seconds: number) {
                audio.adjustRoundTrip(seconds);
                aligned += seconds;
                showHint(`Every note arrives about ${Math.round(Math.abs(seconds) * 1000)} ms ${seconds > 0 ? 'late' : 'early'}. That is usually the equipment, so I adjusted the timing.`);
                refresh();
              },
            }),
        wrong(note, what) {
          if (note.state === 'missed') board.miss(note.id);
          flashCall('Not quite', 'miss');
          showHint(typeof what === 'string' ? explainChord(note, what, capo) : explain(note, what - capo));
          refresh();
        },
        finish: () => leave(session.result(), 500),
      },
      demo,
      saved.settings.strumDifficulty,
    );
    if (!demo) session.heard = -Infinity;

    if (strip) stage.setShot({ kind: 'camp', ground: () => strip.getBoundingClientRect().top / innerHeight });
    else {
      stage.highway.load(chart.notes, { meter, pulses });
      stage.highway.show(true);
      stage.setShot({ kind: 'play' });
    }
    refresh();

    /** When beat 0 sounds, on the audio clock, and the place in the chart that the music last started from. */
    let zero = 0;
    let from = 0;
    /** The number of the beat at `from`. In a recording it can lie beside that place. */
    let first = 0;
    const inBar = (beat: number) => ((beat % meter) + meter) % meter;
    /** Counts in one bar, then plays from there on. */
    const start = () => {
      zero = audio.now + 0.9 + (meter - from) * spb;
      if (!timed) return;
      for (let b = -meter; b < (pulses ? 0 : chart.beats - from); b++) track.click(zero + (from + b) * spb, inBar(first + b) === 0);
      // A recording keeps time by itself after the count-in. Without it the clicks follow its beats.
      if (!piece.recording) for (const p of pulses ?? []) if (p.beat >= from && p.beat < chart.beats) track.click(zero + p.beat * spb, p.strong);
      if (piece.recording) track.recording(piece.recording, zero, from * spb);
      if (piece.band) track.band(piece.band, zero, spb, meter, chart.notes.some((n) => Math.abs((n.beat % 1) - 2 / 3) < 0.01), from * spb);
    };
    start();
    /** The next two seconds only: thousands of strings waiting for their time would keep the audio thread too busy to play. */
    let sounded = 0;
    const soundAhead = () => {
      for (let n; (n = chart.notes[sounded]) && zero + n.beat * spb < audio.now + 2; sounded++) {
        const length = n.beats * spb * 1.05;
        if (n.shape) track.strum(n.shape.filter((p) => reach(n).includes(p.string)).map((p) => OPEN_MIDI[p.string] + p.fret + capo), zero + n.beat * spb, length, n.up ?? false);
        else track.pluck(n.midi, zero + n.beat * spb, length, n.technique && n.technique !== 'harmonic' ? 0.45 : 0.8);
      }
    };

    /** What the microphone hears counts between these audio times: not what is played during a pause. */
    let began = audio.now;
    let ended = Infinity;
    /** Audio time up to which the detector has listened, and until when a lag is worth telling. */
    let listened = began;
    let busyUntil = 0;
    const tellLag = () => {
      if (audio.now - listened > 1) busyUntil = audio.now + 3;
      if (busy === audio.now < busyUntil) return;
      busy = !busy;
      clearTimeout(hintTimer);
      if (!busy) return hint.classList.remove('show');
      hint.textContent = 'This computer is too busy to hear you in time.';
      hint.className = 'hint busy show';
    };

    // The audio clock ticks in coarse steps; glide between them so notes move smoothly.
    let clock = audio.now;
    let paused = false;
    let over = false;
    const tick = (dt: number) => {
      if (paused || over) return session.beat;
      if (session.heard < Infinity) tellLag();
      if (demo) soundAhead();
      if (timed) {
        clock += dt;
        const drift = audio.now - clock;
        clock += Math.abs(drift) > 0.06 ? drift : drift * 0.08;
        const at = clock - zero - audio.outputDelay;
        // After a pause everything stands still until the count-in is over.
        session.seek(from ? Math.max(at, from * spb) : at, roundTrip - audio.outputDelay);
        const b = Math.floor(at / spb - from);
        count.textContent = b < 0 && b >= -meter ? String(inBar(first + b) + 1) : '';
      } else {
        session.advance(dt, audio.now);
      }
      if (words.length) showWords(session.beat);
      const pending = session.ahead;
      if (neck) {
        const now = pending[0];
        neck.show(now, pending[1]);
        name.textContent = now ? called(now) : '';
        name.style.color = now ? STRING_COLOR[now.string] : '';
        if (now) tell(now);
        else how.textContent = '';
      }
      if (hands) {
        const until = hands.show(session.beat);
        // In time the arrows say up or down; words about it would only flicker.
        const now = pending.find((n) => n.beat > session.beat - 0.1 && !(timed && n.up));
        if (now && now.beat < until) tell(now);
      }
      bar.style.width = `${Math.min(100, Math.max(0, (session.beat / chart.beats) * 100))}%`;
      return session.beat;
    };
    stage.onFrame = (dt) => {
      const beat = tick(dt);
      lane?.update(dt, beat);
      return beat;
    };

    // --- microphone. During a pause the detector may still tell about what was played before it.
    const counts = (time: number) => time >= began && time <= ended;
    // A stroke that counts is named by what it counted for, any other by what it sounded like.
    const onPluck = (p: Pluck) => {
      if (over || !counts(p.time)) return;
      session.pluck(p, p.time - zero - roundTrip);
      // While a chord is due, single notes of the strum mean nothing.
      if (!p.final || session.used.has(p.id) || session.target?.tones) return;
      const midi = pluckHeard(p);
      if (midi !== null) hears(noteName(midi - capo));
    };
    const onStrum = (st: Strum) => {
      if (over || !counts(st.time)) return;
      session.strum(st, st.time - zero - roundTrip);
      if (!st.final || session.used.has(st.id) || !session.target?.tones) return;
      const chord = strumHeard(st);
      if (chord !== null) hears(shiftChord(chord, -capo));
    };
    /** A note that rings on from the pause. It was not played in the game. */
    let rung: number | undefined;
    const onFrame = (f: PitchFrame) => {
      level.style.width = `${Math.max(0, Math.min(100, (f.level + 75) * 1.7))}%`;
      if (over) return;
      listened = f.time;
      const held = pitchHeld(f);
      if (!counts(f.time)) return void (rung = held?.midi);
      if (held && held.midi !== rung) {
        rung = undefined;
        session.sounding(held.midi, held.time, zero + roundTrip);
      }
      session.listen(f, zero + roundTrip);
    };
    if (!demo) {
      audio.plucks.add(onPluck);
      audio.strums.add(onStrum);
      audio.frames.add(onFrame);
    }

    // --- pause and leave
    // Hands on the guitar touch neither keys nor mouse, so the display would switch itself off.
    let awake: Promise<WakeLockSentinel | null> | undefined;
    const stayAwake = () => (awake = navigator.wakeLock?.request('screen').catch(() => null));
    const letSleep = () => void awake?.then((lock) => lock?.release());
    stayAwake();
    let menu: HTMLElement | null = null;
    const pause = (title = 'Paused') => {
      if (demo) return leave('quit');
      if (paused || over) return;
      paused = true;
      letSleep();
      ended = Math.min(ended, audio.now);
      // The audio clock keeps running. Stopping it would make the microphone late from then on,
      // and what the app learned in the sound check would no longer fit.
      track.stop();
      menu = h(
        'div',
        { class: 'veil' },
        h(
          'div',
          { class: 'sign small', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
          h('h2', {}, title),
          h('div', { class: 'stack' }, audio.micReady ? button('Keep playing', () => void resume(), 'primary') : null, button('Start over', () => leave('restart'), audio.micReady ? 'plain' : 'primary'), button('Skip this exercise', () => leave('skip')), button('Back to the lesson', () => leave('quit'))),
        ),
      );
      ui.append(menu);
      hud.inert = true;
      menu.querySelector('button')!.focus();
    };
    /** Shows the menu afresh, also when the game is paused already. */
    const pauseAgain = (title?: string) => {
      menu?.remove();
      paused = false;
      pause(title);
    };
    /** The pause menu in which the room is being learned again. */
    let learning: HTMLElement | null = null;
    const resume = async () => {
      // Another microphone hears the room in another way, and that has to be learned first.
      if (!audio.micReady) return leave('restart');
      const veil = menu;
      if (!veil || veil === learning) return;
      // The system may have stopped the sound meanwhile, for a call or while the computer slept.
      void audio.ctx.resume();
      if (timed && audio.needsSoundCheck) {
        learning = veil;
        const heading = h('h2', { tabindex: '-1' }, 'One quiet moment');
        const status = h('p', { role: 'status' }, 'Let the strings rest while I listen to how my sound reaches the microphone.');
        veil.querySelector('h2')!.replaceWith(heading, status);
        veil.querySelector('.primary')!.remove();
        heading.focus();
        await audio.soundCheck(() => (status.textContent = NOT_QUIET)).catch(() => undefined);
        // Meanwhile the microphone may have gone away, which has a menu of its own.
        if (over || menu !== veil) return;
        // Nobody is looking any more.
        if (document.hidden) return pauseAgain();
      }
      veil.remove();
      menu = null;
      stayAwake();
      hud.inert = false;
      pauseButton.focus();
      if (timed) {
        track = audio.track();
        // Both the sound check and other headphones change it.
        roundTrip = audio.roundTrip - aligned;
        first = Math.max(0, pulses ? pulses.findLastIndex((p) => p.beat <= session.beat) : Math.floor(session.beat));
        from = pulses?.[first]?.beat ?? first;
        start();
      }
      clock = listened = audio.now;
      // Strumming along with the count is not playing yet.
      began = from ? zero + from * spb - 0.5 : clock;
      ended = Infinity;
      paused = false;
    };
    const onKey = (e: KeyboardEvent) => {
      // A key held a moment too long must not press the next button as well.
      if (e.repeat && (e.key === 'Enter' || e.key === 'Escape')) return e.preventDefault();
      if (e.key !== 'Escape') return;
      if (paused) void resume();
      else pause();
    };
    const onHide = () => {
      if (document.hidden) pause();
    };
    addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onHide);
    if (!demo) {
      audio.onMicLost = () => pauseAgain('The microphone went away');
      // Without a new sound check the app would hear its own music as playing.
      if (timed) audio.onOutputChange = () => pause('The sound comes from somewhere else now');
    }

    const leave = (outcome: PlayOutcome, delay = 0) => {
      if (over) return;
      over = true;
      audio.onMicLost = () => {};
      audio.onOutputChange = () => {};
      audio.plucks.delete(onPluck);
      audio.strums.delete(onStrum);
      audio.frames.delete(onFrame);
      removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onHide);
      clearTimeout(hintTimer);
      clearTimeout(callTimer);
      track.stop();
      letSleep();
      setTimeout(() => {
        stage.highway.show(false);
        stage.world.aurora = 0;
        stage.highway.charge = 0;
        stage.onFrame = () => session.beat;
        lane?.destroy();
        resolve(outcome);
      }, delay);
    };
    // The player may have gone elsewhere before the music starts.
    onHide();
  });
}

function praise(note: SessionNote) {
  if (note.grade === 'perfect') return 'Perfect';
  const side = (note.delta ?? 0) < 0 ? 'early' : 'late';
  return note.grade === 'good' ? `Good, a bit ${side}` : `Too ${side}`;
}

/** The plain chord a note is heard as: with a capo it sounds higher than its shape is called. */
const sounding = (n: SessionNote, capo: number) => shiftChord(n.chord!.replace(/^([A-G]#?m?)(?!aj).*$/, '$1'), capo);

export function explainChord(note: SessionNote, heard: string, capo: number): string {
  if (heard === sounding(note, capo)) return `Nearly. Strum ${note.light ? 'the thin' : `all ${note.shape!.length}`} strings of ${note.chord} so every one rings.`;
  return `That sounded like ${shiftChord(heard, -capo)}. You are looking for ${note.chord}.`;
}

export function describe(n: SessionNote) {
  if (n.together) return `Pluck strings ${n.shape!.map((p) => p.string).join(' and ')} together`;
  if (n.technique === 'hammer') return `Hammer finger ${n.finger} onto fret ${n.fret}. Do not pluck`;
  if (n.technique === 'pull') return `Pull off to ${n.fret ? `fret ${n.fret}` : 'the open string'}. Do not pluck`;
  if (n.technique === 'slide') return `Slide to fret ${n.fret}. Do not pluck`;
  if (n.technique === 'harmonic') return `String ${n.string}: touch it lightly right above the wire of fret ${n.fret}`;
  if (n.light) return 'Brush the thin strings lightly';
  if (n.shape) {
    const [first, last] = [n.shape[0]!.string, n.shape.at(-1)!.string];
    return n.up ? 'Strum up' : last > 1 ? `Strum only strings ${first} to ${last}` : first === 6 ? 'Strum all strings' : `Strum from string ${first}`;
  }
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
