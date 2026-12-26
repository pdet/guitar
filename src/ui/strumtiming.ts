import { save, saved } from '../progress';
import { h } from './dom';

export function strumTiming() {
  const group = h('div', { class: 'pick', role: 'group', 'aria-label': 'Strum difficulty' });
  for (const level of ['Easy', 'Medium', 'Hard'] as const) {
    const choice = h('button', { type: 'button', 'aria-pressed': String(saved.settings.strumDifficulty === level), on: {
      click: () => {
        saved.settings.strumDifficulty = level;
        save();
        for (const option of group.children) option.setAttribute('aria-pressed', String(option === choice));
      },
    } }, level);
    group.append(choice);
  }
  return group;
}
