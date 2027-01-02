import { signsInOnWorkspace } from "@superset/shared/cloud-agent-launch";
import { isBuiltInCloudAgent } from "renderer/routes/_authenticated/hooks/useCloudAccountAgents";

/** `withAccount` is undefined while the accounts load. */
export function pickDefaultCloudAgent({
	agentIds,
	saved,
	withAccount,
}: {
	agentIds: readonly string[];
	saved: string | null;
	withAccount: readonly string[] | undefined;
}): string | null {
	const offered = saved && agentIds.includes(saved) ? saved : null;
	const fallback = offered ?? agentIds[0] ?? null;
	if (!withAccount) return fallback;
	if (
		offered &&
		(withAccount.includes(offered) ||
			isBuiltInCloudAgent(offered) ||
			signsInOnWorkspace(offered))
	) {
		return offered;
	}
	return (
		agentIds.find((id) => withAccount.includes(id)) ??
		agentIds.find(isBuiltInCloudAgent) ??
		fallback
	);
}
