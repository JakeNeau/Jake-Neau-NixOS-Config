import { homedir } from "node:os";
import { join } from "node:path";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { RejectedChange } from "./server/operations.ts";
import { PlanStore } from "./server/store.ts";
import { AGENT_INSTRUCTIONS, agentTools } from "./server/tools.ts";
import {
  allowFreeEditsRpc,
  changeRpc,
  createTreeRpc,
  decideRpc,
  readRpc,
} from "./shared/contract.ts";

type Paseo = Parameters<Parameters<PluginServerContext["handle"]>[1]>[1]["paseo"];

export default function contribute(server: PluginServerContext) {
  const paseoHome = process.env.PASEO_HOME ?? join(homedir(), ".paseo");
  const store = new PlanStore({
    stateDirectory: join(paseoHome, "plugin-data", "plan-trees"),
    home: homedir(),
  });
  const tools = agentTools(store);

  server.handle(readRpc, async ({ workspaceId }, { paseo }) =>
    store.snapshot(await directoryOf(paseo, workspaceId)),
  );
  server.handle(createTreeRpc, async ({ workspaceId, kind, title }, { paseo }) => ({
    file: await store.createTree(await directoryOf(paseo, workspaceId), kind, title),
  }));
  server.handle(changeRpc, async ({ workspaceId, operation }, { paseo }) => {
    return outcomeOf(store.changeAsUser(await directoryOf(paseo, workspaceId), operation));
  });
  server.handle(decideRpc, async ({ workspaceId, suggestionId, decision, text }, { paseo }) => {
    const directory = await directoryOf(paseo, workspaceId);
    return outcomeOf(store.decide(directory, suggestionId, decision, text));
  });
  server.handle(allowFreeEditsRpc, async ({ workspaceId, minutes }, { paseo }) => {
    await store.allowFreeEdits(await directoryOf(paseo, workspaceId), minutes);
    return {};
  });

  server.addHook("agent.open.before", async ({ request }) => {
    if (request.purpose === "history") return undefined;
    const instructions = (await store.hasPlans(request.cwd)) ? [AGENT_INSTRUCTIONS] : [];
    return {
      ...request,
      tools: [...request.tools, ...tools],
      appendSystemPrompt: [...(request.appendSystemPrompt ?? []), ...instructions],
    };
  });

  return () => {};
}

/** Paseo wraps a thrown message in technical detail, so a refusal travels as a result. */
async function outcomeOf(change: Promise<void>): Promise<{ refusal: string | null }> {
  try {
    await change;
    return { refusal: null };
  } catch (error) {
    if (error instanceof RejectedChange) return { refusal: error.message };
    throw error;
  }
}

async function directoryOf(paseo: Paseo, workspaceId: string): Promise<string> {
  const workspace = await paseo.workspaces.ref(workspaceId).refresh();
  if (!workspace) throw new Error("This workspace is no longer available.");
  return workspace.workspaceDirectory;
}
