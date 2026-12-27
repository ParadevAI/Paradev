import { router } from "../../index";
import { agentConfigsRouter } from "./agent-configs";
import { archivedWorkspaceRetentionRouter } from "./archived-workspace-retention";
import { branchPrefixRouter } from "./branch-prefix";
import { worktreeLocationRouter } from "./worktree-location";

export const settingsRouter = router({
	agentConfigs: agentConfigsRouter,
	archivedWorkspaceRetention: archivedWorkspaceRetentionRouter,
	branchPrefix: branchPrefixRouter,
	worktreeLocation: worktreeLocationRouter,
});

export type { HostAgentConfig } from "./agent-configs";
export type { HostWorktreeLocationSettings } from "./worktree-location";
