import { AudioEngine } from '../audio/engine';
import { SONG } from '../course/module1';
import { MODULES } from '../course/modules';
import { isDone, nextLesson, nextModule, resetProgress, save, saved } from '../progress';
import type { Stage } from '../scene/stage';
import { button, flames, h } from './dom';
import { keepFocus } from './focus';
import { LessonRunner } from './lesson';
import { besideCard, cardShift, clearPreview, windowTurned } from './preview';
import { strumTiming } from './strumtiming';
import { SongBook } from './songs';

export class App {
  private audio: AudioEngine | null = null;
  private songs: SongBook | null = null;
  /** The module on the sign, or the shelf with the player's own songs. */
  private tab: number | 'songs' = nextModule();
  private selected = nextLesson(nextModule());

  constructor(
    private readonly ui: HTMLElement,
    private readonly stage: Stage,
  ) {
    addEventListener('resize', windowTurned);
  }

  title() {
    besideCard(() => {
      const shift = cardShift(innerWidth * 0.46);
      this.stage.setShot({ kind: 'title' }, shift, !shift);
    });
    this.stage.world.heat = 0.75;
    const started = Object.keys(saved.stars).length > 0;
    this.ui.replaceChildren(
      h(
        'section',
        { class: 'title' },
        h('h1', {}, 'Emberstring'),
        h('p', {}, `Pick up an acoustic guitar tonight. Ten short lessons from now, you play ${SONG.title}.`),
        h('div', { class: 'actions' }, button(started ? 'Back to the trail' : 'Start the trail', () => this.enter(), 'primary')),
        h('small', {}, 'You need a guitar in reach and a microphone. Headphones help.'),
      ),
    );
  }

  private enter() {
    // Browsers only allow sound after a click, so the audio engine starts here.
    this.audio ??= new AudioEngine();
    void this.audio.ctx.resume();
    // Safari allows this only just after a click, but from then on at any time, also for a song that took long to get ready.
    void navigator.wakeLock?.request('screen').then((lock) => lock.release()).catch(() => undefined);
    this.songs ??= new SongBook(this.ui, this.stage, this.audio, () => this.trail());
    this.trail();
  }

  /** Sound files dropped anywhere on the page. */
  drop(files: File[]) {
    if (!files.length) return;
    const playing = this.ui.querySelector('.hud') !== null;
    if (!this.songs) this.enter();
    this.songs!.add(files);
    if (playing) return;
    // A song title still being typed is saved now, not while its page is being taken down.
    (document.activeElement as HTMLElement | null)?.blur();
    // Leave a lesson by its own door, so that it stops listening and playing. Whatever that opens gives way to the list.
    this.ui.querySelector<HTMLButtonElement>('.card:not(.song) header .link')?.click();
    this.tab = 'songs';
    setTimeout(() => this.trail());
  }

  private trail() {
    const { stage, ui, tab } = this;
    const module = MODULES[tab === 'songs' ? 0 : tab]!;
    const { lessons } = module;
    clearPreview(stage);
    stage.guitar.show(null, saved.settings.lefty);
    stage.highway.setLefty(saved.settings.lefty);
    stage.onFrame = () => 0;
    stage.world.aurora = 0;
    stage.world.heat = 0.25 + (0.6 * lessons.filter((l) => isDone(l.id)).length) / lessons.length;

    const go = (to: number | 'songs') => {
      this.tab = to;
      if (to !== 'songs') this.selected = nextLesson(to);
      keepFocus(ui, () => this.trail());
    };
    const tabs = h(
      'nav',
      { class: 'tabs', 'aria-label': 'Modules' },
      ...MODULES.map((m, i) => h('button', { type: 'button', title: m.name, 'aria-label': `Module ${i + 1}: ${m.name}`, 'aria-current': tab === i ? 'true' : null, class: m.lessons.every((l) => isDone(l.id)) ? 'done' : '', on: { click: () => go(i) } }, String(i + 1))),
      h('button', { type: 'button', class: 'own', 'aria-label': 'Your songs', 'aria-current': tab === 'songs' ? 'true' : null, on: { click: () => go('songs') } }, 'Songs'),
    );
    const head = (small: string, title: string) => h('header', {}, h('div', {}, h('small', {}, small), h('h2', { tabindex: '-1' }, title)), h('button', { class: 'link', type: 'button', on: { click: () => this.settings() } }, 'Settings'));
    if (tab === 'songs') {
      stage.world.setLanterns(lessons.map((l) => isDone(l.id)), 0);
      besideCard(() => stage.setShot({ kind: 'title' }, cardShift(440)));
      ui.replaceChildren(h('section', { class: 'sign map' }, tabs, head('Play along with', 'Your songs'), ...this.songs!.shelf()));
      ui.querySelector('h2')!.focus();
      return;
    }

    const list = h('ol', { class: 'stops' });
    const about = h('p', { class: 'about', 'aria-live': 'polite' });
    const start = button('Start lesson', () => void this.lesson(this.selected), 'primary');
    const rows = lessons.map((lesson, i) => {
      const row = h(
        'button',
        { type: 'button', class: 'stop', 'aria-expanded': 'false', on: { click: () => select(i), dblclick: () => void this.lesson(i) } },
        h('span', { class: 'marker' }, String(i + 1)),
        h('span', { class: 'stop-name' }, lesson.name),
        isDone(lesson.id) ? flames(saved.stars[lesson.id]!, 18) : null,
      );
      const exercises = h('ul', { class: 'exercises', hidden: true });
      lesson.steps.forEach((step, k) => {
        exercises.append(h('li', {}, h('button', { type: 'button', on: { click: () => void this.lesson(i, k) } }, step.title)));
      });
      list.append(h('li', {}, row, exercises));
      return { row, exercises };
    });
    const select = (i: number) => {
      this.selected = i;
      rows.forEach(({ row, exercises }, k) => {
        row.setAttribute('aria-current', String(k === i));
        row.setAttribute('aria-expanded', String(k === i));
        exercises.hidden = k !== i;
      });
      about.textContent = lessons[i]!.summary;
      start.textContent = isDone(lessons[i]!.id) ? 'Play it again' : 'Start lesson';
      // Where the list is too low for both, the lesson itself matters more than its last exercises.
      rows[i]!.exercises.scrollIntoView({ block: 'nearest' });
      rows[i]!.row.scrollIntoView({ block: 'nearest' });
      stage.world.setLanterns(lessons.map((l) => isDone(l.id)), i);
      besideCard(() => stage.setShot({ kind: 'trail', index: i }, cardShift(440)));
    };
    ui.replaceChildren(
      h(
        'section',
        { class: 'sign map' },
        tabs,
        head(`Module ${tab + 1}`, module.name),
        list,
        h('footer', {}, about, start),
      ),
    );
    select(this.selected);
    rows[this.selected]!.row.focus({ preventScroll: true });
  }

  private async lesson(index: number, step = 0) {
    const { lessons } = MODULES[this.tab as number]!;
    const lesson = lessons[index]!;
    const first = !isDone(lesson.id);
    void this.audio!.ctx.resume();
    const stars = await new LessonRunner(this.ui, this.stage, this.audio!, lesson, index + 1, { step }).run();
    if (stars === 'skipped') this.selected = Math.min(index + 1, lessons.length - 1);
    if (typeof stars === 'string') return this.trail();
    this.finished(index, stars, first);
  }

  private finished(index: number, stars: number, first: boolean) {
    const { stage } = this;
    const number = this.tab as number;
    const { lessons, finale } = MODULES[number]!;
    const lesson = lessons[index]!;
    const last = index === lessons.length - 1;
    const more = MODULES[number + 1];
    stage.highway.show(false);
    this.audio!.fanfare();
    stage.world.setLanterns(lessons.map((l) => isDone(l.id)), index);
    if (last) {
      stage.world.heat = 1;
      stage.world.aurora = 1;
      besideCard(() => stage.setShot({ kind: 'title' }));
    } else {
      besideCard(() => stage.setShot({ kind: 'trail', index }, cardShift(440)));
    }
    const onward = () => {
      if (last && more) {
        this.tab = number + 1;
        this.selected = nextLesson(number + 1);
      } else this.selected = Math.min(index + 1, lessons.length - 1);
      this.trail();
    };
    this.ui.replaceChildren(
      h(
        'section',
        { class: last ? 'sign finale' : 'sign card done-card' },
        h('div', { class: 'big-flames' }, flames(stars, 64)),
        h('h2', { tabindex: '-1' }, last ? finale.title : first ? `Lantern ${index + 1} is lit` : lesson.name),
        h('p', {}, last ? finale.text : `You finished “${lesson.name}”. Next: ${lessons[index + 1]!.name}.`),
        h('div', { class: 'actions' }, button('Play it again', () => void this.lesson(index)), button(last ? (more ? `On to “${more.name}”` : 'Back to the trail') : 'Walk on', onward, 'primary')),
      ),
    );
    this.ui.querySelector('h2')!.focus();
  }

  private settings() {
    const set = saved.settings;
    const audio = this.audio!;
    const toggle = (label: string, note: string, key: 'lefty') =>
      h('label', { class: 'field' }, h('span', {}, label, h('small', {}, note)), h('input', { type: 'checkbox', checked: set[key], on: { change: (e) => {
        set[key] = (e.target as HTMLInputElement).checked;
        save();
      } } }));
    const slider = (label: string, key: 'music' | 'click') =>
      h('label', { class: 'field' }, h('span', {}, label), h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: set[key], on: { input: (e) => {
        set[key] = Number((e.target as HTMLInputElement).value);
        audio.applyVolumes();
        save();
      } } }));

    const mics = h('select', { on: { change: async () => {
      set.micId = mics.value || null;
      save();
      if (audio.micReady) await audio.openMic().catch(() => undefined);
    } } }, h('option', { value: '' }, 'Browser default'));
    void navigator.mediaDevices?.enumerateDevices().then((devices) => {
      for (const d of devices) {
        if (d.kind !== 'audioinput' || !d.label || d.deviceId === 'default') continue;
        mics.append(h('option', { value: d.deviceId, selected: d.deviceId === set.micId }, d.label));
      }
    });

    const recheck = button('Check again', () => {
      audio.forgetRoom();
      recheck.textContent = 'Before the next exercise';
      recheck.disabled = true;
    });

    let sure = false;
    const reset = button('Reset progress', () => {
      if (!sure) {
        sure = true;
        reset.textContent = 'Really erase all flames?';
        return;
      }
      resetProgress();
      this.tab = 0;
      this.selected = 0;
      dialog.close();
    });
    const dialog = h(
      'dialog',
      { class: 'sign settings', 'aria-label': 'Settings' },
      h('h2', {}, 'Settings'),
      h('label', { class: 'field' }, h('span', {}, 'Microphone', h('small', {}, 'Names appear once the microphone has been turned on.')), mics),
      slider('Band and song volume', 'music'),
      slider('Click volume', 'click'),
      h('div', { class: 'field' }, h('span', {}, 'Strum difficulty', h('small', {}, 'Easy gives you more time before and after each beat. Hard requires tighter timing.')), strumTiming()),
      toggle('Left-handed', 'Mirrors the guitar, the neck and the chord pictures.', 'lefty'),
      h('div', { class: 'field' }, h('span', {}, 'Speakers', h('small', {}, 'I filter my own sound out of your microphone. Check again if you moved.')), recheck),
      h('div', { class: 'actions' }, reset, button('Done', () => dialog.close(), 'primary')),
    );
    dialog.addEventListener('close', () => {
      dialog.remove();
      keepFocus(this.ui, () => this.trail());
    });
    document.body.append(dialog);
    dialog.showModal();
  }
}
