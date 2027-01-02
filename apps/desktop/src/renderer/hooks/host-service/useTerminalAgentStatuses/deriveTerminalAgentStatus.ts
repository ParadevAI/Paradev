import type { BackgroundTask } from "@superset/chat/protocol";
import { agentStatusFromEvent } from "@superset/shared/agent-status";
import type { PaneStatus } from "shared/tabs-types";

export interface TerminalAgentStatusSource {
	lastEventType: string;
	lastEventAt: number;
	subagents?: readonly unknown[];
	backgroundTasks?: readonly BackgroundTask[];
}

function hasRunningBackgroundWork({
	subagents,
	backgroundTasks,
}: TerminalAgentStatusSource): boolean {
	return (
		(subagents?.length ?? 0) > 0 ||
		(backgroundTasks ?? []).some(
			(task) =>
				task.subagentStatus === undefined || task.subagentStatus === "running",
		)
	);
}

/**
 * Derive a terminal agent's UI status from its host binding. `permission` is
 * deliberately not seen-gated — it's a live blocking state that must show
 * until the agent resolves it.
 */
export function deriveTerminalAgentStatus({
	binding,
	lastSeenAt,
}: {
	binding: TerminalAgentStatusSource;
	lastSeenAt: number | undefined;
}): PaneStatus {
	const status = agentStatusFromEvent(binding.lastEventType);
	if (status === "review") {
		if (hasRunningBackgroundWork(binding)) return "working";
		return binding.lastEventAt > (lastSeenAt ?? 0) ? "review" : "idle";
	}
	return status ?? "idle";
}
