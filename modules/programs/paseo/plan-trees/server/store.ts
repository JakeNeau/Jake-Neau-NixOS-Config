import { createHash, randomBytes } from "node:crypto";
import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";
import {
  fileSchema,
  type Operation,
  type Snapshot,
  suggestionSchema,
  type Tree,
  type TreeKind,
} from "../shared/contract.ts";
import { type Document, parseTree, renderTree, treeKind, UnreadableTree } from "./markdown.ts";
import { applyOperation, singleLine } from "./operations.ts";
import { isSettled, openQuestions, stepStatuses } from "./status.ts";
import { accept, isFreeEditActive, preview, type Project, reject, submit } from "./suggestions.ts";

const PLANS = "plans";
const MAX_NAME_LENGTH = 60;

const stateSchema = z.object({
  suggestions: z.array(suggestionSchema),
  freeEditUntil: z.string().nullable(),
});

interface Loaded extends Project {
  readonly folder: string;
  readonly freeEditUntil: string | null;
  /** Why each unreadable file cannot be read. */
  readonly problems: ReadonlyMap<string, string>;
}

export interface PlanStoreOptions {
  /** Holds suggestions and permissions, which are not part of the project. */
  readonly stateDirectory: string;
  /** The search for an existing `plans` folder stops here. */
  readonly home: string;
  readonly now?: () => Date;
}

/** Every method takes the folder of a workspace or an agent. */
export class PlanStore {
  readonly #options: Required<PlanStoreOptions>;
  readonly #queues = new Map<string, Promise<unknown>>();

  constructor(options: PlanStoreOptions) {
    this.#options = { now: () => new Date(), ...options };
  }

  async hasPlans(directory: string): Promise<boolean> {
    return (await treeFiles(await this.#plansFolder(directory))).length > 0;
  }

  async snapshot(directory: string): Promise<Snapshot> {
    const loaded = await this.#load(await this.#plansFolder(directory));
    const { problems } = preview(loaded);
    const readable = [...loaded.documents.values()].map((document) => toTree(document, loaded));
    const unreadable = [...loaded.problems].map(([file, problem]) => unreadableTree(file, problem));
    return {
      folder: loaded.folder,
      trees: [...readable, ...unreadable].toSorted((left, right) => left.file.localeCompare(right.file)),
      suggestions: loaded.suggestions.map((suggestion) => ({
        ...suggestion,
        problem: problems.get(suggestion.id) ?? null,
      })),
      freeEditUntil: isFreeEditActive(loaded.freeEditUntil, this.#options.now())
        ? loaded.freeEditUntil
        : null,
    };
  }

  async createTree(directory: string, kind: TreeKind, title: string): Promise<string> {
    let file = "";
    await this.#change(directory, (loaded) => {
      const taken = new Set([...loaded.documents.keys(), ...loaded.problems.keys()]);
      file = unusedFile(title, kind, taken);
      const document: Document = { file, kind, title: singleLine(title), intro: "", items: [] };
      return { ...loaded, documents: new Map(loaded.documents).set(file, document) };
    });
    return file;
  }

  async changeAsUser(directory: string, operation: Operation): Promise<void> {
    await this.#change(directory, (loaded) => ({
      ...loaded,
      documents: applyOperation(loaded.documents, operation),
    }));
  }

  /** Returns how many of the changes now wait for the user. */
  async changeAsAgent(
    directory: string,
    author: string,
    operations: readonly Operation[],
  ): Promise<number> {
    let suggested = 0;
    await this.#change(directory, (loaded) => {
      const { documents, suggestions } = submit(loaded, {
        operations,
        author,
        now: this.#options.now(),
        freeEditUntil: loaded.freeEditUntil,
        newId: randomId,
      });
      suggested = suggestions.length - loaded.suggestions.length;
      return { ...loaded, documents, suggestions };
    });
    return suggested;
  }

  async decide(
    directory: string,
    suggestionId: string,
    decision: "accept" | "reject",
    text?: string,
  ): Promise<void> {
    await this.#change(directory, (loaded) => ({
      ...loaded,
      ...(decision === "accept" ? accept(loaded, suggestionId, text) : reject(loaded, suggestionId)),
    }));
  }

  /** Zero minutes ends the permission. */
  async allowFreeEdits(directory: string, minutes: number): Promise<void> {
    const until = new Date(this.#options.now().getTime() + minutes * 60_000).toISOString();
    await this.#change(directory, (loaded) => ({
      ...loaded,
      freeEditUntil: minutes === 0 ? null : until,
    }));
  }

  async #change(directory: string, change: (loaded: Loaded) => Loaded): Promise<void> {
    const folder = await this.#plansFolder(directory);
    // Two changes that read the same files would lose the first one's result.
    const previous = this.#queues.get(folder) ?? Promise.resolve();
    const current = previous.catch(() => undefined).then(async () => {
      const before = await this.#load(folder);
      const after = change(before);
      for (const [file, document] of after.documents) {
        if (document !== before.documents.get(file)) {
          await writeAtomically(join(folder, file), renderTree(document));
        }
      }
      if (after.suggestions !== before.suggestions || after.freeEditUntil !== before.freeEditUntil) {
        const { suggestions, freeEditUntil } = after;
        await writeAtomically(
          this.#statePath(folder),
          `${JSON.stringify({ suggestions, freeEditUntil }, null, 2)}\n`,
        );
      }
    });
    this.#queues.set(folder, current);
    await current;
  }

  async #load(folder: string): Promise<Loaded> {
    const documents = new Map<string, Document>();
    const problems = new Map<string, string>();
    for (const file of await treeFiles(folder)) {
      try {
        documents.set(file, parseTree(file, await readFile(join(folder, file), "utf8")));
      } catch (error) {
        if (!(error instanceof UnreadableTree)) throw error;
        problems.set(file, error.message);
      }
    }
    const state = await readOptional(this.#statePath(folder));
    const { suggestions, freeEditUntil } =
      state === null
        ? { suggestions: [], freeEditUntil: null }
        : stateSchema.parse(JSON.parse(state));
    return { folder, documents, problems, suggestions, freeEditUntil };
  }

  async #plansFolder(directory: string): Promise<string> {
    for (let folder = directory; folder !== this.#options.home; folder = dirname(folder)) {
      const plans = join(folder, PLANS);
      if ((await treeFiles(plans)).length > 0) return plans;
      if (dirname(folder) === folder) break;
    }
    return join(directory, PLANS);
  }

  #statePath(folder: string): string {
    const name = createHash("sha256").update(folder).digest("hex").slice(0, 16);
    return join(this.#options.stateDirectory, `${name}.json`);
  }
}

export function randomId(): string {
  return randomBytes(3).toString("hex");
}

function toTree(document: Document, loaded: Loaded): Tree {
  return {
    file: document.file,
    kind: document.kind,
    title: document.title,
    items: [...document.items],
    openQuestions: openQuestions(document),
    settled: isSettled(document),
    steps: document.kind === "how" ? stepStatuses(document, loaded.documents) : {},
    problem: null,
  };
}

function unreadableTree(file: string, problem: string): Tree {
  return {
    file,
    kind: treeKind(file),
    title: file,
    items: [],
    openQuestions: 0,
    settled: false,
    steps: {},
    problem,
  };
}

function unusedFile(title: string, kind: TreeKind, taken: ReadonlySet<string>): string {
  const slug =
    title
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .slice(0, MAX_NAME_LENGTH)
      .replace(/^-+|-+$/g, "") || "plan";
  for (let number = 1; ; number++) {
    const file = `${slug}${number === 1 ? "" : `-${number}`}.${kind}.md`;
    if (!taken.has(file)) return file;
  }
}

async function treeFiles(folder: string): Promise<string[]> {
  try {
    return (await readdir(folder)).filter((name) => fileSchema.safeParse(name).success).toSorted();
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
}

async function readOptional(path: string): Promise<string | null> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

function isMissing(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException).code;
  return code === "ENOENT" || code === "ENOTDIR";
}

async function writeAtomically(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.${randomId()}.tmp`;
  await writeFile(temporary, content);
  await rename(temporary, path);
}
