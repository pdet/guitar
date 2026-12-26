import { matchVocals } from '../import/sync';
import { loadFile } from '../import/library';
import type { LyricLine } from '../import/lyrics';
import { button, h } from './dom';

/** Cancel closes the worker as well, even while the model is running. */
export async function syncLyrics(id: string, lines: LyricLine[]): Promise<LyricLine[] | null> {
  const status = h('p', { role: 'status' }, 'Preparing the recording…');
  const fill = h('i');
  const cancel = button('Cancel', () => dialog.close());
  const dialog = h('dialog', { class: 'sign settings', 'aria-label': 'Auto-sync lyrics' },
    h('h2', {}, 'Auto-sync lyrics'), status, h('div', { class: 'meter' }, fill),
    h('div', { class: 'actions' }, cancel));
  document.body.append(dialog);
  dialog.showModal();
  const controller = new AbortController();
  let result: LyricLine[] | null = null;
  const closed = new Promise<void>((done) => dialog.addEventListener('close', () => {
    controller.abort();
    dialog.remove();
    done();
  }, { once: true }));
  const fail = (message: string) => {
    status.textContent = message;
    cancel.textContent = 'Close';
  };
  try {
    const file = await loadFile(id).catch(() => null);
    if (!file) throw new Error('Missing audio');
    status.textContent = 'Loading the English voice model on this device…';
    const aligned = await matchVocals(file, lines, controller.signal, (part) => {
      const percent = Math.round(part * 100);
      fill.style.width = percent + '%';
      status.textContent = `Matching words to the vocals, ${percent}%`;
    });
    if (!dialog.open) return null;
    if (aligned) {
      result = aligned;
      dialog.close();
    } else fail('Too few words matched the vocals reliably. I kept your timing. Try tapping the first line instead.');
  } catch (error) {
    fail(error instanceof Error ? error.message : 'Could not read the recording. Your timing is unchanged.');
  }
  await closed;
  return result;
}
