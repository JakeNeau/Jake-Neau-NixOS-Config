import type { PluginClientContext } from "@getpaseo/plugin/client";
import { PlanPanel } from "./client/plan-panel.tsx";

export default function contribute(client: PluginClientContext) {
  client.addWorkspacePanel({
    id: "plan",
    title: "Plan",
    icon: "ListTree",
    locations: ["workspace", "explorer"],
    minWidth: 360,
    Component: PlanPanel,
  });
  client.addCommandCenterItem({
    id: "open-plan",
    title: "Open plan",
    icon: "ListTree",
    keywords: ["tree", "what", "how", "steps"],
    context: "workspace",
    onSelect({ workspaceLayout }) {
      workspaceLayout.open({ panelId: "plan" });
    },
  });
  return () => {};
}
