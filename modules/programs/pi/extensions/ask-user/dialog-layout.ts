const MAX_PREVIEW_LINES = 16;
const MIN_MENU_LINES = 3;
/** The top and bottom borders, the row under the question, and the row under the menu. */
const FRAME_LINES = 4;
const PANEL_BORDER_LINES = 2;
/** Pi's own rows: one transcript row, the widget row, a three-row footer, and one spare row. */
const ROWS_FOR_PI = 6;
/** Above this share of the terminal, a preview may only take MIN_PREVIEW_LINES. */
const PREVIEW_SHARE = 0.6;
const MIN_PREVIEW_LINES = 6;

export interface DialogLines {
  question: number;
  menu: number;
  help: number;
  /** The longest preview of any option, or 0. */
  preview: number;
}

export interface DialogLayout {
  question: number;
  menu: number;
  preview: number;
  height: number;
}

/**
 * Line counts that fit the terminal. No input depends on the selection, so the dialog keeps one
 * height while the user moves. The preview shrinks first, then the menu, then the question.
 */
export function dialogLayout(terminalRows: number, lines: DialogLines): DialogLayout {
  const maxHeight = terminalRows - ROWS_FOR_PI;
  const fixed = FRAME_LINES + lines.help;
  const question = Math.min(lines.question, Math.max(1, maxHeight - fixed - Math.min(lines.menu, MIN_MENU_LINES)));
  const menu = Math.min(lines.menu, Math.max(1, maxHeight - fixed - question));

  const text = fixed + question + menu;
  const sharedRoom = Math.floor(terminalRows * PREVIEW_SHARE) - text - PANEL_BORDER_LINES;
  const freeRoom = maxHeight - text - PANEL_BORDER_LINES;
  const previewRoom = Math.min(freeRoom, Math.max(sharedRoom, MIN_PREVIEW_LINES));
  const preview = Math.max(0, Math.min(lines.preview, MAX_PREVIEW_LINES, previewRoom));
  return { question, menu, preview, height: preview > 0 ? text + PANEL_BORDER_LINES + preview : text };
}

/** The first line of a window of `height` lines, centered on the selected row where the list allows it. */
export function windowStart(selected: { start: number; length: number }, total: number, height: number): number {
  const linesAbove = Math.max(0, Math.floor((height - selected.length) / 2));
  return Math.max(0, Math.min(selected.start - linesAbove, total - height));
}
