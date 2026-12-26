const nameOf = (e: Element) => e.tagName + (e.getAttribute('aria-label') ?? e.textContent!).split(':')[0];

/** For a `redraw` that builds the controls in `root` anew: the keyboard goes back to the one it was on, or to `next` when that is gone. */
export function keepFocus(root: HTMLElement, redraw: () => void, next?: HTMLElement) {
  const held = document.activeElement;
  if (!held || !root.contains(held)) return redraw();
  const name = nameOf(held);
  const alike = () => [...root.querySelectorAll<HTMLElement>('button, select')].filter((e) => nameOf(e) === name);
  const which = alike().indexOf(held as HTMLElement);
  const home = held.closest('details')?.querySelector('summary') ?? next;
  redraw();
  if (!held.isConnected) (alike()[which] ?? home)?.focus({ preventScroll: true });
}
