import { router } from "../../index";
import { agentConfigsRouter } from "./agent-configs";
import { archivedWorkspaceCleanupRouter } from "./archived-workspace-cleanup";
import { branchPrefixRouter } from "./branch-prefix";
import { worktreeLocationRouter } from "./worktree-location";

export const settingsRouter = router({
	agentConfigs: agentConfigsRouter,
	archivedWorkspaceCleanup: archivedWorkspaceCleanupRouter,
	branchPrefix: branchPrefixRouter,
	worktreeLocation: worktreeLocationRouter,
});

export type { HostAgentConfig } from "./agent-configs";
export type { HostWorktreeLocationSettings } from "./worktree-location";
