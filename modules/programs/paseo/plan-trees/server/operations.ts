import type { Item, Operation } from "../shared/contract.ts";
import { type Document, withDerivedCompletion } from "./markdown.ts";

export type Documents = ReadonlyMap<string, Document>;

/** A change that the project cannot accept. The message is for the user or the agent. */
export class RejectedChange extends Error {}

export function applyOperation(documents: Documents, operation: Operation): Documents {
  const document = documents.get(operation.file);
  if (!document) throw new RejectedChange(`Cannot read ${operation.file}.`);
  const items = withDerivedCompletion(changedItems(document, operation));
  const changed = { ...document, items };
  const next = new Map(documents).set(operation.file, changed);
  if (document.kind === "how") {
    rejectBrokenLinks(document, changed, next);
    rejectCircularWaits(changed);
  }
  return next;
}

function changedItems(document: Document, operation: Operation): readonly Item[] {
  switch (operation.type) {
    case "add":
      return added(document, operation);
    case "update":
      return updated(document, operation);
    case "move":
      return moved(document, operation);
    case "remove":
      return removed(document, operation.id);
  }
}

function added(document: Document, operation: Extract<Operation, { type: "add" }>): Item[] {
  if (document.items.some((item) => item.id === operation.id)) {
    throw new RejectedChange(`The ID ${operation.id} is already in use.`);
  }
  rejectWrongKind(document, operation.kind);
  const item: Item = {
    id: operation.id,
    parentId: operation.parentId,
    kind: operation.kind,
    text: singleLine(operation.text),
    answer: "",
    note: operation.note?.trim() ?? "",
    done: false,
    whats: [],
    waits: [],
  };
  return inserted(document.items, [item], operation.parentId, operation.index);
}

function updated(document: Document, operation: Extract<Operation, { type: "update" }>): Item[] {
  const current = requireItem(document.items, operation.id);
  const { changes } = operation;
  if (changes.kind !== undefined) rejectWrongKind(document, changes.kind);
  if (document.kind === "what" && (changes.done ?? changes.whats ?? changes.waits) !== undefined) {
    throw new RejectedChange("Only a step can be done, wait, or link a What tree.");
  }
  if (changes.done !== undefined && document.items.some((item) => item.parentId === current.id)) {
    throw new RejectedChange(`“${current.text}” is done when all its smaller steps are done.`);
  }
  const kind = changes.kind ?? current.kind;
  if (changes.answer && kind !== "question") {
    throw new RejectedChange("Only a question can have an answer.");
  }
  const next: Item = {
    ...current,
    ...changes,
    text: changes.text === undefined ? current.text : singleLine(changes.text),
    // An answer belongs to its question, so it goes when the item becomes something else.
    answer: kind === "question" ? collapsed(changes.answer ?? current.answer) : "",
    note: (changes.note ?? current.note).trim(),
    whats: [...new Set(changes.whats ?? current.whats)],
    waits: [...new Set(changes.waits ?? current.waits)],
  };
  return document.items.map((item) => (item.id === current.id ? next : item));
}

function moved(document: Document, operation: Extract<Operation, { type: "move" }>): Item[] {
  const branch = branchOf(document.items, requireItem(document.items, operation.id).id);
  if (operation.parentId !== null && branch.some((item) => item.id === operation.parentId)) {
    throw new RejectedChange("An item cannot move inside itself.");
  }
  const [root, ...descendants] = branch;
  return inserted(
    document.items.filter((item) => !branch.includes(item)),
    [{ ...root, parentId: operation.parentId }, ...descendants],
    operation.parentId,
    operation.index,
  );
}

function removed(document: Document, id: string): Item[] {
  const branch = branchOf(document.items, requireItem(document.items, id).id);
  const removedIds = new Set(branch.map((item) => item.id));
  return document.items
    .filter((item) => !removedIds.has(item.id))
    .map((item) => ({ ...item, waits: item.waits.filter((wait) => !removedIds.has(wait)) }));
}

function inserted(
  items: readonly Item[],
  branch: readonly Item[],
  parentId: string | null,
  index = Number.POSITIVE_INFINITY,
): Item[] {
  if (parentId !== null) requireItem(items, parentId);
  const following = items.filter((item) => item.parentId === parentId)[index];
  const position = following ? items.indexOf(following) : endOfChildren(items, parentId);
  return items.toSpliced(position, 0, ...branch);
}

function endOfChildren(items: readonly Item[], parentId: string | null): number {
  if (parentId === null) return items.length;
  const branch = branchOf(items, parentId);
  return items.indexOf(branch.at(-1)!) + 1;
}

/** The item and everything inside it, parents first. */
export function branchOf(items: readonly Item[], id: string): Item[] {
  const ids = new Set([id]);
  return items.filter((item) => {
    if (item.parentId !== null && ids.has(item.parentId)) ids.add(item.id);
    return ids.has(item.id);
  });
}

function requireItem(items: readonly Item[], id: string): Item {
  const item = items.find((candidate) => candidate.id === id);
  if (!item) throw new RejectedChange(`No item has the ID ${id}.`);
  return item;
}

function rejectWrongKind(document: Document, kind: Item["kind"]): void {
  if ((kind === "step") !== (document.kind === "how")) {
    throw new RejectedChange(
      document.kind === "how"
        ? "A How tree holds only steps."
        : "A What tree holds wants, questions, and items that are not included.",
    );
  }
}

/** Only new links count, so a link that broke outside the plugin does not block other changes. */
function rejectBrokenLinks(before: Document, after: Document, documents: Documents): void {
  const previous = new Map(before.items.map((item) => [item.id, item]));
  const stepIds = new Set(after.items.map((item) => item.id));
  for (const step of after.items) {
    const newWhats = step.whats.filter((file) => !previous.get(step.id)?.whats.includes(file));
    for (const file of newWhats) {
      if (documents.get(file)?.kind !== "what") throw new RejectedChange(`${file} is not a What tree.`);
      const owner = [...documents.values()]
        .flatMap((document) => document.items.map((item) => ({ document, item })))
        .find(({ document, item }) => item.whats.includes(file) && !(document === after && item.id === step.id));
      if (owner) {
        throw new RejectedChange(
          `${file} already belongs to “${owner.item.text}” in “${owner.document.title}”. Unlink it there first.`,
        );
      }
    }
    const newWaits = step.waits.filter((id) => !previous.get(step.id)?.waits.includes(id));
    const missing = newWaits.find((id) => !stepIds.has(id));
    if (missing) throw new RejectedChange(`No step has the ID ${missing}.`);
  }
}

/**
 * Finishing a step needs its start and all its smaller steps. Starting it needs its container's
 * start and everything it waits for. A cycle between those events can never finish.
 */
function rejectCircularWaits(how: Document): void {
  const steps = new Map(how.items.map((item) => [item.id, item]));
  const needs = (event: string): string[] => {
    const [phase, id] = event.split(":");
    const step = steps.get(id);
    if (!step) return [];
    if (phase === "finish") {
      const children = how.items.filter((item) => item.parentId === id);
      return [`start:${id}`, ...children.map((child) => `finish:${child.id}`)];
    }
    return [
      ...(step.parentId === null ? [] : [`start:${step.parentId}`]),
      ...step.waits.map((wait) => `finish:${wait}`),
    ];
  };

  const settled = new Set<string>();
  const visiting = new Set<string>();
  const visit = (event: string): void => {
    if (settled.has(event)) return;
    if (visiting.has(event)) {
      const step = steps.get(event.split(":")[1])!;
      throw new RejectedChange(`“${step.text}” would wait for itself.`);
    }
    visiting.add(event);
    needs(event).forEach(visit);
    visiting.delete(event);
    settled.add(event);
  };
  how.items.forEach((item) => visit(`finish:${item.id}`));
}

export function singleLine(text: string): string {
  // A leading “[x] ” would read back as the item's marker.
  const line = collapsed(text).replace(/^(\[.\] )+/, "");
  if (line === "") throw new RejectedChange("An item needs text.");
  return line;
}

function collapsed(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}
