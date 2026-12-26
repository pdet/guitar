import type { AudioEngine } from '../audio/engine';
import { applyTaps, type LyricLine } from '../import/lyrics';
import { button, h } from './dom';

/** Plays the song while the player taps at the start of every line. Resolves with the timed lines, or null when given up. */
export function tapLines(audio: AudioEngine, recording: AudioBuffer, lines: LyricLine[]): Promise<LyricLine[] | null> {
  return new Promise((resolve) => {
    const times: number[] = [];
    const sung = lines.filter((l) => l.text);
    const track = audio.track();
    let zero = 0;
    const before = h('p', { class: 'tap-old' });
    const now = h('p', { class: 'tap-now', 'aria-live': 'polite' });
    const after = h('p', { class: 'tap-old' });
    const draw = () => {
      before.textContent = sung[times.length - 1]?.text ?? '';
      now.textContent = sung[times.length]?.text ?? 'That was the last line.';
      after.textContent = sung[times.length + 1]?.text ?? '';
      tapper.disabled = !zero || times.length >= sung.length;
      undo.disabled = !times.length;
      done.disabled = !times.length;
    };
    const tap = () => {
      if (!zero || times.length >= sung.length) return;
      times.push(Math.max(0, audio.now - zero - audio.outputDelay));
      draw();
    };
    const start = button('Start the song', () => {
      start.hidden = true;
      tapper.hidden = false;
      zero = audio.now + 0.2;
      track.recording(recording, zero);
      draw();
      tapper.focus();
    }, 'primary');
    const tapper = button('This line starts now', tap, 'primary');
    const undo = button('Take back', () => {
      times.pop();
      draw();
    });
    const done = button('Done', () => finish(applyTaps(lines, times, recording.duration)));
    const finish = (result: LyricLine[] | null) => {
      answer = result;
      dialog.close();
    };
    let answer: LyricLine[] | null = null;
    const dialog = h(
      'dialog',
      { class: 'sign settings tap', 'aria-label': 'Tap the lines in time' },
      h('h2', {}, 'Tap the lines in time'),
      h('p', {}, 'Press the button, or the space bar, at the moment each line begins.'),
      lines.some((l) => l.at !== null) ? h('p', {}, 'You can stop after a line or two. The rest then moves along with them.') : null,
      h('div', { class: 'tap-lines' }, before, now, after),
      h('div', { class: 'tap-main' }, start, tapper),
      h('div', { class: 'actions' }, button('Cancel', () => finish(null)), undo, done),
    );
    dialog.addEventListener('close', () => {
      track.stop();
      dialog.remove();
      resolve(answer);
    });
    dialog.addEventListener('keydown', (e) => {
      if (e.code !== 'Space' || !zero || e.repeat) return;
      e.preventDefault();
      tap();
    });
    // A focused button would also answer to the release of the space bar.
    dialog.addEventListener('keyup', (e) => {
      if (e.code === 'Space' && zero) e.preventDefault();
    });
    tapper.hidden = true;
    draw();
    document.body.append(dialog);
    dialog.showModal();
  });
}
