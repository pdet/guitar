import { apart, guessNames, LookupError, lookUp, type Found, type LookupProblem } from '../import/findlyrics';
import type { Song } from '../import/song';
import { h } from './dom';
import './findlyrics.css';

const PROBLEM: Record<LookupProblem, string> = {
  offline: 'You seem to be offline. Connect to the internet and search again, or paste the words yourself.',
  silent: 'lrclib.net gives no answer right now. Try again later, or paste the words yourself.',
  busy: 'lrclib.net asks for a break.',
  strange: 'lrclib.net sent something I cannot read. Try again later, or paste the words yourself.',
  nothing: 'No lyrics found. Check the spelling, or try fewer words.',
  instrumental: 'This is listed as an instrumental, without words.',
};

export const clock = (seconds: number) => `${Math.floor(Math.round(seconds) / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`;

/** What to know about a version before using it. */
function remarkOn(found: Found, seconds: number) {
  if (!found.timed) return 'Have a look at these words before you use them. They have no times yet, so you tap them in time afterwards.';
  if (!apart(found, seconds)) return 'Have a look at these words before you use them. They come with their times.';
  const length = found.seconds ? `This version is ${clock(found.seconds)} long and your recording ${clock(seconds)}` : 'I do not know how long this version is';
  return `Have a look at these words before you use them. ${length}, so the times may not fit. If they do not, tap the first line or two in time afterwards.`;
}

/** Looks the words up on the internet, but only when the player says so. `use` gets the version that was chosen. */
export function findLyrics(song: () => Song, use: (words: string, remark: string) => void): HTMLDetailsElement {
  const title = h('input', { maxlength: 100, autocomplete: 'off', spellcheck: 'false' });
  const artist = h('input', { maxlength: 100, autocomplete: 'off', spellcheck: 'false' });
  const status = h('p', { role: 'status' });
  const list = h('ul', { class: 'found' });
  /** The search that is on its way. A later one takes its place. */
  let asking = '';
  let guessed = '';

  const row = (found: Found) =>
    h('li', {}, h('button', { type: 'button', on: { click: () => use(found.words, remarkOn(found, song().seconds)) } },
      h('b', { dir: 'auto' }, found.title),
      h('span', {}, found.seconds ? clock(found.seconds) : ''),
      h('small', { dir: 'auto' }, found.artist),
      h('small', {}, found.timed ? 'With times' : 'Words only')));

  const search = async () => {
    const [name, by] = [title.value.trim(), artist.value.trim()];
    if (!name) return title.focus();
    const mine = `${name}\n${by}`;
    if (mine === asking) return;
    asking = mine;
    list.replaceChildren();
    status.textContent = 'Searching.';
    try {
      const all = await lookUp(name, by, song().seconds);
      if (mine !== asking) return;
      status.textContent = `${all.length === 1 ? 'One version' : `${all.length} versions`} found. Your recording is ${clock(song().seconds)} long${all.length === 1 ? '' : ', so versions of about that length come first'}.`;
      list.replaceChildren(...all.map(row));
      status.scrollIntoView();
    } catch (e) {
      if (!(e instanceof LookupError)) throw e;
      if (mine !== asking) return;
      const minutes = Math.ceil(e.wait / 60);
      status.textContent = PROBLEM[e.problem] + (minutes ? ` Search again in ${e.wait <= 10 ? 'a few seconds' : minutes === 1 ? 'a minute' : `${minutes} minutes`}.` : '');
      status.scrollIntoView({ block: 'nearest' });
    } finally {
      if (mine === asking) asking = '';
    }
  };

  const guess = () => {
    guessed = song().title;
    const names = guessNames(guessed);
    title.value = names.title;
    artist.value = names.artist;
  };
  const panel = h('details', { name: 'words', on: { toggle: () => {
    if (!panel.open) return;
    if (song().title !== guessed || (!title.value && !artist.value)) guess();
    panel.scrollIntoView({ block: 'nearest' });
  } } },
    h('summary', {}, 'Find lyrics'),
    h('form', { class: 'lookup', on: { submit: (e) => {
      e.preventDefault();
      void search();
    } } },
      h('label', {}, 'Title', title),
      h('label', {}, 'Artist', artist),
      h('button', { class: 'btn primary', type: 'submit' }, 'Search')),
    h('p', { class: 'about' }, 'Search sends this title and artist to lrclib.net, a free collection of lyrics.'),
    status,
    list);
  return panel;
}
