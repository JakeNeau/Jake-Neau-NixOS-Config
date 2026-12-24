import type { AgentToolResult, Theme, ThemeColor } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";

import { styleCodeSpans } from "./code-spans.ts";
import { type AskUserDetails, type AskUserParams, savedOptions } from "./core.ts";

/** The fields of Pi's tool render context that the rows read. Pi does not export the full type. */
interface RowContext {
  args: Partial<AskUserParams>;
  executionStarted: boolean;
  isPartial: boolean;
}

/** Shows the question only while its arguments stream, because the open dialog and the result row show it afterward. */
export function renderAskUserCall(args: Partial<AskUserParams>, theme: Theme, context: RowContext): Text {
  const title = theme.fg("toolTitle", theme.bold("ask_user"));
  const streaming = context.isPartial && !context.executionStarted;
  return rows([title, ...(streaming ? questionRows(args, theme) : [])]);
}

export function renderAskUserResult(
  result: AgentToolResult<AskUserDetails>,
  { expanded }: { expanded: boolean },
  theme: Theme,
  context: RowContext,
): Text {
  const { details } = result;
  // Pi stores empty details for a failed call
  if (!details?.status) return rows([...questionRows(context.args, theme), theme.fg("error", errorText(result, expanded))]);
  return rows([
    styleCodeSpans(details.question, theme, "text"),
    ...optionRows(details, expanded, theme),
    theme.fg("text", outcomeLine(details)),
  ]);
}

export function renderReopenedAnswer(details: AskUserDetails, outputPad: number, theme: Theme): Text {
  return rows([styleCodeSpans(details.question, theme, "dim"), theme.fg("text", outcomeLine(details))], outputPad);
}

function rows(lines: string[], outputPad = 0): Text {
  return new Text(lines.join("\n"), outputPad, 0);
}

/** Empty while the question has not arrived, and for a malformed one that validation rejects. */
function questionRows({ question }: Partial<AskUserParams>, theme: Theme): string[] {
  return typeof question === "string" ? [styleCodeSpans(question, theme, "text")] : [];
}

function optionRows(details: AskUserDetails, expanded: boolean, theme: Theme): string[] {
  return savedOptions(details.options).flatMap(({ label, preview }, index) => {
    const chosen = index + 1 === details.index;
    const color: ThemeColor = chosen ? "accent" : "muted";
    const row = styleCodeSpans(`${chosen ? "> " : "  "}${index + 1}. ${label}`, theme, color);
    return expanded && preview ? [row, theme.fg("dim", preview.replace(/^/gm, "     "))] : [row];
  });
}

function errorText(result: AgentToolResult<unknown>, expanded: boolean): string {
  const error = result.content.map((part) => (part.type === "text" ? part.text : "")).join("\n");
  // Pi repeats every argument after this heading
  return expanded ? error : error.split("\n\nReceived arguments:")[0]!;
}

/** Omits the instructions to the model that the result text of a clarification or an unavailable dialog carries. */
function outcomeLine(details: AskUserDetails): string {
  if (details.status === "cancelled") return "User cancelled the question.";
  if (details.status === "unavailable") return "Question UI is unavailable in this mode.";
  if (details.status === "clarification") return `User asked: ${details.clarification}`;
  if (details.source === "free-form") return `User wrote: ${details.answer}`;
  return `User selected option ${details.index}: ${details.answer}`;
}
