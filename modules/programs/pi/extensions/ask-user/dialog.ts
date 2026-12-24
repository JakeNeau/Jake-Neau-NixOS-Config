import {
  getMarkdownTheme,
  type ExtensionContext,
  type Theme,
} from "@earendil-works/pi-coding-agent";
import {
  type Focusable,
  Input,
  Key,
  type KeybindingsManager,
  Markdown,
  matchesKey,
  ScrollView,
  type TUI,
  truncateToWidth,
  visibleWidth,
  wrapTextWithAnsi,
} from "@earendil-works/pi-tui";

import { styleCodeSpans } from "./code-spans.ts";
import { type AskUserParams, normalizeAskUserParams } from "./core.ts";
import { dialogLayout, windowStart } from "./dialog-layout.ts";
import {
  activePreview,
  createDialogState,
  type DialogAction,
  type DialogEvent,
  type DialogMode,
  type DialogState,
  reduceDialogState,
} from "./dialog-state.ts";

const FREE_FORM_LABEL = "Type a free-form answer...";
const CLARIFICATION_LABEL = "Ask a clarifying question...";
const PASTE_START = "\x1b[200~";
const QUESTION_CUT = " … enlarge the terminal to read the full question";
const MIN_PANEL_WIDTH = 8;

export class AskUserDialog implements Focusable {
  private state: DialogState;
  private input = new Input();
  private readonly params: AskUserParams;
  private readonly tui: TUI;
  private readonly theme: Theme;
  private readonly keybindings: KeybindingsManager;
  private readonly done: (event: DialogEvent) => void;
  private readonly previews: Map<string, Markdown>;
  private _focused = false;
  private previewScrollable = false;

  constructor(
    params: AskUserParams,
    tui: TUI,
    theme: Theme,
    keybindings: KeybindingsManager,
    done: (event: DialogEvent) => void,
  ) {
    this.params = params;
    this.tui = tui;
    this.theme = theme;
    this.keybindings = keybindings;
    this.done = done;
    this.previews = new Map(
      params.options.flatMap(({ preview }) =>
        preview ? [[preview, new Markdown(preview, 0, 0, getMarkdownTheme())]] : []
      ),
    );
    this.state = createDialogState(params.options.length);
  }

  get focused(): boolean {
    return this._focused;
  }

  set focused(value: boolean) {
    this._focused = value;
    this.input.focused = value && this.state.mode !== "menu";
  }

  handleInput(data: string): void {
    if (this.state.mode !== "menu") {
      if (this.keybindings.matches(data, "tui.select.confirm")) {
        this.apply({ type: "enter" });
      } else if (this.keybindings.matches(data, "tui.select.cancel")) {
        this.apply({ type: "escape" });
      } else {
        // Input deletes pasted line breaks, which would join the words around them
        this.input.handleInput(data.startsWith(PASTE_START) ? data.replace(/[\r\n]+/g, " ") : data);
        this.apply({ type: "input", value: this.input.getValue() });
      }
      return;
    }

    if (this.previewScrollable && matchesKey(data, Key.ctrlAlt("j"))) {
      this.apply({ type: "scroll-preview", delta: 1 });
    } else if (this.previewScrollable && matchesKey(data, Key.ctrlAlt("k"))) {
      this.apply({ type: "scroll-preview", delta: -1 });
    } else if (this.keybindings.matches(data, "tui.select.up")) this.apply({ type: "up" });
    else if (this.keybindings.matches(data, "tui.select.down")) this.apply({ type: "down" });
    else if (this.keybindings.matches(data, "tui.select.confirm")) this.apply({ type: "enter" });
    else if (this.keybindings.matches(data, "tui.select.cancel")) this.apply({ type: "escape" });
  }

  private apply(action: DialogAction): void {
    const previousMode = this.state.mode;
    const previousSelectedIndex = this.state.selectedIndex;
    const transition = reduceDialogState(this.state, action);
    this.state = transition.state;

    if (previousSelectedIndex !== this.state.selectedIndex) {
      this.previewScrollable = false;
    }
    if (previousMode === "menu" && this.state.mode !== "menu") {
      // a reused Input would let undo restore text from the other row
      this.input = new Input();
    }
    this.input.focused = this._focused && this.state.mode !== "menu";

    if (transition.event) this.done(transition.event);
    else this.tui.requestRender();
  }

  render(width: number): string[] {
    const renderWidth = Math.max(1, width);
    const question = this.wrap(styleCodeSpans(this.params.question, this.theme, "text"), renderWidth);
    const rows = this.menuRows(renderWidth);
    const menu = rows.flat();
    const layout = dialogLayout(this.tui.terminal.rows, {
      question: question.length,
      menu: menu.length,
      help: this.helpLines("menu", renderWidth).length,
      preview: this.longestPreview(renderWidth),
    });
    const { selectedIndex } = this.state;
    const selected = { start: rows.slice(0, selectedIndex).flat().length, length: rows[selectedIndex]!.length };
    const firstMenuLine = windowStart(selected, menu.length, layout.menu);

    const border = this.theme.fg("accent", "─".repeat(renderWidth));
    const top = [
      border,
      ...question.slice(0, layout.question),
      question.length > layout.question ? this.theme.fg("dim", QUESTION_CUT) : "",
      ...menu.slice(firstMenuLine, firstMenuLine + layout.menu),
      menu.length > layout.menu ? this.theme.fg("dim", `  (${selectedIndex + 1}/${rows.length})`) : "",
      ...this.renderPreview(renderWidth, layout.preview),
    ];
    const bottom = [...this.helpLines(this.state.mode, renderWidth), border];
    const filler = Array<string>(Math.max(0, layout.height - top.length - bottom.length)).fill("");
    return [...top, ...filler, ...bottom].map((line) => truncateToWidth(line, renderWidth, ""));
  }

  private menuRows(width: number): string[][] {
    const labels = [
      ...this.params.options.map(({ label }, index) => `${index + 1}. ${label}`),
      FREE_FORM_LABEL,
      CLARIFICATION_LABEL,
    ];
    return labels.map((label, index) => {
      const selected = index === this.state.selectedIndex;
      if (selected && this.state.mode !== "menu") {
        return this.input.render(Math.max(1, width - 2)).map((line) => this.selectedLine(`  ${line}`, width));
      }
      return this.menuRow(label, selected, width);
    });
  }

  private menuRow(label: string, selected: boolean, width: number): string[] {
    const styled = styleCodeSpans(label, this.theme, selected ? "accent" : "text");
    return wrapTextWithAnsi(styled, Math.max(1, width - 2)).map((line, index) =>
      selected ? this.selectedLine(`${index === 0 ? "> " : "  "}${line}`, width) : `  ${line}`
    );
  }

  private selectedLine(line: string, width: number): string {
    const clipped = truncateToWidth(line, width, "");
    const padded = clipped + " ".repeat(Math.max(0, width - visibleWidth(clipped)));
    return this.theme.bg("selectedBg", this.theme.fg("accent", padded));
  }

  private helpLines(mode: DialogMode, width: number): string[] {
    const confirm = this.keybindings.getKeys("tui.select.confirm").join("/");
    const cancel = this.keybindings.getKeys("tui.select.cancel").join("/");
    const help = mode === "menu"
      ? `↑↓ navigate • ${confirm} select • ${cancel} cancel`
      : `${confirm} submit • ${cancel} back`;
    return this.wrap(this.theme.fg("dim", help), width);
  }

  private wrap(text: string, width: number): string[] {
    return wrapTextWithAnsi(text, Math.max(1, width - 1)).map((line) => ` ${line}`);
  }

  private longestPreview(width: number): number {
    if (width < MIN_PANEL_WIDTH) return 0;
    return Math.max(0, ...[...this.previews.values()].map((preview) => preview.render(width - 4).length));
  }

  private renderPreview(width: number, height: number): string[] {
    const markdown = this.previews.get(activePreview(this.params.options, this.state) ?? "");
    if (!markdown || height === 0) {
      this.previewScrollable = false;
      this.state = { ...this.state, previewOffset: 0 };
      return [];
    }

    const contentWidth = width - 4;
    const fullWidthLines = markdown.render(contentWidth);
    this.previewScrollable = fullWidthLines.length > height;

    const viewport = new ScrollView(markdown, {
      scrollbar: this.previewScrollable ? "always" : "hidden",
      scrollbarTrackStyle: (text) => this.theme.fg("borderMuted", text),
      scrollbarThumbStyle: (text) => this.theme.fg("accent", text),
    });
    const viewportHeight = Math.min(height, fullWidthLines.length);
    const layoutWidth = this.previewScrollable ? contentWidth - 1 : contentWidth;
    const contentHeight = markdown.render(layoutWidth).length;
    viewport.updateLayout(contentHeight, viewportHeight, () => {});
    viewport.scrollTo(this.state.previewOffset, { disableFollow: true });
    const rendered = viewport.render(contentWidth);
    this.state = { ...this.state, previewOffset: viewport.scrollTop };

    const visible = rendered.slice(viewport.scrollTop, viewport.scrollTop + viewportHeight);
    const content = this.previewScrollable
      ? this.paintScrollbar(visible, contentWidth, contentHeight, viewport)
      : visible;

    const hint = this.previewScrollable ? " ctrl+alt+j/k scroll preview " : "";
    const lines = [this.panelBorder("┌", " Preview ", "┐", width)];

    for (const renderedLine of content) {
      const clipped = truncateToWidth(renderedLine, contentWidth, "");
      const padding = " ".repeat(Math.max(0, contentWidth - visibleWidth(clipped)));
      lines.push(
        this.theme.fg("borderMuted", "│ ")
          + clipped
          + padding
          + this.theme.fg("borderMuted", " │"),
      );
    }
    lines.push(this.panelBorder("└", hint, "┘", width));
    return lines;
  }

  private panelBorder(left: string, title: string, right: string, width: number): string {
    const clipped = truncateToWidth(title, width - 3, "");
    const line = "─".repeat(width - 3 - visibleWidth(clipped));
    return this.theme.fg("borderMuted", `${left}─${clipped}${line}${right}`);
  }

  private paintScrollbar(
    lines: string[],
    width: number,
    contentHeight: number,
    viewport: ScrollView,
  ): string[] {
    const height = lines.length;
    const thumbHeight = Math.max(
      Math.min(2, height),
      Math.min(height, Math.round((height * height) / contentHeight)),
    );
    const maxOffset = Math.max(0, contentHeight - height);
    const maxThumbTop = height - thumbHeight;
    const thumbTop = maxOffset === 0
      ? 0
      : Math.round((viewport.scrollTop / maxOffset) * maxThumbTop);

    return lines.map((line, index) => {
      const clipped = truncateToWidth(line, width - 1, "");
      const padding = " ".repeat(Math.max(0, width - 1 - visibleWidth(clipped)));
      const scrollbar = index >= thumbTop && index < thumbTop + thumbHeight
        ? viewport.scrollbarThumbStyle("┃")
        : viewport.scrollbarTrackStyle("│");
      return clipped + padding + scrollbar;
    });
  }

  invalidate(): void {
    this.input.invalidate();
    for (const preview of this.previews.values()) preview.invalidate();
  }
}

export async function runAskUserTui(
  params: AskUserParams,
  ctx: ExtensionContext,
  signal?: AbortSignal,
): Promise<DialogEvent> {
  if (signal?.aborted) return { type: "cancelled" };

  const normalized = normalizeAskUserParams(params);
  const message = normalized.question.trim().split("\n", 1)[0]!;
  let finish: ((event: DialogEvent) => void) | undefined;
  const abort = () => finish?.({ type: "cancelled" });
  signal?.addEventListener("abort", abort, { once: true });

  try {
    return await ctx.ui.custom<DialogEvent>((tui, theme, keybindings, done) => {
      finish = done;
      return new AskUserDialog(normalized, tui, theme, keybindings, done);
    }, { blocked: { kind: "question", message } });
  } finally {
    signal?.removeEventListener("abort", abort);
  }
}
