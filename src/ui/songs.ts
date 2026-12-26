import type { VideoSong } from '../import/youtube';
import { linkDialog, videoDialog, watchVideo } from './youtube';
import type { AudioEngine } from '../audio/engine';
import type { Lesson } from '../course/module1';
import { arrange, bestCapo, strumChart, type Level, type Part, type Section } from '../import/arrange';
import { addSong, deleteSong, hearAgain, hearStrumming, ImportError, listSongs, recordingOf, saveSong, type ImportProblem } from '../import/library';
import { timeLyrics } from '../import/lyrics';
import { ANALYSIS, barsOf, changeChord, doubleTempo, halveTempo, heardStrumOf, lacksOnlyStrumming, setMeter, shiftBars, strumOf, type Bar, type Song } from '../import/song';
import { PRESETS, stroke } from '../import/strumming';
import { shiftChord } from '../music';
import { save, saved } from '../progress';
import type { Stage } from '../scene/stage';
import { keepFocus } from './focus';
import { button, flames, h } from './dom';
import { clock, findLyrics } from './findlyrics';
import { LessonRunner } from './lesson';
import type { Piece } from './play';
import { besideCard, clearPreview, showPreview } from './preview';
import { strumRow } from './strumrow';
import { strumTiming } from './strumtiming';
import { syncLyrics } from './synclyrics';
import { tapLines } from './taplines';

const PROBLEM: Record<ImportProblem, string> = {
  format: 'I cannot open this file. Try an MP3, M4A, WAV, OGG or FLAC file without copy protection.',
  long: 'This recording is longer than 12 minutes. Try a single song.',
  short: 'I could not find a steady beat in this recording. Try a longer one.',
  storage: 'The browser would not store the song. Free some space, or leave private browsing.',
  failed: 'Something went wrong while listening to this file. Try once more, or another file.',
};
const ROOTS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const KINDS: [suffix: string, name: string][] = [['', 'major'], ['m', 'minor'], ['7', '7'], ['m7', 'm7']];
/** Below this, other instruments cover the tune. */
const CLEAR = 0.4;
const BARS_PER_PART = 8;

const keyOf = (song: Song | VideoSong) => `song-${song.id}`;

interface Choice {
  part: Part;
  /** How much of the tune, and how much strumming. */
  level: Level;
  strums: Level;
  speed: number;
  /** beat: with the recording. wait: note by note. */
  mode: 'beat' | 'wait';
  section: Section | null;
}

/** A stored song being listened to once more. */
interface Hearing {
  part: number;
  show?(): void;
  /** The song as it is stored afterwards, or nothing if it was deleted meanwhile. */
  done: Promise<Song | undefined>;
}

/** The player's own recordings: adding, correcting and playing them. */
export class SongBook {
  /** Files being listened to or refused. Kept here so that leaving the screen does not stop them. */
  private readonly work: { name: string; part: number; videoId?: string; sync?: AbortController; problem?: string; show?(): void }[] = [];
  private queue: Promise<unknown> = Promise.resolve();
  private searchLocalLyrics = false;
  private readonly choices = new Map<string, Choice>();
  /** By song. Kept here as well, because the page of the song may be left and opened again meanwhile. */
  private readonly hearing = new Map<string, Hearing>();
  private refresh: () => void = () => undefined;

  constructor(
    private readonly ui: HTMLElement,
    private readonly stage: Stage,
    private readonly audio: AudioEngine,
    /** Back to the list. */
    private readonly leave: () => void,
  ) {
    // Files still to be listened to are gone after a reload, so the browser asks first.
    addEventListener('beforeunload', (e) => this.work.some((job) => !job.problem) && e.preventDefault());
  }

  add(files: Iterable<File>, video?: VideoSong, findWords = this.searchLocalLyrics) {
    for (const file of files) {
      const job: SongBook['work'][number] = { name: video?.title ?? file.name, part: 0, videoId: video?.videoId };
      this.work.push(job);
      this.queue = this.queue.then(async () => {
        if (!this.work.includes(job)) return;
        try {
          const controller = new AbortController();
          await addSong(this.audio.ctx, file, (part) => {
            job.part = part;
            job.show?.();
          }, video, findWords ? {
            signal: controller.signal,
            progress: (part) => {
              job.part = part;
              if (job.sync) return job.show?.();
              job.sync = controller;
              this.refresh();
            },
          } : undefined);
          this.work.splice(this.work.indexOf(job), 1);
        } catch (e) {
          if (!(e instanceof ImportError)) console.error('Song import:', e);
          job.problem = PROBLEM[e instanceof ImportError ? e.problem : 'failed'];
        }
        this.refresh();
      });
    }
    this.refresh();
  }

  /** Listens to a stored song once more: to all of it, or only to its strumming. */
  private hear(song: Song, all: boolean): Hearing {
    const { ctx } = this.audio;
    const job: Hearing = { part: 0, done: all ? hearAgain(ctx, song, (part) => {
      job.part = part;
      job.show?.();
    }) : hearStrumming(ctx, song) };
    this.hearing.set(song.id, job);
    const over = () => {
      this.hearing.delete(song.id);
      this.refresh();
    };
    job.done.then(over, (e) => {
      if (!(e instanceof ImportError)) console.error('Song import:', e);
      over();
    });
    return job;
  }

  /** The list, for the sign on the trail. */
  shelf(): HTMLElement[] {
    const list = h('ul', { class: 'songs' });
    const picker = h('input', { type: 'file', accept: 'audio/*,.mp3,.m4a,.wav,.ogg,.flac', multiple: true, hidden: true, on: { change: () => {
      this.add([...(picker.files ?? [])]);
      picker.value = '';
    } } });
    const localLyrics = h('input', { type: 'checkbox', checked: this.searchLocalLyrics, on: { change: () => {
      this.searchLocalLyrics = localLyrics.checked;
    } } });
    const add = button('Add audio', () => picker.click(), 'primary');
    const draw = async () => {
      const songs = await listSongs().catch(() => []);
      const now = this.work.find((job) => !job.problem);
      const busy = this.work.map((job) => {
        const text = h('span', { class: job.problem ? 'problem' : '' });
        if (job === now) {
          const bar = h('i');
          // While I listen only these two change. Rows drawn anew would swallow the clicks on them.
          job.show = () => {
            text.textContent = job.sync ? `Syncing lyrics to vocals, ${Math.round(job.part * 100)}%` : job.part ? `Listening for notes, ${Math.round(job.part * 100)}%` : 'Getting ready. The first song takes a little longer.';
            bar.style.width = `${Math.max(3, job.part * 100)}%`;
          };
          job.show();
          const skip = job.sync && [' ', h('button', { class: 'link', type: 'button', on: { click: () => job.sync!.abort() } }, 'Skip sync')];
          return h('li', { class: 'working' }, h('b', {}, job.name), h('span', {}, text, ...(skip ?? [])), h('div', { class: 'meter' }, bar));
        }
        text.append(job.problem ?? 'Waiting.', ' ', h('button', { class: 'link', type: 'button', on: { click: () => {
          this.work.splice(this.work.indexOf(job), 1);
          void draw();
        } } }, job.problem ? 'Dismiss' : 'Remove'));
        return h('li', { class: 'working' }, h('b', {}, job.name), text);
      });
      const attaching = new Set(this.work.filter((job) => !job.problem).map((job) => job.videoId));
      const rows = songs.filter((song) => !song.videoId || !attaching.has(song.videoId)).map((song) => {
        const open = () => 'beats' in song ? this.open(song) : videoDialog(song, this.refresh, (file, lyrics) => this.add([file], song, lyrics));
        const detail = 'beats' in song ? `${clock(song.seconds)}, ${Math.round(song.bpm)} beats/min${song.originalLyrics ? ' · Auto-synced' : song.lyrics?.some((l) => l.text && l.at !== null) ? ' · Lyrics' : ''}` : 'YouTube';
        return h('li', {}, h('button', { type: 'button', class: 'stop', on: { click: open } },
          h('span', { class: 'stop-name' }, song.title, h('small', {}, detail)),
          saved.stars[keyOf(song)] ? flames(saved.stars[keyOf(song)]!, 18) : null));
      });
      keepFocus(list, () => list.replaceChildren(...busy, ...rows), add);
      if (!busy.length && !rows.length) list.append(h('li', { class: 'empty' }, 'Add a YouTube link to play along with a video, or drop an MP3 here to learn the chords and tune.'));
    };
    this.refresh = () => void draw();
    void draw();
    return [
      list,
      h('label', { class: 'local-lyrics' }, localLyrics, 'Find synced lyrics for local files. Sends title and artist to LRCLIB.'),
      h('footer', { class: 'song-actions' }, picker, button('YouTube link', () => linkDialog(this.refresh, (file, video, lyrics) => this.add([file], video, lyrics))), add),
    ];
  }

  /** The keyboard is on the button that says `on`, to do the same once more. */
  private open(start: Song, on?: 'Play' | 'Listen' | 'Practice it') {
    const { stage } = this;
    let song = start;
    const choice: Choice = this.choices.get(song.id) ?? { part: song.clarity > CLEAR ? 'melody' : 'chords', level: 'easy', strums: 'full', speed: 1, mode: 'beat', section: null };
    this.choices.set(song.id, choice);

    const title = h('input', { class: 'song-title', value: song.title, 'aria-label': 'Song title', maxlength: 80, on: { change: () => keep({ ...song, title: title.value.trim() || song.title }) } });
    const note = h('p', { class: 'song-note', 'aria-live': 'polite' });
    /** The bar that Tab leads to. The arrow keys go on from there, or it would take a hundred Tabs to reach Play. */
    let reached = 0;
    const barButton = (i: number) => grid.children[i]?.querySelector('button');
    const grid: HTMLElement = h('ol', { class: 'bars', 'aria-label': 'Chords, bar by bar', on: {
      focusin: (e) => {
        barButton(reached)!.tabIndex = -1;
        reached = [...grid.children].indexOf((e.target as HTMLElement).closest('li')!);
        barButton(reached)!.tabIndex = 0;
      },
      keydown: (e) => {
        const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4 }[(e as KeyboardEvent).key];
        const to = step && barButton(reached + step);
        if (!to) return;
        e.preventDefault();
        to.focus();
      },
    } });
    const options = h('div', { class: 'options' });
    const fixes = h('div', { class: 'fixes' });
    const again = h('div', { class: 'again' });
    const body = h('div', { class: 'card-body' });
    const pattern = h('div', { class: 'pattern' });
    const wordsTitle = h('summary');
    const words = h('div', { class: 'words' });
    const levelOf = () => (choice.part === 'chords' ? choice.strums : choice.level);
    let nothing = false;
    /** Play or Listen was pressed, and the recording is on its way. */
    let fetching = false;

    /** Nothing is changed or started a second time while the recording is fetched, and no chords or beats while I work them out. */
    const hold = () => {
      const hearing = this.hearing.has(song.id);
      for (const el of [again, options, pattern, lyrics, beats, grid]) el.inert = fetching || (hearing && [pattern, beats, grid].includes(el));
      play.disabled = listen.disabled = nothing || fetching || hearing;
    };

    const keep = (next: Song) => {
      song = next;
      saveSong(next).then(
        (now) => {
          if (!now || now === next) return;
          // Listened to again in another tab.
          song = now;
          offer();
          draw();
        },
        () => (note.textContent = PROBLEM.storage),
      );
    };
    const update = (next: Song) => {
      keep(next);
      draw();
    };

    const pick = <T,>(label: string, values: [T, string][], now: T, set: (v: T) => void) => {
      const group = h('div', { class: 'pick', role: 'group', 'aria-label': label });
      for (const [v, name] of values) group.append(h('button', { type: 'button', 'aria-pressed': String(v === now), on: { click: () => {
        set(v);
        draw();
      } } }, name));
      return h('div', { class: 'option' }, h('span', {}, label), group);
    };
    const choose = (label: string, values: [string, string][], now: string, set: (v: string) => void) => {
      const select = h('select', { 'aria-label': label, on: { change: () => {
        set(select.value);
        draw();
      } } }, ...values.map(([v, name]) => h('option', { value: v, selected: v === now }, name)));
      return h('div', { class: 'option' }, h('span', {}, label), select);
    };

    const draw = () => {
      // The page may be gone by the time the recording is ready or the words are tapped.
      if (body.isConnected) keepFocus(body, redraw);
    };
    const redraw = () => {
      const bars = barsOf(song);
      if (choice.section && choice.section.from >= bars.length) choice.section = null;
      reached = Math.min(reached, bars.length - 1);
      const capo = choice.part === 'chords' ? (song.capo ?? bestCapo(song)) : 0;
      const arrangement = arrange(song, choice.part, levelOf(), choice.section ?? undefined);
      nothing = arrangement.chart.notes.length === 0;

      const parts: [string, string][] = [['', 'Whole song']];
      for (let b = 0; b < bars.length; b += BARS_PER_PART) parts.push([String(b), `Bars ${b + 1} to ${Math.min(bars.length, b + BARS_PER_PART)}`]);
      const auto = bestCapo(song);
      options.replaceChildren(
        pick<Part>('Play', [['chords', 'Chords'], ['melody', 'Tune']], choice.part, (v) => (choice.part = v)),
        choice.part === 'chords'
          ? pick<Level>('Strum', [['easy', 'Each chord'], ['medium', 'Each beat'], ['full', 'Pattern']], choice.strums, (v) => (choice.strums = v))
          : pick<Level>('Level', [['easy', 'Easy'], ['medium', 'Medium'], ['full', 'Full']], choice.level, (v) => (choice.level = v)),
        pick<Choice['mode']>('How', [['wait', 'Note by note'], ['beat', 'With the song']], choice.mode, (v) => (choice.mode = v)),
        ...(choice.mode === 'beat' ? [pick('Speed', [[0.5, '50%'], [0.7, '70%'], [0.85, '85%'], [1, '100%']] as [number, string][], choice.speed, (v) => (choice.speed = v))] : []),
        ...(choice.mode === 'beat' && choice.part === 'chords'
          ? [h('div', { class: 'option' }, h('span', {}, 'Strum difficulty'), strumTiming())] : []),
        choose('Part', parts, choice.section ? String(choice.section.from) : '', (v) => (choice.section = v === '' ? null : { from: Number(v), to: Number(v) + BARS_PER_PART })),
        ...(choice.part === 'chords'
          ? [choose('Capo', [['', auto ? `Best: fret ${auto}` : 'Best: no capo'], ['0', 'No capo'], ...[1, 2, 3, 4, 5, 6, 7].map((n): [string, string] => [String(n), `Fret ${n}`])], song.capo === null ? '' : String(song.capo), (v) => update({ ...song, capo: v === '' ? null : Number(v) }))]
          : []),
      );

      note.textContent = nothing
        ? 'I found nothing to play in this part. Choose another part or level.'
        : choice.part === 'melody' && song.clarity <= CLEAR
          ? 'Other instruments cover the tune in this recording, so expect wrong notes in it. The chords are much more reliable.'
          : choice.part === 'chords'
            ? `${capo ? `Put a capo on fret ${capo}. ` : ''}This is what I heard. Select a bar to change its chord.`
            : 'This is the tune as I heard it, moved to where your hand already is.';
      hold();

      const scroll = body.scrollTop;
      drawPattern();
      drawWords();
      grid.hidden = choice.part !== 'chords';
      grid.replaceChildren(
        ...bars.map((bar, i) => {
          const names = bar.chords.map((c) => (c ? shiftChord(c, -capo) : ''));
          const shown = names.filter((c, k) => k === 0 || c !== names[k - 1]);
          const chosen = !choice.section || (i >= choice.section.from && i < choice.section.to);
          return h('li', { class: chosen ? '' : 'outside' }, h('button', { type: 'button', tabindex: i === reached ? 0 : -1, 'aria-label': `Bar ${i + 1}: ${shown.map((c) => c || 'nothing').join(', ')}`, on: { click: () => this.editBar(song, bar, i, capo, update) } }, h('small', {}, String(i + 1)), ...shown.map((c) => h('b', {}, c || '·'))));
        }),
      );
      body.scrollTop = scroll;

      fixes.replaceChildren(
        ...(song.bpm < 130 ? [button('Beats are too slow', () => update(doubleTempo(song)))] : []),
        ...(song.bpm > 80 ? [button('Beats are too fast', () => update(halveTempo(song)))] : []),
        button('Start bars a beat later', () => update(shiftBars(song))),
        button(`Count ${song.meter === 4 ? 3 : 4} beats per bar`, () => update(setMeter(song, song.meter === 4 ? 3 : 4))),
        button('Work it all out again', ask),
      );
      besideCard(() => {
        if (innerWidth > 1000) return showPreview(this.ui, stage, arrangement.chart.notes.slice(0, 60), { meter: song.meter, pulses: arrangement.pulses }, 620);
        clearPreview(stage);
        stage.onFrame = () => -1;
        stage.setShot({ kind: 'play' }, 0, true);
      });
    };

    const drawPattern = () => {
      pattern.hidden = choice.part !== 'chords' || choice.strums !== 'full';
      if (pattern.hidden) return;
      const bar = strumOf(song);
      const heard = heardStrumOf(song);
      const known = PRESETS[song.meter].filter((p) => p.bar !== heard);
      const own = bar !== heard && !known.some((p) => p.bar === bar);
      const menu: [string, string][] = [...(heard ? [[heard, 'As in the recording'] as [string, string]] : []), ...known.map((p): [string, string] => [p.bar, p.name]), ...(own ? [[bar, 'Your own'] as [string, string]] : [])];
      pattern.replaceChildren(
        strumRow(bar, song.meter, (slot) => update({ ...song, strum: [...bar].map((c, k) => (k === slot ? (c === '.' ? stroke(k) : '.') : c)).join('') })),
        h('div', { class: 'pattern-side' }, choose('Pattern', menu, bar, (v) => update({ ...song, strum: v === heard ? undefined : v })), button('Practice it', () => void practise())),
      );
    };

    const practise = async () => {
      body.inert = true;
      const bar = strumOf(song);
      const capo = song.capo ?? bestCapo(song);
      const names = barsOf(song).map((b) => (b.chords[0] ? shiftChord(b.chords[0], -capo) : ''));
      const seen = new Map<string, number>();
      for (const n of names) if (n) seen.set(n, (seen.get(n) ?? 0) + 1);
      const main = [...seen].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'G';
      // Four bars from the song with as many different chords as possible.
      let run = [main, main, main, main];
      for (let i = 0; i + 4 <= names.length; i++) {
        const four = names.slice(i, i + 4);
        if (four.every(Boolean) && new Set(four).size > new Set(run).size) run = four;
      }
      const common = { kind: 'play' as const, mode: 'beat' as const, bpm: song.bpm, meter: song.meter, capo, chart: '', speeds: [0.5, 0.7, 1] };
      const lesson: Lesson = {
        id: `${keyOf(song)}-strum`,
        name: 'Strumming',
        summary: '',
        steps: [
          { ...common, title: 'The pattern on one chord', text: ['Let your hand swing down and up without ever stopping, also where nothing is played. It only touches the strings where there is an arrow.', `Stay on ${main} and follow the arrows.`], boxes: [main], notes: () => strumChart(bar, song.meter, [main, main, main, main, main, main]) },
          { ...common, title: 'Now change chords', text: ['The same strumming, with a new chord in every bar. If the change is late, keep the hand swinging anyway. The rhythm matters more than a perfect chord.'], boxes: [...new Set(run)], notes: () => strumChart(bar, song.meter, [...run, ...run]) },
        ],
      };
      await new LessonRunner(this.ui, stage, this.audio, lesson, '♪', { exit: 'Back to the song' }).run();
      this.open(song, 'Practice it');
    };

    /** Puts a message with its buttons above the song. */
    const tell = (words: string, buttons?: HTMLElement) => {
      const text = h('p', { tabindex: '-1' }, words);
      again.replaceChildren(text, ...(buttons ? [buttons] : []));
      again.hidden = false;
      return text;
    };
    /** Says so if the song can be heard better by now. */
    const offer = () => {
      if (lacksOnlyStrumming(song)) tell('I now hear the strumming of fast songs better, and everything you corrected stays.', button('Listen again', () => void follow(this.hear(song, false)), 'primary'));
      else tell('Since you added this song I have learned to hear tempo, chords and strumming much better.', button('Listen again', ask, 'primary'));
      again.hidden = song.version === ANALYSIS;
    };
    const ask = () => {
      const asked = document.activeElement as HTMLElement;
      const question = tell(
        'This works out all chords and beats again, so the ones you corrected are lost.',
        h('div', { class: 'fixes' }, button('Go ahead', () => void follow(this.hear(song, true))), button('Keep my corrections', () => {
          offer();
          (asked.isConnected ? asked : again.querySelector('button')!).focus();
        })),
      );
      body.scrollTop = 0;
      question.focus();
    };
    /** Shows how far the listening is, and then the song as I hear it now. The page stays, with whatever is being typed in it. */
    const follow = async (job: Hearing) => {
      const text = tell('');
      job.show = () => (text.textContent = `Listening to the song again${job.part ? `, ${Math.round(job.part * 100)}%` : '.'}`);
      job.show();
      body.scrollTop = 0;
      text.focus();
      draw();
      try {
        song = (await job.done) ?? song;
        if (document.activeElement === text) card.focus({ preventScroll: true });
        offer();
      } catch (e) {
        text.textContent = PROBLEM[e instanceof ImportError ? e.problem : 'failed'];
      }
      draw();
    };

    const text = h('textarea', { rows: 6, 'aria-label': 'Words of the song', placeholder: 'Paste the words here. A chord sheet, with chords above the words, finds its place in the song by itself. So does an .lrc file.', on: {
      paste: () => look.replaceChildren(),
      drop: (e) => {
        const file = [...((e as DragEvent).dataTransfer?.files ?? [])].find((f) => /\.(lrc|txt)$/i.test(f.name));
        if (!file) return;
        e.preventDefault();
        // Anywhere else a dropped file is a song.
        e.stopPropagation();
        look.replaceChildren();
        void file.text().then((sheet) => (text.value = sheet));
      },
    } });
    const look = h('p');
    /** What was in the box before a found version took its place, and that version. */
    let own = '';
    let given = '';
    const find = findLyrics(() => song, (found, remark) => {
      if (text.value !== given) own = text.value;
      text.value = found;
      given = text.value;
      look.replaceChildren(remark, ...(own ? [' ', h('button', { class: 'link', type: 'button', on: { click: () => {
        text.value = own;
        look.replaceChildren();
        text.focus();
      } } }, 'Bring back your own words')] : []));
      adding.open = true;
      wordsTitle.focus();
      words.scrollIntoView({ block: 'nearest' });
    });
    const adding = h('details', { name: 'words' }, wordsTitle, words);
    const drawWords = () => {
      const lines = song.lyrics ?? [];
      const loose = lines.some((l) => l.at === null);
      find.hidden = lines.length > 0;
      wordsTitle.textContent = lines.length ? `Lyrics, ${lines.filter((l) => l.text).length} lines${loose ? ', not in time yet' : ''}` : 'Add lyrics';
      // Drawn again, the box would lose the cursor.
      if (!lines.length && words.contains(text)) return;
      const move = (by: number) => update({ ...song, lyrics: lines.map((l) => ({ ...l, at: l.at === null ? null : Math.max(0, l.at + by) })) });
      const autoSync = async () => {
        const aligned = await syncLyrics(song.id, lines);
        if (!aligned || !body.isConnected || song.lyrics !== lines) return;
        update({ ...song, lyrics: aligned, originalLyrics: song.originalLyrics ?? lines });
      };
      const restore = () => {
        const { originalLyrics, ...rest } = song;
        if (originalLyrics) update({ ...rest, lyrics: originalLyrics });
      };
      words.replaceChildren(
        ...(lines.length
          ? [
              h('p', {}, loose ? 'These words have no times. Play the song once and tap at the start of every line.' : song.originalLyrics ? 'Auto-synced to this recording. You can restore the original times.' : 'Match English lyrics to the vocals on this device. Your original timing is saved.'),
              h('div', { class: 'fixes' },
                !loose && !song.originalLyrics ? button('Auto-sync lyrics', () => void autoSync(), 'primary') : null,
                song.originalLyrics ? button('Restore original timing', restore) : null,
                button('Tap the lines in time', () => void tap(), loose ? 'primary' : 'plain'), ...(loose ? [] : [button('Half a second earlier', () => move(-0.5)), button('Half a second later', () => move(0.5))]), button('Remove the words', () => {
                const { lyrics: _, originalLyrics: _original, ...rest } = song;
                text.value = look.textContent = '';
                update(rest);
              })),
            ]
          : [look, text, h('div', { class: 'fixes' }, button('Use these words', () => {
              const timed = timeLyrics(text.value, song);
              if (timed.length) update({ ...song, lyrics: timed });
              else text.focus();
            }), h('p', { class: 'about' }, 'They stay on this computer.'))]),
      );
    };
    /** Whether the player left the page, or opened a bar, while the recording was fetched. */
    const elsewhere = () => {
      const dialog = document.querySelector('dialog');
      // Not before, or the keyboard would not find back to the bar.
      dialog?.addEventListener('close', draw);
      return dialog !== null || !body.isConnected;
    };
    const tap = async () => {
      note.textContent = 'One moment, getting the recording ready.';
      try {
        const recording = await recordingOf(this.audio.ctx, song, 0, song.seconds, 1);
        if (elsewhere()) return;
        const timed = await tapLines(this.audio, recording, song.lyrics ?? []);
        if (timed) update({ ...song, lyrics: timed });
        else draw();
      } catch (e) {
        draw();
        note.textContent = PROBLEM[e instanceof ImportError ? e.problem : 'failed'];
      }
    };

    const make = async (speed: number): Promise<Piece> => {
      const a = arrange(song, choice.part, levelOf(), choice.section ?? undefined);
      const lyrics = (song.lyrics ?? []).flatMap(({ text, at }) => (at === null || at < a.start - 6 || at >= a.end ? [] : [{ text, beat: ((at - a.start) * song.bpm) / 60 }]));
      const recording = choice.mode === 'beat' ? await recordingOf(this.audio.ctx, song, a.start, a.end, speed) : undefined;
      return { title: song.title, mode: choice.mode, chart: a.chart, bpm: song.bpm, meter: song.meter, capo: a.capo, pulses: a.pulses, ...(lyrics.length ? { lyrics } : {}), ...(recording ? { recording } : {}) };
    };
    const go = async (straight: 'play' | 'listen') => {
      fetching = true;
      hold();
      note.textContent = 'One moment, getting the recording ready.';
      const speed = choice.mode === 'beat' ? choice.speed : 1;
      try {
        // If the recording will not open, this page says so. The lesson then finds it ready.
        await make(speed);
      } catch (e) {
        fetching = false;
        draw();
        note.textContent = PROBLEM[e instanceof ImportError ? e.problem : 'failed'];
        (straight === 'play' ? play : listen).focus();
        return;
      }
      if (elsewhere()) return void (fetching = false);
      const lesson: Lesson = {
        id: keyOf(song),
        name: song.title,
        summary: '',
        steps: [{ kind: 'play', title: song.title, text: [], mode: choice.mode, bpm: song.bpm, chart: '', make }],
      };
      await new LessonRunner(this.ui, stage, this.audio, lesson, '♪', { straight, speed, exit: 'Back to the song' }).run();
      this.open(song, straight === 'play' ? 'Play' : 'Listen');
    };

    let sure = false;
    const remove = h('button', { class: 'link', type: 'button', on: { click: () => {
      if (!sure) {
        sure = true;
        remove.textContent = 'Really delete this song?';
        return;
      }
      for (const id of [keyOf(song), `${keyOf(song)}-strum`]) {
        delete saved.stars[id];
        delete saved.bestScore[id];
      }
      save();
      void deleteSong(song.id).finally(this.leave);
    } } }, 'Delete song');
    const play = button('Play', () => void go('play'), 'primary');
    const listen = button('Listen', () => void go('listen'));

    const lyrics = h('div', { class: 'get-words' }, adding, find);
    const beats = h('details', {}, h('summary', {}, 'Beats or bars sound off?'), fixes);
    body.append(again, options, pattern, lyrics, beats, note, grid);
    const card = h(
      'section',
      { class: 'sign card song', tabindex: '-1', 'aria-label': 'Your song' },
      h('header', {}, h('span', { class: 'marker' }, '♪'), h('span', { class: 'lesson-name' }, 'Your song'), h('button', { class: 'link', type: 'button', on: { click: this.leave } }, 'All songs')),
      title,
      body,
      h('footer', {}, h('div', { class: 'actions' }, remove, song.videoId ? button('Video', () => watchVideo(song.videoId!, song.title)) : null, listen, play)),
    );
    this.ui.replaceChildren(card);
    stage.guitar.show(null, saved.settings.lefty);
    offer();
    draw();
    const hearing = this.hearing.get(song.id);
    if (hearing) void follow(hearing);
    else if (on) [...this.ui.querySelectorAll('button')].find((b) => b.textContent === on)!.focus();
    else card.focus({ preventScroll: true });
  }

  private editBar(song: Song, bar: Bar, index: number, capo: number, update: (song: Song) => void) {
    const half = song.meter === 4;
    let where = half && bar.chords[0] !== bar.chords[2] ? 1 : 0;
    const spans: [string, number, number][] = [['Whole bar', 0, song.meter], ['First half', 0, 2], ['Second half', 2, 2]];
    const oldName = () => shiftChord(bar.chords[spans[where]![1]] ?? '', -capo);
    const m = /^([A-G]#?)(.*)$/.exec(oldName());
    let root = m?.[1] ?? 'C';
    let kind = m?.[2] ?? '';

    const places = h('div', { class: 'pick' });
    const roots = h('div', { class: 'pick roots', role: 'group', 'aria-label': 'Root note' });
    const kinds = h('div', { class: 'pick', role: 'group', 'aria-label': 'Kind of chord' });
    const all = h('input', { type: 'checkbox' });
    const allLabel = h('span');
    const press = (label: string, on: boolean, click: () => void) => h('button', { type: 'button', 'aria-pressed': String(on), on: { click: () => {
      click();
      keepFocus(dialog, draw);
    } } }, label);
    const draw = () => {
      places.replaceChildren(...spans.map(([label], i) => press(label, i === where, () => (where = i))));
      roots.replaceChildren(...ROOTS.map((r) => press(r, r === root, () => (root = r))));
      kinds.replaceChildren(...KINDS.map(([k, label]) => press(label, k === kind, () => (kind = k))));
      allLabel.textContent = oldName() ? `Change every ${oldName()} in the song` : 'Change every silent bar in the song';
    };
    const apply = (name: string) => {
      const [, offset, count] = spans[where]!;
      // First, so that the keyboard is back on the bar when that is drawn anew.
      dialog.close();
      update(changeChord(song, bar.from + offset, count, name && shiftChord(name, capo), all.checked));
    };
    const dialog: HTMLDialogElement = h(
      'dialog',
      { class: 'sign settings', 'aria-label': `Chord in bar ${index + 1}` },
      h('h2', {}, `Bar ${index + 1}`),
      half ? places : null,
      roots,
      kinds,
      h('label', { class: 'field' }, allLabel, all),
      h('div', { class: 'actions' }, button('No chord', () => apply('')), button('Cancel', () => dialog.close()), button('Use this chord', () => apply(root + kind), 'primary')),
    );
    dialog.addEventListener('close', () => dialog.remove());
    draw();
    document.body.append(dialog);
    dialog.showModal();
  }
}
