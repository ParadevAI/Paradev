import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { AGENT_IDENTITY_LABELS, type AgentIdentityId } from "./agent-catalog";

/** Why an agent wants the user back. `needs_input` is a tool approval or a question. */
export const AGENT_ATTENTION_REASONS = [
	"finished",
	"failed",
	"needs_input",
] as const;

export type AgentAttentionReason = (typeof AGENT_ATTENTION_REASONS)[number];

/** What a cloud workspace's box reports to the API. */
export interface AgentAttentionReport {
	reason: AgentAttentionReason;
	terminalId: string;
	agentId?: string;
}

/** The `data` of a push, which the phone reads when it is tapped. */
export interface AgentAttentionPushData {
	type: "agent_attention";
	organizationId: string;
	workspaceId: string;
	terminalId: string;
}

export function isAgentAttentionPushData(
	value: unknown,
): value is AgentAttentionPushData {
	if (typeof value !== "object" || value === null) return false;
	const data = value as Record<string, unknown>;
	return (
		data.type === "agent_attention" &&
		[data.organizationId, data.workspaceId, data.terminalId].every(
			(id) => typeof id === "string" && id.length > 0,
		)
	);
}

export function agentAttentionMessage({
	reason,
	agentId,
}: Pick<AgentAttentionReport, "reason" | "agentId">): MessageDescriptor {
	const agent = agentId
		? AGENT_IDENTITY_LABELS[agentId as AgentIdentityId]
		: undefined;
	switch (reason) {
		case "finished":
			return agent
				? msg({ message: `${agent} finished` })
				: msg({ message: "Your agent finished" });
		case "failed":
			return agent
				? msg({ message: `${agent} failed` })
				: msg({ message: "Your agent failed" });
		case "needs_input":
			return agent
				? msg({ message: `${agent} needs your answer or approval` })
				: msg({ message: "Your agent needs your answer or approval" });
	}
}
