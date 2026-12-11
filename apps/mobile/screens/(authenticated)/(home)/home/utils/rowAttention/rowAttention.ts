import type { TerminalAttention } from "../../hooks/useHostTerminals/attention";

export type AttentionBucket = "input" | "review" | "working";

/** Needs input includes failures: both wait on you before anything moves. */
export function attentionBucket(
	attention: TerminalAttention | null | undefined,
): AttentionBucket | null {
	switch (attention) {
		case "permission":
		case "failed":
			return "input";
		case "review":
			return "review";
		case "working":
			return "working";
		default:
			return null;
	}
}

export function hostRowAttention(
	workspaceId: string,
	attentionByWorkspace: ReadonlyMap<string, TerminalAttention>,
	manualUnread: Readonly<Record<string, unknown>>,
): TerminalAttention | null {
	return (
		attentionByWorkspace.get(workspaceId) ??
		(manualUnread[workspaceId] ? "review" : null)
	);
}

/** Unread: marked by hand, or the agent's review landed after you last looked. */
export function isCloudRowUnread(
	row: { agentStatus: string | null; agentStatusAt: Date | null },
	readAt: number | undefined,
	manuallyUnread: boolean,
): boolean {
	if (manuallyUnread) return true;
	const isRead =
		row.agentStatusAt === null || (readAt ?? 0) >= row.agentStatusAt.getTime();
	return row.agentStatus === "review" && !isRead;
}

export function cloudRowAttention(
	row: {
		status: string;
		agentStatus: string | null;
		agentStatusAt: Date | null;
	},
	readAt: number | undefined,
	manuallyUnread: boolean,
): TerminalAttention | null {
	if (row.status === "failed" || row.agentStatus === "failed") return "failed";
	if (row.agentStatus === "permission") return "permission";
	if (row.agentStatus === "working") return "working";
	return isCloudRowUnread(row, readAt, manuallyUnread) ? "review" : null;
}
