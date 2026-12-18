const SKIPPED_TYPES = [
  'checkbox',
  'radio',
  'file',
  'color',
  'range',
  'button',
  'submit',
  'reset',
  'hidden',
  'image',
];
const ENTRY_FIELDS = `input:not(:is(${SKIPPED_TYPES.map((t) => `[type="${t}"]`).join(', ')})):not([disabled]):not([readonly]), select:not([disabled])`;

/** Marks a hint this module set, so a hint written in a template is never overwritten. */
const AUTO = 'data-auto-enterkeyhint';

function fieldsOf(form: HTMLFormElement): HTMLElement[] {
  return Array.from(form.querySelectorAll<HTMLElement>(ENTRY_FIELDS)).filter(
    (el) => !el.closest('[hidden]'),
  );
}

function nextFieldOf(field: HTMLElement): HTMLElement | null {
  const form = field.closest('form');
  if (!form) return null;
  const fields = fieldsOf(form);
  const at = fields.indexOf(field);
  return at >= 0 ? (fields[at + 1] ?? null) : null;
}

/** The action key a field should show: Search, Next (another field follows in its form) or Done. */
export function enterKeyHintFor(field: HTMLInputElement): 'search' | 'next' | 'done' {
  if (field.type === 'search') return 'search';
  return nextFieldOf(field) ? 'next' : 'done';
}

/**
 * Gives every text field the right action key on the on-screen keyboard and makes it behave:
 * a field with another field after it in its form shows "Next" and Enter moves focus there,
 * the last field shows "Done" (or "Search" for a search box) and Enter submits as usual.
 * A template's own `enterkeyhint` wins. Fields outside a form keep their own Enter handler.
 */
export function installEnterKeyHints(doc: Document = document): () => void {
  const onFocusIn = (event: Event): void => {
    const field = event.target;
    if (!(field instanceof HTMLInputElement) || !field.matches(ENTRY_FIELDS)) return;
    if (field.hasAttribute('enterkeyhint') && !field.hasAttribute(AUTO)) return;
    field.setAttribute('enterkeyhint', enterKeyHintFor(field));
    field.setAttribute(AUTO, '');
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    const field = event.target;
    if (event.key !== 'Enter' || event.isComposing || event.shiftKey) return;
    if (!(field instanceof HTMLInputElement) || field.getAttribute('enterkeyhint') !== 'next') {
      return;
    }
    const next = nextFieldOf(field);
    if (!next) return;
    event.preventDefault();
    next.focus();
  };
  doc.addEventListener('focusin', onFocusIn);
  doc.addEventListener('keydown', onKeyDown, true);
  return () => {
    doc.removeEventListener('focusin', onFocusIn);
    doc.removeEventListener('keydown', onKeyDown, true);
  };
}
