import type {
	AgentAttentionReason,
	AgentAttentionReport,
} from "@superset/shared/agent-attention";
import type { AgentLifecycleEventType, EventBus } from "../../events";

const SETTLE_MS = 2_000;

const REASONS: Partial<Record<AgentLifecycleEventType, AgentAttentionReason>> =
	{
		Stop: "finished",
		Failed: "failed",
		PermissionRequest: "needs_input",
	};

/**
 * Tells the API each time an agent wants the user back, one report per
 * session. The agent status report cannot do this: it merges every session of
 * the box into one value.
 */
export function startSandboxAgentAttentionReporter(args: {
	apiUrl: string;
	workspaceId: string;
	hostSecret: string;
	eventBus: Pick<EventBus, "onAgentLifecycle">;
	settleMs?: number;
	post?: typeof fetch;
}): () => void {
	const post = args.post ?? fetch;
	const pending = new Map<string, ReturnType<typeof setTimeout>>();

	const send = async (report: AgentAttentionReport) => {
		try {
			const response = await post(
				`${args.apiUrl}/api/cloud-workspaces/${args.workspaceId}/agent-attention`,
				{
					method: "POST",
					headers: {
						authorization: `Bearer ${args.hostSecret}`,
						"content-type": "application/json",
					},
					body: JSON.stringify(report),
					signal: AbortSignal.timeout(10_000),
				},
			);
			if (!response.ok) throw new Error(`answered ${response.status}`);
		} catch (error) {
			console.warn(
				"[sandbox-agent-attention] report failed:",
				error instanceof Error ? error.message : error,
			);
		}
	};

	const stopListening = args.eventBus.onAgentLifecycle(
		({ eventType, terminalId, agent }) => {
			// A queued prompt or an automatic approval resumes the agent at once.
			clearTimeout(pending.get(terminalId));
			pending.delete(terminalId);
			const reason = REASONS[eventType];
			if (!reason) return;
			pending.set(
				terminalId,
				setTimeout(() => {
					pending.delete(terminalId);
					void send({
						reason,
						terminalId,
						...(agent ? { agentId: agent.agentId } : {}),
					});
				}, args.settleMs ?? SETTLE_MS),
			);
		},
	);

	return () => {
		stopListening();
		for (const timer of pending.values()) clearTimeout(timer);
		pending.clear();
	};
}
