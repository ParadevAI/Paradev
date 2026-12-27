import {
	MANAGED_AGENTS,
	type ManagedAgent,
} from "renderer/routes/_authenticated/components/AgentAccounts/utils/visibleQuotaAgents";
import type { AccountOrderEntry } from "renderer/routes/_authenticated/utils/agentAccounts";

export function reorderedAgents(
	before: readonly AccountOrderEntry[],
	after: readonly AccountOrderEntry[],
): ManagedAgent[] {
	const keysOf = (order: readonly AccountOrderEntry[], agent: string) =>
		order
			.filter((entry) => entry.agent === agent)
			.map((entry) => entry.key)
			.join("\n");
	return MANAGED_AGENTS.filter(
		(agent) => keysOf(before, agent) !== keysOf(after, agent),
	);
}
