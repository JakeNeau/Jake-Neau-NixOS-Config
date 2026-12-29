import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const FREE_EDIT_MINUTES = [15, 60, 240] as const;

export const treeKindSchema = z.enum(["what", "how"]);
export const itemKindSchema = z.enum(["want", "question", "excluded", "step"]);
export const fileSchema = z.string().regex(/^[a-z0-9][a-z0-9-]*\.(what|how)\.md$/);
export const itemIdSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{1,39}$/);

export const itemSchema = z.object({
  id: itemIdSchema,
  parentId: itemIdSchema.nullable(),
  kind: itemKindSchema,
  text: z.string(),
  /** An empty answer leaves a question open. */
  answer: z.string(),
  note: z.string(),
  done: z.boolean(),
  whats: z.array(fileSchema),
  waits: z.array(itemIdSchema),
});

const changesSchema = z
  .object({
    text: z.string().trim().min(1),
    kind: itemKindSchema,
    answer: z.string(),
    note: z.string(),
    done: z.boolean(),
    whats: z.array(fileSchema),
    waits: z.array(itemIdSchema),
  })
  .partial();

export const operationSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("add"),
    file: fileSchema,
    id: itemIdSchema,
    parentId: itemIdSchema.nullable(),
    /** Position among the siblings. The end when omitted. */
    index: z.number().int().nonnegative().optional(),
    kind: itemKindSchema,
    text: z.string().trim().min(1),
    note: z.string().optional(),
  }),
  z.object({
    type: z.literal("update"),
    file: fileSchema,
    id: itemIdSchema,
    changes: changesSchema,
  }),
  z.object({
    type: z.literal("move"),
    file: fileSchema,
    id: itemIdSchema,
    parentId: itemIdSchema.nullable(),
    index: z.number().int().nonnegative(),
  }),
  z.object({ type: z.literal("remove"), file: fileSchema, id: itemIdSchema }),
]);

export const stepStatusSchema = z.object({
  state: z.enum(["done", "waiting", "ready"]),
  reasons: z.array(z.string()),
});

const treeSchema = z.object({
  file: fileSchema,
  kind: treeKindSchema,
  title: z.string(),
  items: z.array(itemSchema),
  openQuestions: z.number(),
  settled: z.boolean(),
  /** Keyed by item ID. Empty for a What tree. */
  steps: z.record(z.string(), stepStatusSchema),
  /** Why the file cannot be read. The tree has no items then. */
  problem: z.string().nullable(),
});

export const suggestionSchema = z.object({
  id: z.string(),
  operation: operationSchema,
  author: z.string(),
  createdAt: z.string(),
});

const snapshotSchema = z.object({
  folder: z.string(),
  trees: z.array(treeSchema),
  /** `problem` says why the suggestion no longer applies. */
  suggestions: z.array(suggestionSchema.extend({ problem: z.string().nullable() })),
  freeEditUntil: z.string().nullable(),
});

const workspace = { workspaceId: z.string() };

/** `refusal` says why the project did not accept the change. */
const outcomeSchema = z.object({ refusal: z.string().nullable() });

export const readRpc = defineRpc({
  name: "plan.read",
  input: z.object(workspace),
  output: snapshotSchema,
});

export const createTreeRpc = defineRpc({
  name: "plan.create-tree",
  input: z.object({ ...workspace, kind: treeKindSchema, title: z.string().trim().min(1) }),
  output: z.object({ file: fileSchema }),
});

export const changeRpc = defineRpc({
  name: "plan.change",
  input: z.object({ ...workspace, operation: operationSchema }),
  output: outcomeSchema,
});

export const decideRpc = defineRpc({
  name: "plan.decide",
  input: z.object({
    ...workspace,
    suggestionId: z.string(),
    decision: z.enum(["accept", "reject"]),
    /** Replaces the suggested wording before acceptance. */
    text: z.string().optional(),
  }),
  output: outcomeSchema,
});

export const allowFreeEditsRpc = defineRpc({
  name: "plan.allow-free-edits",
  input: z.object({
    ...workspace,
    minutes: z.union([z.literal(0), ...FREE_EDIT_MINUTES.map((minutes) => z.literal(minutes))]),
  }),
  output: z.object({}),
});

export type TreeKind = z.infer<typeof treeKindSchema>;
export type ItemKind = z.infer<typeof itemKindSchema>;
export type Item = z.infer<typeof itemSchema>;
export type Operation = z.infer<typeof operationSchema>;
export type StepStatus = z.infer<typeof stepStatusSchema>;
export type Tree = z.infer<typeof treeSchema>;
export type Suggestion = z.infer<typeof suggestionSchema>;
export type Snapshot = z.infer<typeof snapshotSchema>;
