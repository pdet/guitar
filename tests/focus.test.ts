import { afterEach, describe, expect, it, vi } from 'vitest';
import { keepFocus } from '../src/ui/focus';

/**
 * Just enough of a page, where a name in brackets is a select and any other a button. Presses the control `held`, which has
 * all of them built anew, or only given new names. Returns where the keyboard is then.
 */
function press(before: string[], held: number, after: string[], { section = true, anew = true } = {}) {
  const doc: { activeElement: object | null } = { activeElement: null };
  const make = (label: string, place = -1) => {
    const control = {
      tagName: label.startsWith('[') ? 'SELECT' : 'BUTTON',
      isConnected: true,
      label,
      place,
      getAttribute: () => control.label.replace(/[[\]]/g, ''),
      closest: () => (section ? { querySelector: () => summary } : null),
      focus: () => (doc.activeElement = control),
    };
    return control;
  };
  const summary: object = make('summary');
  const next = make('next');
  let controls = before.map(make);
  doc.activeElement = controls[held]!;
  vi.stubGlobal('document', doc);
  const root = {
    contains: (e: (typeof controls)[number]) => controls.includes(e),
    querySelectorAll: (tags: string) => controls.filter((c) => tags.split(', ').includes(c.tagName.toLowerCase())),
  };
  const redraw = () => {
    if (!anew) return controls.forEach((c, i) => (c.label = after[i]!));
    for (const c of controls) c.isConnected = false;
    controls = after.map(make);
  };
  keepFocus(root as unknown as HTMLElement, redraw, next as unknown as HTMLElement);
  const { label, place, isConnected } = doc.activeElement as (typeof controls)[number];
  return isConnected ? `${label}${place < 0 ? '' : ` at ${place}`}` : 'nowhere';
}

describe('the keyboard, when the controls are built anew', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('stays on the control, also when that says something else now', () => {
    expect(press(['Beat 1 &: no stroke', 'Beat 2: down'], 0, ['Beat 1 &: up', 'Beat 2: down'])).toBe('Beat 1 &: up at 0');
    expect(press(['Chords', 'Tune', 'Capo'], 1, ['Speed', 'Chords', 'Tune'])).toBe('Tune at 2');
  });

  it('stays on the right one of two with the same name', () => {
    expect(press(['Song', 'Song', 'Other'], 1, ['Song', 'Song', 'Other'])).toBe('Song at 1');
    expect(press(['Pattern', '[Pattern]'], 1, ['Pattern', '[Pattern]'])).toBe('[Pattern] at 1');
    expect(press(['Pattern', '[Pattern]'], 0, ['[Pattern]', 'Pattern'])).toBe('Pattern at 1');
  });

  it('goes to the heading of the section when the control is gone, and without a section to what comes next', () => {
    expect(press(['Beats are too slow', 'Beats are too fast'], 0, ['Beats are too fast'])).toBe('summary');
    expect(press(['Dismiss'], 0, [], { section: false })).toBe('next');
  });

  it('is left alone when the control was not built anew', () => {
    expect(press(['Delete song'], 0, ['Really delete this song?'], { anew: false })).toBe('Really delete this song? at 0');
  });
});
