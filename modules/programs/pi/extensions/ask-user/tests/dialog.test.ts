import assert from "node:assert/strict";
import { test } from "node:test";

import {
  type ExtensionContext,
  getMarkdownTheme,
  initTheme,
  type Theme,
} from "@earendil-works/pi-coding-agent";
import {
  CURSOR_MARKER,
  KeybindingsManager,
  Markdown,
  stripTerminalSequences,
  type TUI,
  TUI_KEYBINDINGS,
  visibleWidth,
} from "@earendil-works/pi-tui";

import { AskUserDialog, runAskUserTui } from "../dialog.ts";
import type { DialogEvent } from "../dialog-state.ts";

const SCROLL_DOWN = "\x1b\n";
const SCROLL_DOWN_REPEAT = "\x1b[106;7:2u";
const SCROLL_UP = "\x1b\x0b";
const DOWN = "\x1b[B";
const CTRL_C = "\x03";
const UNDO = "\x1f";
const PASTE = "\x1b[200~first line\r\nsecond line\x1b[201~";

initTheme();

const theme = {
  fg: (_color: string, text: string) => text,
  bg: (_color: string, text: string) => text,
  bold: (text: string) => text,
} as unknown as Theme;

function createDialog(
  options: Array<{ label: string; preview?: string }>,
  { question = "Choose one.", rows = 100, keybindings = new KeybindingsManager(TUI_KEYBINDINGS), dialogTheme = theme } = {},
) {
  let renderRequests = 0;
  const events: DialogEvent[] = [];
  const terminal = { rows };
  const tui = {
    terminal,
    requestRender: () => {
      renderRequests += 1;
    },
  } as unknown as TUI;
  const dialog = new AskUserDialog(
    { question, options },
    tui,
    dialogTheme,
    keybindings,
    (event) => events.push(event),
  );

  return {
    dialog,
    events,
    terminal,
    renderRequests: () => renderRequests,
  };
}

function plain(lines: string[]): string[] {
  return lines.map((line) => stripTerminalSequences(line));
}

function previewContent(lines: string[]): string[] {
  const rendered = plain(lines);
  const top = rendered.findIndex((line) => line.startsWith("┌─ Preview "));
  if (top < 0) return [];
  const bottom = rendered.findIndex((line, index) => index > top && line.startsWith("└"));
  assert.ok(bottom > top);
  return rendered.slice(top + 1, bottom);
}

function codePreview(prefix: string, lineCount = 28): string {
  const lines = Array.from(
    { length: lineCount },
    (_, index) => `${prefix}-${String(index + 1).padStart(2, "0")}`,
  );
  return `\`\`\`text\n${lines.join("\n")}\n\`\`\``;
}

test("short previews render without scrolling controls or markers", () => {
  const { dialog } = createDialog([
    { label: "First", preview: "**Compact** preview." },
    { label: "Second" },
  ]);
  const rendered = plain(dialog.render(60));

  assert.ok(rendered.some((line) => line.includes("Compact")));
  assert.ok(!rendered.some((line) => line.includes("scroll preview")));
  assert.ok(!rendered.some((line) => line.includes("preview truncated")));
  assert.ok(!rendered.some((line) => line.includes("┃")));
  assert.ok(previewContent(rendered).length <= 16);
});

test("long previews scroll through every line and move the scrollbar", () => {
  const { dialog, renderRequests } = createDialog([
    { label: "First", preview: codePreview("line") },
    { label: "Second" },
  ]);
  const initial = plain(dialog.render(52));
  const initialPanel = previewContent(initial);
  const initialThumb = initialPanel.findIndex((line) => line.includes("┃"));

  assert.ok(initial.some((line) => line.includes("ctrl+alt+j/k scroll preview")));
  assert.ok(initialPanel.some((line) => line.includes("line-01")));
  assert.ok(!initialPanel.some((line) => line.includes("line-28")));
  assert.equal(initialPanel.length, 16);
  assert.ok(initialThumb >= 0);

  const reached = new Set(
    initialPanel.flatMap((line) => line.match(/line-\d{2}/g) ?? []),
  );
  let bottom = initialPanel;
  for (let index = 0; index < 80; index++) {
    dialog.handleInput(SCROLL_DOWN);
    bottom = previewContent(dialog.render(52));
    for (const line of bottom) {
      for (const marker of line.match(/line-\d{2}/g) ?? []) reached.add(marker);
    }
  }
  const bottomThumb = bottom.findIndex((line) => line.includes("┃"));
  assert.ok(bottom.some((line) => line.includes("line-28")));
  assert.equal(reached.size, 28);
  assert.ok(bottomThumb > initialThumb);
  assert.equal(renderRequests(), 80);

  const boundedBottom = previewContent(dialog.render(52));
  dialog.handleInput(SCROLL_DOWN);
  assert.deepEqual(previewContent(dialog.render(52)), boundedBottom);

  dialog.handleInput(SCROLL_UP);
  assert.notDeepEqual(previewContent(dialog.render(52)), boundedBottom);

  for (let index = 0; index < 80; index++) dialog.handleInput(SCROLL_UP);
  assert.deepEqual(previewContent(dialog.render(52)), initialPanel);
});

test("repeated scroll keys apply one row per event", () => {
  const options = [
    { label: "First", preview: codePreview("repeat") },
    { label: "Second" },
  ];
  const once = createDialog(options).dialog;
  const twice = createDialog(options).dialog;
  once.render(52);
  twice.render(52);

  once.handleInput(SCROLL_DOWN);
  twice.handleInput(SCROLL_DOWN);
  twice.handleInput(SCROLL_DOWN_REPEAT);

  assert.notDeepEqual(previewContent(once.render(52)), previewContent(twice.render(52)));
});

test("changing options resets the preview to its first row", () => {
  const { dialog } = createDialog([
    { label: "First", preview: codePreview("first") },
    { label: "Second", preview: codePreview("second") },
  ]);
  dialog.render(52);
  for (let index = 0; index < 12; index++) dialog.handleInput(SCROLL_DOWN);
  assert.ok(!previewContent(dialog.render(52)).some((line) => line.includes("first-01")));

  dialog.handleInput("\x1b[B");
  const second = previewContent(dialog.render(52));
  assert.ok(second.some((line) => line.includes("second-01")));
  assert.ok(!second.some((line) => line.includes("second-28")));
});

test("resize reflow clamps the offset and restores overflow from the top", () => {
  const preview = `START ${"word ".repeat(110)} END`;
  const { dialog } = createDialog([
    { label: "First", preview },
    { label: "Second" },
  ]);

  const narrow = plain(dialog.render(24));
  assert.ok(narrow.some((line) => line.includes("ctrl+alt+j/k")));
  for (let index = 0; index < 80; index++) dialog.handleInput(SCROLL_DOWN);
  assert.ok(previewContent(dialog.render(24)).some((line) => line.includes("END")));

  const wide = plain(dialog.render(100));
  assert.ok(!wide.some((line) => line.includes("ctrl+alt+j/k")));
  assert.ok(previewContent(wide).some((line) => line.includes("START")));

  const narrowAgain = plain(dialog.render(24));
  assert.ok(narrowAgain.some((line) => line.includes("ctrl+alt+j/k")));
  assert.ok(previewContent(narrowAgain).some((line) => line.includes("START")));
});

test("overflow layout reserves the scrollbar column before wrapping", () => {
  const width = 32;
  const contentWidth = width - 4;
  let preview = "";
  let fullLines: string[] = [];
  let reservedLines: string[] = [];

  for (let words = 40; words < 400; words++) {
    preview = `${"wrap ".repeat(words)}END`;
    fullLines = new Markdown(preview, 0, 0, getMarkdownTheme()).render(contentWidth);
    reservedLines = new Markdown(preview, 0, 0, getMarkdownTheme()).render(contentWidth - 1);
    if (fullLines.length > 16 && reservedLines.length > fullLines.length) break;
  }

  assert.ok(fullLines.length > 16);
  assert.ok(reservedLines.length > fullLines.length);

  const { dialog } = createDialog([
    { label: "First", preview },
    { label: "Second" },
  ]);
  dialog.render(width);
  for (let index = 0; index < 200; index++) dialog.handleInput(SCROLL_DOWN);
  const rendered = dialog.render(width);

  assert.ok(previewContent(rendered).some((line) => line.includes("END")));
  assert.ok(rendered.every((line) => visibleWidth(line) <= width));
});

test("preview keys are routed only for overflowing menu previews", () => {
  const long = createDialog([
    { label: "First", preview: codePreview("route") },
    { label: "Second" },
  ]);
  long.dialog.handleInput(SCROLL_DOWN);
  assert.equal(long.renderRequests(), 0);
  long.dialog.render(52);
  long.dialog.handleInput(SCROLL_DOWN);
  assert.equal(long.renderRequests(), 1);
  long.dialog.handleInput("\x1b[B");
  long.dialog.handleInput("\r");
  assert.deepEqual(long.events, [{ type: "selected", index: 1 }]);

  const short = createDialog([
    { label: "First", preview: "Short." },
    { label: "Second" },
  ]);
  short.dialog.render(52);
  short.dialog.handleInput(SCROLL_DOWN);
  assert.equal(short.renderRequests(), 0);

  const editing = createDialog([
    { label: "First", preview: codePreview("edit") },
    { label: "Second" },
  ]);
  editing.dialog.render(52);
  editing.dialog.handleInput("\x1b[B");
  editing.dialog.handleInput("\x1b[B");
  editing.dialog.handleInput("\r");
  editing.dialog.handleInput("A free answer");
  editing.dialog.handleInput("\r");
  assert.deepEqual(editing.events, [{ type: "free-form", value: "A free answer" }]);
});

test("narrow renders stay within the terminal width", () => {
  const { dialog } = createDialog([
    { label: "First", preview: codePreview("narrow") },
    { label: "Second" },
  ]);

  dialog.render(32);
  for (let index = 0; index < 12; index++) dialog.handleInput(SCROLL_DOWN);
  assert.ok(!previewContent(dialog.render(32)).some((line) => line.includes("narrow-01")));

  for (let width = 1; width < 8; width++) {
    const rendered = dialog.render(width);
    assert.ok(rendered.every((line) => visibleWidth(line) <= width));
    assert.ok(!plain(rendered).some((line) => line.includes("ctrl+alt+j/k")));
  }

  assert.ok(previewContent(dialog.render(32)).some((line) => line.includes("narrow-01")));
});

test("runAskUserTui renders a label with a bare carriage return on one row", async () => {
  let rendered: string[] = [];
  const ctx = {
    ui: {
      custom: async (factory: (...args: unknown[]) => AskUserDialog) => {
        const tui = { terminal: { rows: 100 }, requestRender: () => {} };
        rendered = plain(factory(tui, theme, new KeybindingsManager(TUI_KEYBINDINGS), () => {}).render(60));
        return { type: "cancelled" };
      },
    },
  } as unknown as ExtensionContext;

  await runAskUserTui({ question: "Choose one.", options: [{ label: "First\rpart" }, { label: "Second" }] }, ctx);
  assert.ok(rendered.some((line) => line.includes("1. Firstpart")));
});

test("ctrl+c cancels from the menu", () => {
  const { dialog, events } = createDialog([{ label: "First" }, { label: "Second" }]);

  dialog.handleInput(CTRL_C);

  assert.deepEqual(events, [{ type: "cancelled" }]);
});

test("ctrl+c leaves an input row before it cancels", () => {
  const { dialog, events } = createDialog([{ label: "First" }, { label: "Second" }]);
  dialog.handleInput(DOWN);
  dialog.handleInput(DOWN);
  dialog.handleInput("\r");

  dialog.handleInput(CTRL_C);
  assert.deepEqual(events, []);
  assert.ok(plain(dialog.render(80)).some((line) => line.startsWith("> Type a free-form answer...")));

  dialog.handleInput(CTRL_C);
  assert.deepEqual(events, [{ type: "cancelled" }]);
});

test("configured select keys move, cancel, and appear in the help row", () => {
  const keybindings = new KeybindingsManager(TUI_KEYBINDINGS, {
    "tui.select.down": ["down", "ctrl+n"],
    "tui.select.cancel": "ctrl+q",
  });
  const { dialog, events } = createDialog([{ label: "First" }, { label: "Second" }], { keybindings });

  dialog.handleInput("\x0e");
  const rendered = plain(dialog.render(80));
  dialog.handleInput("\x11");

  assert.ok(rendered.some((line) => line.startsWith("> 2. Second")));
  assert.ok(rendered.includes(" ↑↓ navigate • enter select • ctrl+q cancel"));
  assert.deepEqual(events, [{ type: "cancelled" }]);
});

test("the help row names the default keys of the menu and of an input row", () => {
  const { dialog } = createDialog([{ label: "First" }, { label: "Second" }]);
  assert.ok(plain(dialog.render(80)).includes(" ↑↓ navigate • enter select • escape/ctrl+c cancel"));

  dialog.handleInput(DOWN);
  dialog.handleInput(DOWN);
  dialog.handleInput("\r");

  assert.ok(plain(dialog.render(80)).includes(" enter submit • escape/ctrl+c back"));
});

test("runAskUserTui reports the first line of the question as the blocked status", async () => {
  let reported: unknown;
  const ctx = {
    ui: {
      custom: async (_factory: unknown, options: unknown) => {
        reported = options;
        return { type: "cancelled" };
      },
    },
  } as unknown as ExtensionContext;
  const question = "\nKeep\r both?\n\nCallers depend on it.\nRecommendation: keep";

  await runAskUserTui({ question, options: [{ label: "Yes" }, { label: "No" }] }, ctx);

  assert.deepEqual(reported, { blocked: { kind: "question", message: "Keep both?" } });
});

test("a pasted line break becomes a space and does not submit", () => {
  const { dialog, events } = createDialog([{ label: "First" }, { label: "Second" }]);
  dialog.handleInput(DOWN);
  dialog.handleInput(DOWN);
  dialog.handleInput("\r");

  dialog.handleInput(PASTE);
  assert.deepEqual(events, []);

  dialog.handleInput("\r");
  assert.deepEqual(events, [{ type: "free-form", value: "first line second line" }]);
});

test("undo does not restore text from the other input row", () => {
  const { dialog, events } = createDialog([{ label: "First" }, { label: "Second" }]);
  dialog.handleInput(DOWN);
  dialog.handleInput(DOWN);
  dialog.handleInput("\r");
  dialog.handleInput("discarded");
  dialog.handleInput("\x1b");
  dialog.handleInput(DOWN);
  dialog.handleInput("\r");

  dialog.handleInput(UNDO);
  dialog.handleInput("\r");

  assert.deepEqual(events, []);
});

const manyOptions = Array.from({ length: 12 }, (_, index) => ({
  label: `Option ${index + 1} keeps the current module layout and moves the shared helper into its own file`,
}));

test("the selected row stays visible in a dialog that fits the terminal", () => {
  for (const rows of [16, 24, 36, 65]) {
    for (const width of [40, 80, 120]) {
      const { dialog } = createDialog(manyOptions, { rows });
      for (let index = 0; index < 14; index++) {
        const rendered = plain(dialog.render(width));
        assert.ok(rendered.length <= rows - 6, `${rendered.length} rows at ${width}x${rows}`);
        assert.ok(rendered.some((line) => line.startsWith("> ")), `row ${index} at ${width}x${rows}`);
        assert.ok(rendered.at(-1)!.startsWith("─"));
        dialog.handleInput(DOWN);
      }
    }
  }
});

test("a windowed menu shows the position of the selected row", () => {
  const { dialog } = createDialog(manyOptions, { rows: 24 });
  dialog.handleInput(DOWN);
  dialog.handleInput(DOWN);

  assert.ok(plain(dialog.render(60)).includes("  (3/14)"));
});

test("the dialog keeps its height and menu position on every row and in an input row", () => {
  const { dialog } = createDialog([
    { label: "SQLite", preview: codePreview("sql", 10) },
    { label: "Postgres" },
    { label: "Redis", preview: "One line." },
  ], { rows: 36 });
  const heights: number[] = [];
  const firstOptionLines: number[] = [];
  const record = () => {
    const rendered = plain(dialog.render(100));
    heights.push(rendered.length);
    firstOptionLines.push(rendered.findIndex((line) => line.includes("1. SQLite")));
  };

  for (let index = 0; index < 5; index++) {
    record();
    dialog.handleInput(DOWN);
  }
  dialog.handleInput("\r");
  record();

  assert.deepEqual(heights, [21, 21, 21, 21, 21, 21]);
  assert.deepEqual(firstOptionLines, [3, 3, 3, 3, 3, 3]);
});

test("a preview that the terminal shortens still scrolls to its last line", () => {
  const { dialog } = createDialog([
    { label: "First", preview: codePreview("line", 10) },
    { label: "Second" },
  ], { rows: 24 });
  assert.ok(!previewContent(dialog.render(60)).some((line) => line.includes("line-10")));

  for (let index = 0; index < 20; index++) dialog.handleInput(SCROLL_DOWN);

  assert.ok(previewContent(dialog.render(60)).some((line) => line.includes("line-10")));
});

test("the dialog follows a terminal resize", () => {
  const { dialog, terminal } = createDialog(manyOptions, { rows: 50 });
  const original = dialog.render(60);

  terminal.rows = 24;
  assert.equal(dialog.render(60).length, 18);

  terminal.rows = 50;
  assert.deepEqual(dialog.render(60), original);
});

test("the input row stays inside a windowed menu", () => {
  const { dialog } = createDialog(manyOptions, { rows: 24 });
  dialog.focused = true;
  for (let index = 0; index < 13; index++) dialog.handleInput(DOWN);
  dialog.handleInput("\r");

  const rendered = dialog.render(60);

  assert.equal(rendered.length, 18);
  assert.ok(rendered.some((line) => line.includes(CURSOR_MARKER)));
});

test("a question that is too long says so and leaves the options visible", () => {
  const question = Array.from({ length: 40 }, (_, index) => `Reason ${index + 1}.`).join("\n");
  const { dialog } = createDialog([{ label: "First" }, { label: "Second" }], { question, rows: 24 });

  const rendered = plain(dialog.render(80));

  assert.equal(rendered.length, 18);
  assert.ok(rendered.includes(" … enlarge the terminal to read the full question"));
  assert.ok(rendered.some((line) => line.startsWith("> 1. First")));
});

test("code spans lose their backticks and other Markdown stays literal", () => {
  const { dialog, events } = createDialog(
    [{ label: "1. Keep `foo_bar` in __init__.py" }, { label: "# **/*.ts and a lone ` mark" }],
    { question: "Move `shared` to **core**?" },
  );

  const rendered = plain(dialog.render(80)).map((line) => line.trimEnd());
  dialog.handleInput("\r");

  assert.equal(rendered[1], " Move shared to **core**?");
  assert.equal(rendered[3], "> 1. 1. Keep foo_bar in __init__.py");
  assert.equal(rendered[4], "  2. # **/*.ts and a lone ` mark");
  assert.deepEqual(events, [{ type: "selected", index: 0 }]);
});

test("text after a code span keeps the color of the selected row", () => {
  const dialogTheme = {
    fg: (color: string, text: string) => `<${color}>${text}</>`,
    bg: (_color: string, text: string) => text,
    bold: (text: string) => `*${text}*`,
  } as unknown as Theme;
  const { dialog } = createDialog([{ label: "Use `foo` now" }, { label: "Second" }], { dialogTheme });

  const row = dialog.render(200).find((line) => line.includes("foo"));

  assert.ok(row?.includes("<accent>1. Use </><mdCode>*foo*</><accent> now</>"));
});
