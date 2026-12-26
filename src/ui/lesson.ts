import { pluckHeard, type PitchFrame, type Pluck } from '../audio/detector';
import { MicError, type AudioEngine } from '../audio/engine';
import { parseChart, parseChords } from '../course/chart';
import type { GuitarView, Lesson, Step } from '../course/module1';
import { starsFor, type SessionResult } from '../game/session';
import { freqToMidi, noteName, OPEN_MIDI, shiftChord, STRING_COLOR, STRING_NAME, STRING_NUMBERS, type StringNo } from '../music';
import { completeLesson, saved } from '../progress';
import type { Stage } from '../scene/stage';
import { chordBox } from './chordbox';
import { button, flames, h, s } from './dom';
import { NOT_QUIET, play, type Piece } from './play';
import { besideCard, cardShift, clearPreview, showPreview } from './preview';
import { isStrummed } from './strumlane';

/** What to do after a step. A number jumps straight to that step. */
type Go = 'next' | 'skip' | 'back' | 'exit' | number;
/** Flames earned, or how the lesson ended without any. */
export type LessonOutcome = number | 'left' | 'skipped';
type StepOf<K extends Step['kind']> = Extract<Step, { kind: K }>;

const CARD_WIDTH = 500;
/** Milliseconds. When the microphone takes longer, the browser is asking the player, who needs a card with a way out meanwhile. */
const QUIET_WAIT = 1000;
/** A little over a minute at a time: every click that waits costs the computer something. */
const CLICKS = 90;

const MIC_HELP = {
  denied: 'The browser blocked the microphone. Click the icon next to the address, allow the microphone for this page, then try again.',
  missing: 'No microphone found. Plug one in or turn on the built-in one, then try again.',
  busy: 'The microphone would not start. Close other apps that use it, then try again.',
  unsupported: 'This browser cannot share the microphone here. Open the page on localhost or over https in a current Chrome, Edge, Firefox or Safari.',
};

const boxes = (names?: string[]) => (names ? h('div', { class: 'boxes' }, ...names.map(chordBox)) : null);

/** What a play step asks to play. */
export function pieceOf(step: StepOf<'play'>): Piece {
  const { title, mode, bpm, meter = 4, position = 1, capo = 0 } = step;
  const chart = step.notes ? step.notes() : parseChart(step.chart, { meter, position });
  if (capo) {
    for (const n of chart.notes) {
      n.midi += capo;
      if (n.together) n.together = n.together.map((m) => m + capo);
      if (n.tones) n.tones = n.tones.map((t) => (t + capo) % 12);
    }
  }
  return { title, mode, chart, bpm, meter, capo, ...(step.chords ? { band: parseChords(step.chords, meter).map((c) => ({ ...c, chord: shiftChord(c.chord, capo) })) } : {}) };
}

/** The next gentler speed on offer. Below the last one there is still a little room. */
export const slower = (speed: number, offered: number[] = []) => offered.filter((v) => v < speed).at(-1) ?? Math.max(0.5, Math.round((speed - 0.2) * 100) / 100);

export interface RunOptions {
  /** The step to begin with. */
  step?: number;
  /** Start right away, without the card in front. Leaving then ends the run. */
  straight?: 'play' | 'listen';
  speed?: number;
  /** Text of the way out. */
  exit?: string;
}

/** Walks through one lesson. Resolves when the player finishes or leaves. */
export class LessonRunner {
  private readonly skipped = new Set<number>();
  private readonly accuracies = new Map<number, number>();
  private score = 0;
  private index: number;

  constructor(
    private readonly ui: HTMLElement,
    private readonly stage: Stage,
    private readonly audio: AudioEngine,
    private readonly lesson: Lesson,
    private readonly number: number | string,
    private readonly options: RunOptions = {},
  ) {
    this.index = options.step ?? 0;
  }

  async run(): Promise<LessonOutcome> {
    const steps = this.lesson.steps;
    while (this.index < steps.length) {
      const step = steps[this.index]!;
      const go = await this.runStep(step);
      this.stage.guitar.show(null, saved.settings.lefty);
      this.stage.onFrame = () => 0;
      this.audio.onMicLost = () => {};
      if (go === 'exit') return 'left';
      if (go === 'skip') this.skipped.add(this.index);
      if (go === 'next') this.skipped.delete(this.index);
      this.index = typeof go === 'number' ? go : Math.max(0, this.index + (go === 'back' ? -1 : 1));
    }
    return this.light();
  }

  /** Lights the lantern for what was played so far. */
  private light(): LessonOutcome {
    const graded = [...this.accuracies.values()];
    // Flames are for playing: skipping through a lesson, or hitting not a single note, leaves its lantern as it was.
    if (graded.length ? !this.score : this.skipped.size || this.lesson.steps.some((st) => st.kind === 'play')) return 'skipped';
    const mean = graded.length ? graded.reduce((a, b) => a + b, 0) / graded.length : 1;
    const stars = graded.length ? Math.max(1, starsFor(mean)) : 3;
    completeLesson(this.lesson.id, stars, this.score);
    return stars;
  }

  private async runStep(step: Step): Promise<Go> {
    if (step.kind === 'tune' || step.kind === 'sync') {
      const go = await this.getReady();
      if (go !== 'next') return go;
    }
    switch (step.kind) {
      case 'info':
        return this.info(step);
      case 'mic':
        return this.mic(step);
      case 'tune':
        return this.tune(step);
      case 'sync':
        return this.sync(step);
      case 'play':
        return this.playStep(step);
    }
  }

  /** Makes sure the microphone is on and the room is known. Both may have changed since the last time. */
  private async getReady(): Promise<Go> {
    const { audio } = this;
    if (audio.micReady && !audio.needsSoundCheck) return 'next';
    // On the screen before the microphone opens, so that a click meanwhile cannot start a second lesson.
    const status = h('p', { role: 'status' });
    const left = new Promise<Go>((resolve) => {
      this.card('One quiet moment', ['Let the strings rest. I play a soft brush sound to learn how much of my own music your microphone picks up, so I can filter it out.'], [status], [], resolve);
    });
    if (!audio.micReady) {
      // The browser usually remembers the permission, so try quietly first.
      const asked = audio.openMic();
      const go = await Promise.race([left, asked.catch(() => undefined), new Promise<void>((done) => setTimeout(done, QUIET_WAIT))]);
      if (go !== undefined) return go;
      if (!audio.micReady) {
        const go = await this.mic({ kind: 'mic', title: 'Turn on the microphone', text: ['I need to hear your guitar for this part.'] }, asked);
        return go === 'next' ? this.getReady() : go;
      }
    }
    const go = await Promise.race([left, audio.soundCheck(() => (status.textContent = NOT_QUIET)).then(() => undefined, () => undefined)]);
    if (go !== undefined) return go;
    return audio.micReady ? 'next' : this.getReady();
  }

  /** The brown park sign every step is written on. */
  private card(title: string, text: string[], body: (Node | null)[], actions: Node[], go: (go: 'exit' | number) => void, preview?: Piece) {
    const dots = h('ol', { class: 'dots', 'aria-label': 'Go to an exercise' });
    this.lesson.steps.forEach((step, i) => {
      const dot = h('button', {
        type: 'button',
        class: i < this.index ? 'done' : i === this.index ? 'here' : '',
        title: step.title,
        'aria-label': `${i + 1}: ${step.title}`,
        'aria-current': i === this.index ? 'step' : null,
        on: { click: () => go(i) },
      });
      dots.append(h('li', {}, dot));
    });
    const heading = h('h2', { tabindex: '-1' }, title);
    const card = h(
      'section',
      { class: 'sign card' },
      h('header', {}, h('span', { class: 'marker' }, String(this.number)), h('span', { class: 'lesson-name' }, this.lesson.name), h('button', { class: 'link', type: 'button', on: { click: () => go('exit') } }, this.options.exit ?? 'All lessons')),
      h('div', { class: 'card-body' }, heading, ...text.map((t) => h('p', {}, t)), ...body),
      h('footer', {}, this.lesson.steps.length > 1 ? dots : null, h('div', { class: 'actions' }, ...actions)),
    );
    this.ui.replaceChildren(card);
    this.stage.onFrame = () => -1;
    // Before playing, the first notes wait beside the card.
    besideCard(() => {
      // Where the card is too low for all of it, the dial matters most.
      card.querySelector('.dial, .wheel')?.scrollIntoView();
      const shift = cardShift(CARD_WIDTH);
      if (preview && shift) return showPreview(this.ui, this.stage, preview.chart.notes, { meter: preview.meter ?? 4 }, shift);
      clearPreview(this.stage);
      this.stage.setShot({ kind: 'play' }, shift, !shift);
    });
    heading.focus({ preventScroll: true });
    return card;
  }

  private back(resolve: (go: Go) => void) {
    return this.index > 0 ? [button('Back', () => resolve('back'))] : [];
  }

  // --- reading ------------------------------------------------------------

  private info(step: StepOf<'info'>): Promise<Go> {
    return new Promise((resolve) => {
      this.card(step.title, step.text, [boxes(step.boxes)], [...this.back(resolve), button('Next', () => resolve('next'), 'primary')], resolve);
      this.showGuitar(step.guitar);
    });
  }

  private showGuitar(view: GuitarView) {
    const { stage } = this;
    stage.guitar.show(view, saved.settings.lefty);
    const layer = h('div', { class: 'labels', 'aria-hidden': 'true' });
    this.ui.prepend(layer); // behind the card on small screens
    const tags = stage.guitar.labelPoints().map(({ name }) => layer.appendChild(h('span', { class: 'tag' }, name)));
    const tips = stage.guitar.fingerPoints().map(({ finger }) => {
      // Several names beside the neck would stand next to the wrong dots.
      const chord = (view.fingers?.length ?? 0) > 1 ? ' chord' : '';
      return layer.appendChild(h('span', { class: `tag note${chord}`, style: `--c:${STRING_COLOR[finger.string]}` }, noteName(OPEN_MIDI[finger.string] + finger.fret)));
    });
    const names = stage.guitar.stringPoints().map(({ string }) =>
      layer.appendChild(h('span', { class: 'string-tag', style: `--c:${STRING_COLOR[string]}` }, h('b', {}, STRING_NAME[string]), h('small', {}, String(string)))),
    );
    const card = this.ui.querySelector('.card')!;
    stage.onFrame = () => {
      stage.neckAbove(cardShift(CARD_WIDTH) ? innerHeight : card.getBoundingClientRect().top);
      const place = (el: HTMLElement, at: Parameters<Stage['project']>[0]) => {
        const p = stage.project(at);
        el.style.transform = `translate(${p.x}px, ${p.y}px)`;
        return p.x;
      };
      stage.guitar.labelPoints().forEach((l, i) => {
        const tag = tags[i]!;
        tag.classList.toggle('left', place(tag, l.at) + tag.offsetWidth > innerWidth);
      });
      stage.guitar.fingerPoints().forEach((f, i) => place(tips[i]!, f.at));
      stage.guitar.stringPoints().forEach((p, i) => place(names[i]!, p.at));
      return 0;
    };
  }

  // --- microphone check ---------------------------------------------------

  /** `asked`: the browser is asking already, and the card is only there until it has its answer. */
  private mic(step: StepOf<'mic'>, asked?: Promise<void>): Promise<Go> {
    return new Promise((resolve) => {
      const need = 4;
      const lamps = Array.from({ length: need }, () => h('i'));
      const level = h('i');
      const status = h('p', { class: 'status', 'aria-live': 'polite' });
      const panel = h('div', { class: 'listen', hidden: true }, h('div', { class: 'lamps' }, ...lamps), h('div', { class: 'meter' }, level));
      let heard = 0;
      let quiet = 0;

      const onPluck = (p: Pluck) => {
        if (!p.final || heard >= need) return;
        const midi = pluckHeard(p);
        if (midi === null) return;
        lamps[heard++]!.classList.add('on');
        clearTimeout(quiet);
        this.stage.world.heat = 0.4 + heard * 0.15;
        status.textContent = heard < need ? `Heard you. ${need - heard} more.` : 'Loud and clear.';
        if (heard < need) return;
        next.disabled = false;
        next.focus();
      };
      const onFrame = (f: PitchFrame) => {
        level.style.width = `${Math.max(0, Math.min(100, (f.level + 75) * 1.7))}%`;
      };
      let closed = false;
      const finish = (go: Go) => {
        closed = true;
        clearTimeout(quiet);
        this.audio.plucks.delete(onPluck);
        this.audio.frames.delete(onFrame);
        resolve(go);
      };
      const listen = async () => {
        if (closed) return;
        // Coming back to this step asks for the microphone again.
        this.audio.onMicLost = () => finish(this.index);
        turnOn.hidden = true;
        next.hidden = false;
        panel.hidden = false;
        panel.scrollIntoView();
        if (this.audio.needsSoundCheck) {
          status.textContent = 'One quiet moment. I am checking how much of my own sound you hear.';
          await this.audio.soundCheck(() => (status.textContent = NOT_QUIET)).catch(() => undefined);
          if (closed) return;
        }
        status.textContent = `${this.audio.onSpeakers ? 'I can hear myself through your speakers, so I filter that out. ' : ''}Now pluck any string four times, slowly.`;
        quiet = window.setTimeout(() => {
          status.textContent =
            'Nothing yet. Move closer, or choose another microphone in Settings. On a Mac, open the microphone menu in the menu bar and pick Standard, because Voice Isolation removes guitars.';
        }, 9000);
        this.audio.plucks.add(onPluck);
        this.audio.frames.add(onFrame);
      };
      const ask = async (answer: Promise<void>, then: () => unknown) => {
        card.querySelector('h2')!.focus();
        turnOn.disabled = true;
        status.textContent = 'Your browser is asking for permission.';
        try {
          await answer;
          await then();
        } catch (e) {
          status.textContent = MIC_HELP[e instanceof MicError ? e.problem : 'busy'];
          turnOn.textContent = 'Try again';
        }
        turnOn.disabled = false;
        if (!turnOn.hidden) turnOn.focus();
      };
      const turnOn = button('Turn on microphone', () => void ask(this.audio.openMic(), listen), 'primary');
      const next = button('Next', () => finish('next'), 'primary');
      next.hidden = true;
      next.disabled = true;
      const card = this.card(step.title, step.text, [panel, status], [...this.back(finish), button('Skip', () => finish('skip')), turnOn, next], finish);
      this.stage.guitar.show({ focus: 'whole' }, saved.settings.lefty);
      if (asked) void ask(asked, () => finish('next'));
      else if (this.audio.micReady) void listen();
    });
  }

  // --- tuner --------------------------------------------------------------

  private tune(step: StepOf<'tune'>): Promise<Go> {
    return new Promise((resolve) => {
      let target: StringNo = 6;
      let held = 0;
      let lastTime = 0;
      let muteUntil = 0;
      let recent: number[] = [];
      const done = new Set<StringNo>();
      /** The string finished last. It rings on while the next one is due. */
      let ringing: StringNo | null = null;

      const needle = s('g', { class: 'needle' }, s('path', { d: 'M150 34 L156 128 L150 134 L144 128 Z' }));
      const ticks = Array.from({ length: 21 }, (_, i) => {
        const a = ((i - 10) * 5.2 * Math.PI) / 180;
        const [r1, r2] = [128, i % 5 ? 118 : 108];
        return s('line', { x1: 150 + r1 * Math.sin(a), y1: 150 - r1 * Math.cos(a), x2: 150 + r2 * Math.sin(a), y2: 150 - r2 * Math.cos(a), class: i === 10 ? 'mid' : '' });
      });
      const letter = s('text', { x: 150, y: 116, 'text-anchor': 'middle', class: 'dial-note' }, 'E');
      const ring = s('path', { d: 'M56 150 A94 94 0 0 1 244 150', class: 'hold', pathLength: 100 });
      const dial = h('div', { class: 'dial' }, s('svg', { viewBox: '0 0 300 158' }, ...ticks, ring, needle, letter) as unknown as Node);
      const status = h('p', { class: 'status', 'aria-live': 'polite' });
      const tabs = new Map<StringNo, HTMLButtonElement>();
      const row = h('div', { class: 'strings', role: 'group', 'aria-label': 'Choose a string' });
      for (const n of STRING_NUMBERS) {
        const b = h('button', { type: 'button', style: `--c:${STRING_COLOR[n]}`, 'aria-label': `String ${n}, ${STRING_NAME[n]}`, on: { click: () => choose(n) } }, h('b', {}, STRING_NAME[n]), h('small', {}, String(n)));
        tabs.set(n, b);
        row.append(b);
      }
      const choose = (n: StringNo) => {
        target = n;
        held = 0;
        recent = [];
        letter.textContent = STRING_NAME[n];
        this.stage.guitar.show({ focus: 'headstock', strings: [n] }, saved.settings.lefty);
        dial.style.setProperty('--c', STRING_COLOR[n]);
        for (const [k, b] of tabs) {
          b.classList.toggle('here', k === n);
          b.setAttribute('aria-pressed', String(k === n));
          b.classList.toggle('done', done.has(k));
        }
        status.textContent = done.has(n) ? `String ${n} is in tune.` : `Pluck string ${n}${n === 6 ? ', the thickest' : n === 1 ? ', the thinnest' : ''}.`;
        setNeedle(null);
      };
      const setNeedle = (cents: number | null) => {
        dial.classList.toggle('live', cents !== null);
        dial.classList.toggle('good', cents !== null && Math.abs(cents) <= 8);
        needle.setAttribute('transform', `rotate(${Math.max(-50, Math.min(50, cents ?? 0)) * 1.04} 150 150)`);
        ring.setAttribute('stroke-dasharray', `${Math.min(100, held * 100)} 200`);
      };

      const onFrame = (f: PitchFrame) => {
        const dt = lastTime ? Math.min(0.1, f.time - lastTime) : 0;
        lastTime = f.time;
        if (f.time < muteUntil) return;
        if (f.freq === null || f.clarity < 0.85 || f.level < -75) {
          recent = [];
          dial.classList.remove('live', 'good');
          return;
        }
        let off = (freqToMidi(f.freq) - OPEN_MIDI[target]) * 100;
        // Thick strings can momentarily read an octave high; no string is ever truly that far off.
        if (off > 1100 && off < 1300) off -= 1200;
        recent = [...recent.slice(-6), off];
        if (recent.length < 4) return;
        const cents = [...recent].sort((a, b) => a - b)[recent.length >> 1]!;
        const sounds = (n: StringNo) => Math.abs(cents / 100 + OPEN_MIDI[target] - OPEN_MIDI[n]) < 0.7;
        if (ringing && ringing !== target && sounds(ringing)) return;

        const good = Math.abs(cents) <= 8;
        held = good ? held + dt / 0.9 : Math.max(0, held - dt * 1.5);
        setNeedle(cents);
        if (held >= 1 && !done.has(target)) {
          done.add(target);
          ringing = target;
          this.stage.world.heat = 0.35 + done.size * 0.11;
          const left = STRING_NUMBERS.find((n) => !done.has(n));
          if (left) {
            const finished = target;
            choose(left);
            status.textContent = `String ${finished} is in tune. Now pluck string ${left}.`;
          } else {
            choose(target);
            status.textContent = 'All six strings are in tune.';
            next.textContent = 'Next';
            next.classList.replace('plain', 'primary');
            next.focus();
          }
          return;
        }
        if (good) status.textContent = !done.has(target) ? 'Right there. Let it ring.' : done.size === 6 ? 'All six strings are in tune.' : `String ${target} is in tune.`;
        else if (Math.abs(cents) > 250) {
          const other = STRING_NUMBERS.find((n) => n !== target && sounds(n));
          status.textContent = other
            ? `That sounds like string ${other}. Look for string ${target}.`
            : cents < 0
              ? 'Far too low. Tighten slowly and keep plucking.'
              : 'Far too high. Loosen the string.';
        } else status.textContent = cents < 0 ? (cents < -25 ? 'Too low. Tighten.' : 'A little low. Tighten a touch.') : cents > 25 ? 'Too high. Loosen.' : 'A little high. Loosen a touch.';
      };

      const track = this.audio.track();
      const finish = (go: Go) => {
        this.audio.frames.delete(onFrame);
        track.stop();
        resolve(go);
      };
      const hear = button('Play the note', () => {
        muteUntil = this.audio.now + 2.4;
        track.pluck(OPEN_MIDI[target], this.audio.now + 0.02, 2, 0.9);
      });
      const next = button('Skip', () => finish(done.size === 6 ? 'next' : 'skip'));
      this.card(step.title, step.text, [row, dial, status], [...this.back(finish), hear, next], finish);
      choose(6);
      this.audio.frames.add(onFrame);
      this.audio.onMicLost = () => finish(this.index);
    });
  }

  // --- click sync ---------------------------------------------------------

  private sync(step: StepOf<'sync'>): Promise<Go> {
    return new Promise((resolve) => {
      const period = 0.8;
      const need = 8;
      const b3 = OPEN_MIDI[2];
      let track = this.audio.track();
      let first = 0;
      let running = false;
      let quiet = 0;
      let delays: number[] = [];

      const pulse = h('div', { class: 'pulse', 'aria-hidden': 'true' });
      const ring = s('circle', { cx: 60, cy: 60, r: 50, class: 'hold', pathLength: 100, transform: 'rotate(-90 60 60)', 'stroke-dasharray': '0 200' });
      const heard = h('b', { class: 'heard' }, '');
      const wheel = h('div', { class: 'wheel' }, s('svg', { viewBox: '0 0 120 120' }, s('circle', { cx: 60, cy: 60, r: 50, class: 'rail' }), ring) as unknown as Node, pulse, heard);
      const status = h('p', { class: 'status', 'aria-live': 'polite' }, 'Press start, then join in when you feel the pulse.');

      const listenForSilence = () => {
        clearTimeout(quiet);
        quiet = window.setTimeout(() => {
          status.textContent = 'I hear the click but no guitar. Move closer to the microphone, or pluck a little harder.';
        }, 6000);
      };
      const begin = () => {
        track.stop();
        track = this.audio.track();
        delays = [];
        running = true;
        first = this.audio.now + 0.6;
        for (let i = 0; i < CLICKS; i++) track.click(first + i * period, i % 4 === 0);
        start.hidden = true;
        status.textContent = 'Pluck string 2, open, with every click.';
        listenForSilence();
      };
      const done = (message: string) => {
        running = false;
        clearTimeout(quiet);
        track.stop();
        next.disabled = false;
        next.focus();
        skip.hidden = true;
        this.stage.world.heat = 0.9;
        status.textContent = message;
      };
      const onPluck = (p: Pluck) => {
        if (!running || !p.final) return;
        const midi = pluckHeard(p);
        const since = p.time - first;
        if (midi === null || since < -0.2) return;
        listenForSilence();
        heard.textContent = noteName(midi);
        // Any string shows the timing, so every pluck counts. The pitch only earns a hint.
        const other = STRING_NUMBERS.find((n) => n !== 2 && OPEN_MIDI[n] === midi);
        status.textContent = midi === b3 ? 'Good. Keep going with the click.' : other ? `That was string ${other}. String 2 is one ${other > 2 ? 'thinner' : 'thicker'}. Keep going.` : 'Close enough. Keep going with the click.';

        let delay = since - Math.round(since / period) * period;
        if (delay < -0.25) delay += period;
        delays.push(delay);
        ring.setAttribute('stroke-dasharray', `${Math.min(100, (delays.length / need) * 100)} 200`);
        if (delays.length < need) return;

        const middle = (list: number[]) => [...list].sort((a, b) => a - b)[list.length >> 1]!;
        const recent = delays.slice(-need);
        const typical = middle(recent);
        const spread = middle(recent.map((d) => Math.abs(d - typical)));
        if (spread > 0.045 && delays.length < 14) {
          status.textContent = 'Nearly there. Relax and let the click lead you.';
          return;
        }
        // On speakers the sound check already measured the delay more exactly than fingers can.
        if (this.audio.onSpeakers || spread > 0.09) return done('That is the beat. You are ready.');
        this.audio.adjustRoundTrip(typical - this.audio.roundTrip);
        done(`Locked in. Your setup adds ${Math.round(this.audio.roundTrip * 1000)} ms of delay, and I now correct for it.`);
      };
      const beat = () => {
        if (running && this.audio.now > first + CLICKS * period) begin();
        if (running) {
          const phase = (this.audio.now - this.audio.outputDelay - first) / period;
          const k = phase < 0 ? 1 : phase % 1;
          pulse.style.transform = `scale(${1.25 - 0.45 * Math.min(1, k * 2.2)})`;
          pulse.style.opacity = String(1 - 0.6 * Math.min(1, k * 1.6));
        }
        return 0;
      };
      const finish = (go: Go) => {
        clearTimeout(quiet);
        track.stop();
        this.audio.plucks.delete(onPluck);
        resolve(go);
      };
      const start = button('Start', begin, 'primary');
      const skip = button('Skip', () => finish('skip'));
      const next = button('Next', () => finish('next'), 'primary');
      next.disabled = true;
      this.card(step.title, step.text, [wheel, status], [...this.back(finish), skip, start, next], finish);
      this.stage.onFrame = beat;
      this.stage.guitar.show({ focus: 'strings', strings: [2] }, saved.settings.lefty);
      this.audio.plucks.add(onPluck);
      this.audio.onMicLost = () => finish(this.index);
    });
  }

  // --- playing ------------------------------------------------------------

  private async playStep(step: StepOf<'play'>): Promise<Go> {
    const { straight } = this.options;
    let speed = this.options.speed ?? step.speeds?.[step.speeds.length > 2 ? 1 : 0] ?? 1;
    let auto = straight !== undefined;
    for (;;) {
      let choice: Go | 'play' | 'listen' = straight ?? 'play';
      if (!auto) {
        choice = await new Promise((resolve) => {
          const body: (Node | null)[] = [boxes(step.boxes)];
          if (step.speeds) {
            const group = h('div', { class: 'speeds', role: 'group', 'aria-label': 'Speed' });
            for (const v of step.speeds) {
              const b = h('button', { type: 'button', 'aria-pressed': String(v === speed), on: { click: () => {
                speed = v;
                for (const o of group.children) o.setAttribute('aria-pressed', String(o === b));
              } } }, h('b', {}, `${Math.round(v * 100)}%`), h('small', {}, `${Math.round(step.bpm * v)} beats/min`));
              group.append(b);
            }
            body.push(group);
          }
          this.card(step.title, step.text, body, [...this.back(resolve), button('Skip', () => resolve('skip')), button('Listen', () => resolve('listen')), button('Play', () => resolve('play'), 'primary')], resolve, pieceOf(step));
        });
      }
      auto = false;
      if (choice !== 'play' && choice !== 'listen') return choice;

      const demo = choice === 'listen';
      const piece = step.make ? await step.make(speed) : pieceOf(step);
      if (!demo) {
        const go = await this.getReady();
        if (go === 'back') continue;
        if (go !== 'next') return go;
      }
      const outcome = await play(this.ui, this.stage, this.audio, piece, { speed, demo });
      if (outcome === 'restart') {
        auto = true;
        continue;
      }
      if (outcome === 'skip') return 'skip';
      if (outcome === 'quit' || demo) {
        if (straight) return 'exit';
        continue;
      }

      if (outcome.rated) {
        const best = this.accuracies.get(this.index) ?? -1;
        this.accuracies.set(this.index, Math.max(best, outcome.accuracy));
        this.score = Math.max(this.score, outcome.score);
      }
      // At once, because one can also leave from the last result.
      if (this.index === this.lesson.steps.length - 1) this.light();
      const after = await this.stepResult(step, outcome, speed, isStrummed(piece.chart.notes));
      if (after === 'next' || after === 'exit' || typeof after === 'number') return after;
      if (after === 'slower') speed = slower(speed, step.speeds);
      auto = true;
    }
  }

  private stepResult(step: StepOf<'play'>, r: SessionResult, speed: number, strummed: boolean): Promise<'next' | 'again' | 'slower' | 'exit' | number> {
    return new Promise((resolve) => {
      if (!r.rated) {
        const actions = [button('Play again', () => resolve('again'), 'primary'), button('Continue', () => resolve('next'))];
        this.card('This one does not count', ['This computer was too busy to hear you. Close other programs and try again.'], [], actions, resolve);
        return;
      }
      const timed = step.mode === 'beat';
      const heading = r.stars === 3 ? 'Beautifully done' : r.stars === 2 ? 'That works' : r.stars === 1 ? 'Getting there' : 'A tricky one';
      const lines: string[] = [];
      if (r.unheard) lines.push(`This computer was too busy to hear everything, so ${r.unheard} ${r.unheard === 1 ? 'note was' : 'notes were'} left out.`);
      else if (timed && r.stars < 2) lines.push('Slow it down until it feels easy. Speed comes back quickly once your fingers know the way.');
      else if (!timed && r.stars < 2) lines.push(strummed ? 'Look ahead to the next chord picture, and play it once more.' : 'Watch the neck diagram for the next finger position, and play it once more.');
      if (r.tendency !== null && Math.abs(r.tendency) > 0.045) {
        const early = `Wait for the ${strummed ? 'stroke' : 'note'} to touch the line.`;
        const late = strummed ? 'Move to the next chord while the last strum still rings.' : 'Move your finger while the previous note still rings.';
        lines.push(r.tendency < 0 ? `You tend to play a little early. ${early}` : `You tend to play a little late. ${late}`);
      }
      const facts = h(
        'dl',
        { class: 'facts' },
        ...[
          [timed ? (strummed ? 'Strokes hit' : 'Notes hit') : 'Found', `${r.hits} of ${r.total}`],
          [timed ? 'In time' : 'First try', `${Math.round(r.accuracy * 100)}%`],
          ['Best streak', String(r.bestStreak)],
          ['Score', r.score.toLocaleString('en')],
        ].map(([k, v]) => h('div', {}, h('dt', {}, k!), h('dd', {}, v!))),
      );
      const canSlow = timed && r.stars < 2 && speed > 0.55;
      const again = button('Play again', () => resolve('again'), canSlow || r.stars >= 1 ? 'plain' : 'primary');
      const next = button('Continue', () => resolve('next'), r.stars >= 2 ? 'primary' : 'plain');
      const slower = canSlow ? [button('Slower', () => resolve('slower'), 'primary')] : [];
      this.card(heading, lines, [h('div', { class: 'big-flames' }, flames(r.stars, 56)), facts], [again, ...slower, next], resolve);
    });
  }
}
