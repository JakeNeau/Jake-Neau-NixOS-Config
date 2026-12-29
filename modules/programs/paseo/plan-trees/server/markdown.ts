import { createHash } from "node:crypto";
import type { Item, ItemKind, TreeKind } from "../shared/contract.ts";

export interface Document {
  readonly file: string;
  readonly kind: TreeKind;
  readonly title: string;
  /** Prose between the title and the first item, kept verbatim. */
  readonly intro: string;
  /** Parents come before their children. */
  readonly items: readonly Item[];
}

/** The file holds something that a write would lose. */
export class UnreadableTree extends Error {}

const ITEM_LINE = /^( *)- (?:\[(.)\] )?(.*?)(?: \^([a-z0-9][a-z0-9-]{1,39}))?$/;
const DETAIL_LINE = /^ +(>|=|what:|waits:)(?: (.*))?$/;
const INDENT = "  ";

const WHAT_MARKERS: Record<string, ItemKind> = {
  "": "want",
  "?": "question",
  "=": "question",
  "-": "excluded",
};
const HOW_MARKERS: Record<string, boolean> = { "": false, " ": false, x: true, X: true };

export function treeKind(file: string): TreeKind {
  return file.endsWith(".how.md") ? "how" : "what";
}

export function parseTree(file: string, source: string): Document {
  const kind = treeKind(file);
  const lines = source.split(/\r?\n/);
  const firstItem = lines.findIndex((line) => ITEM_LINE.test(line));
  const header = lines.slice(0, firstItem === -1 ? lines.length : firstItem);
  const titleLine = header.findIndex((line) => line.startsWith("# "));
  if (titleLine === -1) throw new UnreadableTree("The file needs a title line that starts with “# ”.");
  if (header.slice(0, titleLine).some((line) => line.trim() !== "")) {
    throw new UnreadableTree("The title must be the first line.");
  }

  const items: Item[] = [];
  const path: Item[] = [];
  const markedAnswered: Item[] = [];
  const usedIds = new Set<string>();
  for (const [offset, line] of lines.slice(header.length).entries()) {
    if (line.trim() === "") continue;
    const unreadable = (reason: string) =>
      new UnreadableTree(`Line ${header.length + offset + 1}: ${reason}`);

    const itemLine = ITEM_LINE.exec(line);
    if (itemLine) {
      const [, indent, marker = "", text, writtenId] = itemLine;
      const depth = indent.length / INDENT.length;
      if (!Number.isInteger(depth) || depth > path.length) {
        throw unreadable("indent each level by two spaces.");
      }
      if (text.trim() === "") throw unreadable("the item has no text.");
      path.length = depth;
      const parentId = path.at(-1)?.id ?? null;
      const id =
        writtenId && !usedIds.has(writtenId)
          ? writtenId
          : derivedId([file, parentId ?? "", text], usedIds);
      usedIds.add(id);
      const item = { ...readMarker(kind, marker, unreadable), id, parentId, text: text.trim() };
      items.push(item);
      if (marker === "=") markedAnswered.push(item);
      path.push(item);
      continue;
    }

    const detailLine = DETAIL_LINE.exec(line);
    const owner = path.at(-1);
    if (!detailLine || !owner) throw unreadable("this is not an item, a note, an answer, or a link.");
    const [, label, value = ""] = detailLine;
    readDetail(kind, owner, label, value, unreadable);
  }

  const unanswered = markedAnswered.find((item) => item.answer === "");
  if (unanswered) throw new UnreadableTree(`“${unanswered.text}” is marked answered but has no “=” line.`);

  return {
    file,
    kind,
    title: header[titleLine].slice(2).trim(),
    intro: header.slice(titleLine + 1).join("\n").trim(),
    items: withDerivedCompletion(items),
  };
}

function readMarker(
  kind: TreeKind,
  marker: string,
  unreadable: (reason: string) => UnreadableTree,
): Item {
  const known = kind === "what" ? marker in WHAT_MARKERS : marker in HOW_MARKERS;
  if (!known) throw unreadable(`“[${marker}]” has no meaning in this tree.`);
  return {
    id: "",
    parentId: null,
    kind: kind === "what" ? WHAT_MARKERS[marker] : "step",
    text: "",
    answer: "",
    note: "",
    done: kind === "how" && HOW_MARKERS[marker],
    whats: [],
    waits: [],
  };
}

function readDetail(
  kind: TreeKind,
  item: Item,
  label: string,
  value: string,
  unreadable: (reason: string) => UnreadableTree,
): void {
  const list = () => value.split(",").map((entry) => entry.trim()).filter((entry) => entry !== "");
  if (label === ">") {
    item.note = item.note === "" ? value : `${item.note}\n${value}`;
  } else if (label === "=" && item.kind === "question") {
    item.answer = item.answer === "" ? value : `${item.answer} ${value}`;
  } else if (label === "what:" && kind === "how") {
    item.whats = list();
    if (!item.whats.every((file) => /^[a-z0-9][a-z0-9-]*\.what\.md$/.test(file))) {
      throw unreadable("“what:” needs the names of .what.md files.");
    }
  } else if (label === "waits:" && kind === "how") {
    item.waits = list().map((entry) => entry.replace(/^\^/, ""));
  } else {
    throw unreadable(`“${label}” does not belong to this item.`);
  }
}

/** Stable across reads, so an item without a written ID can still be changed. */
function derivedId(parts: string[], usedIds: ReadonlySet<string>): string {
  for (let attempt = 0; ; attempt++) {
    const id = createHash("sha256").update(JSON.stringify([...parts, attempt])).digest("hex").slice(0, 6);
    if (!usedIds.has(id)) return id;
  }
}

/** A step with smaller steps is done exactly when all of them are. */
export function withDerivedCompletion(items: readonly Item[]): Item[] {
  const childrenDone = new Map<string, boolean>();
  return items
    .toReversed()
    .map((item) => {
      const done = childrenDone.get(item.id) ?? item.done;
      if (item.parentId !== null) {
        childrenDone.set(item.parentId, done && (childrenDone.get(item.parentId) ?? true));
      }
      return done === item.done ? item : { ...item, done };
    })
    .toReversed();
}

export function renderTree(document: Document): string {
  const depths = new Map<string, number>();
  const lines = document.items.flatMap((item) => {
    const depth = item.parentId === null ? 0 : depths.get(item.parentId)! + 1;
    depths.set(item.id, depth);
    const indent = INDENT.repeat(depth);
    return [
      `${indent}- ${markerOf(item)}${item.text} ^${item.id}`,
      ...detailsOf(item).map((detail) => `${indent}${INDENT}${detail}`.trimEnd()),
    ];
  });
  const sections = [`# ${document.title}`, document.intro, lines.join("\n")];
  return `${sections.filter((section) => section !== "").join("\n\n")}\n`;
}

function markerOf(item: Item): string {
  switch (item.kind) {
    case "want":
      return "";
    case "question":
      return item.answer === "" ? "[?] " : "[=] ";
    case "excluded":
      return "[-] ";
    case "step":
      return item.done ? "[x] " : "[ ] ";
  }
}

function detailsOf(item: Item): string[] {
  return [
    ...(item.answer === "" ? [] : [`= ${item.answer}`]),
    ...(item.note === "" ? [] : item.note.split("\n").map((line) => `> ${line}`)),
    ...(item.whats.length === 0 ? [] : [`what: ${item.whats.join(", ")}`]),
    ...(item.waits.length === 0 ? [] : [`waits: ${item.waits.map((id) => `^${id}`).join(", ")}`]),
  ];
}
