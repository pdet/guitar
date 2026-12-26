type Child = Node | string | null | undefined | false;
type Props = { class?: string; on?: Record<string, (e: Event) => void> } & Record<string, unknown>;

/** Tiny element builder: h('button', { class: 'x', on: { click } }, 'Label'). */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'on') for (const [type, fn] of Object.entries(value as object)) el.addEventListener(type, fn);
    else if (value === true) el.setAttribute(key, '');
    else if (value !== false && value !== undefined && value !== null) el.setAttribute(key, String(value));
  }
  for (const c of children) if (c) el.append(c);
  return el;
}

const SVG = 'http://www.w3.org/2000/svg';
export function s(tag: string, attrs: Record<string, string | number>, ...children: Child[]): SVGElement {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  for (const c of children) if (c) el.append(c);
  return el;
}

export function button(label: string, onClick: () => void, kind: 'primary' | 'plain' = 'plain') {
  return h('button', { class: `btn ${kind}`, type: 'button', on: { click: onClick } }, label);
}

const FLAME = 'M12 1c1 4 6 6.5 6 13a6 6 0 0 1-12 0c0-3 1.500-4.500 2.500-6.500C9.500 9.500 10 10 11 10c1.500-2 0-5.500 1-9z';

/** Rating out of three flames. */
export function flames(count: number, size = 18) {
  const row = h('span', { class: 'flames', role: 'img', 'aria-label': `${count} of 3 flames` });
  for (let i = 0; i < 3; i++) {
    row.append(s('svg', { viewBox: '0 0 24 24', width: size, height: size, class: i < count ? 'on' : 'off' }, s('path', { d: FLAME })));
  }
  return row;
}
