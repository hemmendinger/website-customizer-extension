import { createElement } from '../../../ui/dom.ts';
import type { LiveOptions } from '../../../ui/live-options.ts';
import {
  EFFORT_SHORTCUTS,
  type EffortShortcut,
  type EffortStepperOptions,
  effortStepperInfo,
} from '../features/effort-stepper/settings.ts';

const ALT_NOTE = 'Chrome on Windows may move the focus to its menu button when you let go of Alt.';

const SHORTCUT_TEXTS: Readonly<Record<EffortShortcut, { readonly label: string; readonly note?: string }>> = {
  'alt-shift-arrows': { label: 'Alt + Shift + ↑ / ↓' },
  'alt-arrows': { label: 'Alt + ↑ / ↓', note: ALT_NOTE },
  'alt-page-keys': { label: 'Alt + Page Up / Page Down', note: ALT_NOTE },
  none: { label: 'No shortcut' },
};

export function createEffortArrowsPart(
  options: LiveOptions<EffortStepperOptions>,
  signal: AbortSignal,
): HTMLElement {
  const radios = EFFORT_SHORTCUTS.map((shortcut) => {
    const radio = createElement('input', {
      type: 'radio',
      name: 'effort-shortcut',
      value: shortcut,
      onchange: () => options.change((now) => ({ ...now, shortcut })),
    });
    return { shortcut, radio, element: createChoice(radio, shortcut) };
  });

  options.stored.subscribe((stored) => {
    for (const { shortcut, radio } of radios) radio.checked = shortcut === stored.shortcut;
  }, signal);

  return createElement(
    'section',
    {},
    createElement('h3', { textContent: effortStepperInfo.title }),
    createElement('p', { textContent: effortStepperInfo.description }),
    createElement(
      'fieldset',
      {},
      createElement('legend', { textContent: 'Keyboard shortcut' }),
      ...radios.map(({ element }) => element),
    ),
  );
}

function createChoice(radio: HTMLInputElement, shortcut: EffortShortcut): HTMLElement {
  const { label, note } = SHORTCUT_TEXTS[shortcut];
  const choice = createElement('div', {}, createElement('label', { className: 'choice' }, radio, label));
  if (note !== undefined) {
    const id = `effort-shortcut-${shortcut}-note`;
    radio.setAttribute('aria-describedby', id);
    choice.append(createElement('p', { id, className: 'note', textContent: note }));
  }
  return choice;
}
