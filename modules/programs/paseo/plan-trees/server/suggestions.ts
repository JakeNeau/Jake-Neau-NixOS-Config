import type { Operation, Suggestion } from "../shared/contract.ts";
import { applyOperation, type Documents, RejectedChange } from "./operations.ts";
import { stepStatuses } from "./status.ts";

export interface Project {
  readonly documents: Documents;
  /** Oldest first, so a suggestion follows the ones it depends on. */
  readonly suggestions: readonly Suggestion[];
}

export interface Submission {
  readonly operations: readonly Operation[];
  readonly author: string;
  readonly now: Date;
  readonly freeEditUntil: string | null;
  readonly newId: () => string;
}

/** Applies what the agent may change itself and suggests the rest. Rejects the whole submission on an error. */
export function submit(project: Project, submission: Submission): Project {
  const mayEditFreely = isFreeEditActive(submission.freeEditUntil, submission.now);
  return submission.operations.reduce<Project>((current, operation) => {
    const progress = isProgress(operation);
    if (progress) rejectWaitingStep(current.documents, operation);
    if (progress || (mayEditFreely && dependencies(current.suggestions, operation).length === 0)) {
      return { ...current, documents: applyOperation(current.documents, operation) };
    }
    applyOperation(preview(current).documents, operation);
    const suggestion: Suggestion = {
      id: submission.newId(),
      operation,
      author: submission.author,
      createdAt: submission.now.toISOString(),
    };
    return { ...current, suggestions: [...current.suggestions, suggestion] };
  }, project);
}

export function isFreeEditActive(until: string | null, now: Date): boolean {
  return until !== null && now < new Date(until);
}

/** Also accepts the suggested items that this suggestion depends on. */
export function accept(project: Project, suggestionId: string, text?: string): Project {
  const suggestion = requireSuggestion(project, suggestionId);
  const required = dependencies(project.suggestions, suggestion.operation);
  const prepared = required.reduce<Project>(
    (current, dependency) =>
      current.suggestions.includes(dependency) ? accept(current, dependency.id) : current,
    project,
  );
  const operation = text === undefined ? suggestion.operation : reworded(suggestion.operation, text);
  return {
    documents: applyOperation(prepared.documents, operation),
    suggestions: prepared.suggestions.filter((candidate) => candidate.id !== suggestionId),
  };
}

/** Also rejects the suggestions that depend on this one. */
export function reject(project: Project, suggestionId: string): Project {
  const rejected = requireSuggestion(project, suggestionId);
  const others = project.suggestions.filter((candidate) => candidate.id !== suggestionId);
  const dependents = others.filter((candidate) =>
    dependencies(project.suggestions, candidate.operation).includes(rejected),
  );
  return dependents.reduce<Project>(
    (current, dependent) =>
      current.suggestions.includes(dependent) ? reject(current, dependent.id) : current,
    { ...project, suggestions: others },
  );
}

/** Applies every suggestion that still fits, and reports why each other one does not. */
export function preview(project: Project): { documents: Documents; problems: Map<string, string> } {
  const problems = new Map<string, string>();
  const documents = project.suggestions.reduce((current, suggestion) => {
    try {
      return applyOperation(current, suggestion.operation);
    } catch (error) {
      if (!(error instanceof RejectedChange)) throw error;
      problems.set(suggestion.id, error.message);
      return current;
    }
  }, project.documents);
  return { documents, problems };
}

/** The suggested items that the operation refers to. */
function dependencies(suggestions: readonly Suggestion[], operation: Operation): Suggestion[] {
  const referenced = new Set<string | null>();
  if (operation.type !== "add") referenced.add(operation.id);
  if (operation.type === "add" || operation.type === "move") referenced.add(operation.parentId);
  if (operation.type === "update") operation.changes.waits?.forEach((id) => referenced.add(id));
  return suggestions.filter(
    ({ operation: candidate }) =>
      candidate.type === "add" && candidate.file === operation.file && referenced.has(candidate.id),
  );
}

function isProgress(operation: Operation): operation is Extract<Operation, { type: "update" }> {
  return operation.type === "update" && Object.keys(operation.changes).join() === "done";
}

function rejectWaitingStep(
  documents: Documents,
  operation: Extract<Operation, { type: "update" }>,
): void {
  const how = documents.get(operation.file);
  if (!how || !operation.changes.done) return;
  const status = stepStatuses(how, documents)[operation.id];
  if (status?.state === "waiting") {
    throw new RejectedChange(`This step is still waiting. ${status.reasons.join(". ")}.`);
  }
}

function reworded(operation: Operation, text: string): Operation {
  if (operation.type === "add") return { ...operation, text };
  if (operation.type !== "update") return operation;
  const { changes } = operation;
  const field = (["text", "answer", "note"] as const).find((name) => changes[name] !== undefined);
  return field ? { ...operation, changes: { ...changes, [field]: text } } : operation;
}

function requireSuggestion(project: Project, id: string): Suggestion {
  const suggestion = project.suggestions.find((candidate) => candidate.id === id);
  if (!suggestion) throw new RejectedChange("This suggestion was already accepted or rejected.");
  return suggestion;
}
