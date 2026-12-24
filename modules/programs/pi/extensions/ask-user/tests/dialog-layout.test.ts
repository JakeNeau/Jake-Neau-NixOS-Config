import assert from "node:assert/strict";
import { test } from "node:test";

import { dialogLayout, windowStart } from "../dialog-layout.ts";

test("a dialog that fits keeps all of its lines", () => {
  assert.deepEqual(dialogLayout(65, { question: 2, menu: 5, help: 1, preview: 12 }), {
    question: 2,
    menu: 5,
    preview: 12,
    height: 26,
  });
});

test("a preview is limited to 16 lines", () => {
  assert.equal(dialogLayout(65, { question: 1, menu: 4, help: 1, preview: 40 }).preview, 16);
});

test("the preview shrinks before the menu and the question", () => {
  assert.deepEqual(dialogLayout(24, { question: 2, menu: 5, help: 1, preview: 12 }), {
    question: 2,
    menu: 5,
    preview: 4,
    height: 18,
  });
});

test("text may use the rows that a preview may not", () => {
  assert.equal(dialogLayout(36, { question: 20, menu: 5, help: 1, preview: 0 }).height, 30);
  assert.equal(dialogLayout(36, { question: 2, menu: 5, help: 1, preview: 16 }).height, 21);
});

test("the menu shrinks to three lines before the question loses a line", () => {
  assert.deepEqual(dialogLayout(24, { question: 10, menu: 14, help: 1, preview: 0 }), {
    question: 10,
    menu: 3,
    preview: 0,
    height: 18,
  });
  assert.equal(dialogLayout(24, { question: 11, menu: 14, help: 1, preview: 0 }).question, 10);
});

test("a tiny terminal keeps one line of the question and one of the menu", () => {
  assert.deepEqual(dialogLayout(8, { question: 3, menu: 14, help: 1, preview: 12 }), {
    question: 1,
    menu: 1,
    preview: 0,
    height: 7,
  });
});

test("the window stays at the start, centers the selected row, and stops at the end", () => {
  assert.equal(windowStart({ start: 0, length: 2 }, 28, 8), 0);
  assert.equal(windowStart({ start: 12, length: 2 }, 28, 8), 9);
  assert.equal(windowStart({ start: 27, length: 1 }, 28, 8), 20);
});

test("a selected row that is taller than the window shows its first lines", () => {
  assert.equal(windowStart({ start: 6, length: 5 }, 28, 3), 6);
});

test("a menu that fits is not windowed", () => {
  assert.equal(windowStart({ start: 4, length: 1 }, 5, 5), 0);
});
