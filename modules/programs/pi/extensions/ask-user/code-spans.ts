import type { Theme, ThemeColor } from "@earendil-works/pi-coding-agent";

/**
 * Styles backtick code spans and leaves all other text literal. Pi's Markdown component would drop
 * characters from labels such as `__init__.py` and `src/*.ts`.
 */
export function styleCodeSpans(text: string, theme: Theme, color: ThemeColor): string {
  return text
    .split(/`([^`\n]+)`/)
    // bold, because the themes give code and the selected row the same color
    .map((part, index) => (index % 2 === 1 ? theme.fg("mdCode", theme.bold(part)) : theme.fg(color, part)))
    .join("");
}
