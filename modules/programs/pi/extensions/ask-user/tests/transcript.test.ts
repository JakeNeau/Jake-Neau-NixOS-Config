import assert from "node:assert/strict";
import { test } from "node:test";

import type { Theme } from "@earendil-works/pi-coding-agent";
import type { Text } from "@earendil-works/pi-tui";

import type { AskUserDetails } from "../core.ts";
import { renderAskUserCall, renderAskUserResult } from "../transcript.ts";
import { answered, clarification, question } from "./entries.ts";

const theme = { fg: (_color: string, text: string) => text, bold: (text: string) => text } as unknown as Theme;
const streaming = { args: question, isPartial: true, executionStarted: false };
const finished = { args: question, isPartial: false, executionStarted: true };
const malformed = { question: 3, options: "none" } as never;

function lines(component: Text): string[] {
  return component.render(100).map((line) => line.trimEnd());
}

function resultLines(details: unknown, { expanded = false, text = "", context = finished } = {}): string[] {
  const result = { content: [{ type: "text" as const, text }], details: details as AskUserDetails };
  return lines(renderAskUserResult(result, { expanded }, theme, context));
}

test("the call shows its question only while the arguments stream", () => {
  assert.deepEqual(lines(renderAskUserCall(question, theme, streaming)), ["ask_user", question.question]);
  assert.deepEqual(lines(renderAskUserCall(question, theme, { ...streaming, executionStarted: true })), ["ask_user"]);
  assert.deepEqual(lines(renderAskUserCall(question, theme, finished)), ["ask_user"]);
});

test("a call with missing or malformed arguments shows its title", () => {
  assert.deepEqual(lines(renderAskUserCall({}, theme, streaming)), ["ask_user"]);
  assert.deepEqual(lines(renderAskUserCall(malformed, theme, streaming)), ["ask_user"]);
});

test("a selected answer shows the question, the options, and the outcome", () => {
  assert.deepEqual(resultLines(answered), [
    "Which database should this service use?",
    "  1. PostgreSQL",
    "> 2. SQLite",
    "User selected option 2: SQLite",
  ]);
});

test("each other status has its own outcome line", () => {
  const outcome = (details: object) => resultLines({ ...question, answer: null, ...details }).at(-1);

  assert.equal(outcome({ status: "answered", source: "free-form", answer: "MySQL" }), "User wrote: MySQL");
  assert.equal(outcome({ status: "cancelled" }), "User cancelled the question.");
  assert.equal(outcome({ status: "unavailable" }), "Question UI is unavailable in this mode.");
});

test("a clarification shows the user's words without the instructions to the model", () => {
  const rendered = resultLines(clarification, { text: "User asked: Why? Do not call ask_user to repeat the question." });

  assert.equal(rendered.at(-1), "User asked: Does it need concurrent writes?");
  assert.ok(!rendered.join("\n").includes("Do not call ask_user"));
});

test("previews appear only in the expanded row", () => {
  const details = { ...answered, options: [{ label: "PostgreSQL", preview: "a\nb" }, { label: "SQLite" }] };

  assert.deepEqual(resultLines(details).slice(1, 3), ["  1. PostgreSQL", "> 2. SQLite"]);
  assert.deepEqual(resultLines(details, { expanded: true }).slice(1, 5), ["  1. PostgreSQL", "     a", "     b", "> 2. SQLite"]);
});

test("options saved as strings show their labels", () => {
  const rendered = resultLines({ ...answered, options: ["PostgreSQL", "SQLite"] });

  assert.deepEqual(rendered.slice(1, 3), ["  1. PostgreSQL", "> 2. SQLite"]);
});

test("a failed call shows the question and the error without the repeated arguments", () => {
  const text = "Validation failed for tool \"ask_user\":\n  - options: too few\n\nReceived arguments:\n{}";

  assert.deepEqual(resultLines({}, { text }), [
    "Which database should this service use?",
    "Validation failed for tool \"ask_user\":",
    "  - options: too few",
  ]);
  assert.ok(resultLines({}, { text, expanded: true }).includes("Received arguments:"));
});

test("a failed call with malformed arguments shows only the error", () => {
  const context = { ...finished, args: malformed };

  assert.deepEqual(resultLines({}, { text: "Validation failed", context }), ["Validation failed"]);
});
