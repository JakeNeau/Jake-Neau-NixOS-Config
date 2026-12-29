import type { StepStatus } from "../shared/contract.ts";
import type { Document } from "./markdown.ts";

export function openQuestions(document: Document): number {
  const excluded = new Set<string>();
  let open = 0;
  for (const item of document.items) {
    if (item.kind === "excluded" || (item.parentId !== null && excluded.has(item.parentId))) {
      excluded.add(item.id);
    } else if (item.kind === "question" && item.answer === "") {
      open++;
    }
  }
  return open;
}

export function isSettled(document: Document): boolean {
  return document.items.length > 0 && openQuestions(document) === 0;
}

/** `documents` holds every readable tree of the project, keyed by file. */
export function stepStatuses(
  how: Document,
  documents: ReadonlyMap<string, Document>,
): Record<string, StepStatus> {
  const steps = new Map(how.items.map((item) => [item.id, item]));
  const reasons = new Map<string, string[]>();
  for (const step of how.items) {
    const inherited = step.parentId === null ? [] : reasons.get(step.parentId)!;
    const unfinished = step.waits.flatMap((id) => {
      const target = steps.get(id);
      if (!target) return [`Waits for a step that no longer exists (^${id})`];
      return target.done ? [] : [`Waits for “${target.text}”`];
    });
    const unsettled = step.whats.flatMap((file) => whyUnsettled(file, documents.get(file)));
    reasons.set(step.id, [...inherited, ...unfinished, ...unsettled]);
  }
  return Object.fromEntries(
    how.items.map((step): [string, StepStatus] => {
      if (step.done) return [step.id, { state: "done", reasons: [] }];
      const waitingFor = reasons.get(step.id)!;
      return [step.id, { state: waitingFor.length > 0 ? "waiting" : "ready", reasons: waitingFor }];
    }),
  );
}

function whyUnsettled(file: string, what: Document | undefined): string[] {
  if (!what) return [`Cannot read ${file}`];
  if (what.items.length === 0) return [`“${what.title}” is still empty`];
  const open = openQuestions(what);
  if (open === 0) return [];
  return [`“${what.title}” has ${open} open ${open === 1 ? "question" : "questions"}`];
}
