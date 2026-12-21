/**
 * Display preferences chosen in the accessibility menu. They only add classes to <html>; the rules
 * are in globals.css. Kept in this browser, and shared with other open tabs and the projector.
 */
export const A11Y_KEY = 'klk-a11y';

/** Text sizes, in percent. */
export const TEXT_STEPS = [100, 115, 130, 150] as const;

export interface A11yPrefs {
  /** Index into TEXT_STEPS. */
  text: number;
  contrast: boolean;
  links: boolean;
  font: boolean;
  lines: boolean;
  still: boolean;
}

export const A11Y_DEFAULT: A11yPrefs = {
  text: 0,
  contrast: false,
  links: false,
  font: false,
  lines: false,
  still: false,
};

export function readA11y(): A11yPrefs {
  try {
    const saved = JSON.parse(localStorage.getItem(A11Y_KEY) ?? '{}') as Partial<A11yPrefs>;
    const text = Number(saved.text);
    return {
      text: Number.isInteger(text) && text > 0 && text < TEXT_STEPS.length ? text : 0,
      contrast: saved.contrast === true,
      links: saved.links === true,
      font: saved.font === true,
      lines: saved.lines === true,
      still: saved.still === true,
    };
  } catch {
    return A11Y_DEFAULT;
  }
}

export function saveA11y(p: A11yPrefs) {
  try {
    localStorage.setItem(A11Y_KEY, JSON.stringify(p));
  } catch {
    // Storage is blocked: the choice holds until the page is closed.
  }
}

export function applyA11y(p: A11yPrefs) {
  const c = document.documentElement.classList;
  TEXT_STEPS.forEach((_, i) => c.toggle(`a11y-text-${i}`, i > 0 && p.text === i));
  c.toggle('a11y-contrast', p.contrast);
  c.toggle('a11y-links', p.links);
  c.toggle('a11y-font', p.font);
  c.toggle('a11y-lines', p.lines);
  c.toggle('a11y-still', p.still);
}
