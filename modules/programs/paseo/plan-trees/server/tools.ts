import { type AgentToolDefinition, defineAgentTool } from "@getpaseo/plugin/server";
import { z } from "zod";
import {
  fileSchema,
  itemIdSchema,
  itemKindSchema,
  type Operation,
  operationSchema,
  type Snapshot,
  type Tree,
  treeKindSchema,
} from "../shared/contract.ts";
import { type PlanStore, randomId } from "./store.ts";

export const AGENT_INSTRUCTIONS = `This project keeps its plans as trees in plans/*.what.md and plans/*.how.md. A What tree records what the user wants and what is still an open question. A How tree records the build steps, links What trees to steps, and shows which steps are ready.
- Read the trees with plan_trees_read before planning or building work that they cover.
- Change them only with the plan_trees tools. Never edit these files directly, because the user approves each change.
- Do not build a step that is waiting. Mark a step done only after you verify it.`;

const [addSchema, ...otherSchemas] = operationSchema.options;
const agentOperationSchema = z.discriminatedUnion("type", [
  addSchema.extend({
    id: itemIdSchema
      .optional()
      .describe("Choose one only when a later operation in this call refers to the new item."),
    kind: itemKindSchema.describe("In a How tree, always step."),
  }),
  ...otherSchemas,
]);

export function agentTools(store: PlanStore): AgentToolDefinition[] {
  return [
    defineAgentTool({
      name: "plan_trees_read",
      description:
        "Read the project's What trees (wants and open questions) and How trees (build steps, their state, and links), with the ID of every item.",
      input: z.object({
        file: fileSchema.optional().describe("One tree, such as meals.what.md. All trees when omitted."),
      }),
      async execute({ file }, { agent }) {
        return { text: describe(await store.snapshot(agent.cwd), file) };
      },
    }),
    defineAgentTool({
      name: "plan_trees_create",
      description:
        "Create an empty What tree or How tree. Check plan_trees_read first, so that you do not duplicate one.",
      input: z.object({ kind: treeKindSchema, title: z.string().trim().min(1) }),
      async execute({ kind, title }, { agent }) {
        return { text: `Created ${await store.createTree(agent.cwd, kind, title)}.` };
      },
    }),
    defineAgentTool({
      name: "plan_trees_change",
      description: [
        "Change the plan trees. Most changes become suggestions that the user accepts or rejects in the Plan panel.",
        "Marking a step done applies at once. If one operation fails, none applies.",
        "Put research findings for a question in its note, and set answer only when the findings settle it.",
        "In a How tree, whats lists the linked What tree files, and waits lists the IDs of steps that must finish first.",
        "An update replaces the whole whats or waits list.",
      ].join(" "),
      input: z.object({ operations: z.array(agentOperationSchema).min(1).max(100) }),
      async execute({ operations }, { agent }) {
        const identified = operations.map(
          (operation): Operation =>
            operation.type === "add" ? { ...operation, id: operation.id ?? randomId() } : operation,
        );
        const suggested = await store.changeAsAgent(agent.cwd, agent.title ?? "Agent", identified);
        const added = identified.flatMap((operation) =>
          operation.type === "add" ? [`${operation.id}: ${operation.text}`] : [],
        );
        return {
          text: [
            `Applied ${identified.length - suggested}. Waiting for the user's approval: ${suggested}.`,
            ...(added.length > 0 ? ["New item IDs:", ...added] : []),
          ].join("\n"),
        };
      },
    }),
  ];
}

function describe(snapshot: Snapshot, file: string | undefined): string {
  const trees = snapshot.trees.filter((tree) => file === undefined || tree.file === file);
  if (trees.length === 0) {
    return file === undefined ? "This project has no plan trees yet." : `No tree is named ${file}.`;
  }
  const suggestions = snapshot.suggestions.filter(({ operation }) =>
    trees.some((tree) => tree.file === operation.file),
  );
  return [
    ...trees.map(describeTree),
    ...(suggestions.length === 0
      ? []
      : [
          [
            "Suggestions that wait for the user:",
            ...suggestions.map(({ operation }) => `- ${JSON.stringify(operation)}`),
          ].join("\n"),
        ]),
  ].join("\n\n");
}

function describeTree(tree: Tree): string {
  if (tree.problem !== null) return `${tree.file} cannot be read. ${tree.problem}`;
  const summary =
    tree.kind === "how"
      ? "How tree"
      : `What tree, ${tree.settled ? "settled" : `open questions: ${tree.openQuestions}`}`;
  const depths = new Map<string, number>();
  const lines = tree.items.flatMap((item) => {
    const depth = item.parentId === null ? 0 : depths.get(item.parentId)! + 1;
    depths.set(item.id, depth);
    const indent = "  ".repeat(depth);
    const step = tree.steps[item.id];
    const label = step ? step.state : item.kind === "question" && item.answer !== "" ? "answered" : item.kind;
    return [
      `${indent}- [${label}] ${item.text} (id ${item.id})`,
      ...(item.answer === "" ? [] : [`${indent}  answer: ${item.answer}`]),
      ...(item.note === "" ? [] : [`${indent}  note: ${item.note.replaceAll("\n", `\n${indent}  `)}`]),
      ...(item.whats.length === 0 ? [] : [`${indent}  whats: ${item.whats.join(", ")}`]),
      ...(item.waits.length === 0 ? [] : [`${indent}  waits: ${item.waits.join(", ")}`]),
      ...(step?.reasons ?? []).map((reason) => `${indent}  reason: ${reason}`),
    ];
  });
  return [`${tree.title} (${tree.file}, ${summary})`, ...lines].join("\n");
}
