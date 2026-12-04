import type { ApiClient } from "./api-client";

export const AGENT_SURFACES = ["chat", "terminal"] as const;
export type AgentSurface = (typeof AGENT_SURFACES)[number];

/** A chat launch skips the host's model and effort checks, so a pinned one stays in a terminal. */
export async function resolveAgentSurface(
	api: Pick<ApiClient, "userSettings">,
	launch: {
		surface?: AgentSurface | null;
		model?: string | null;
		effort?: string | null;
	},
): Promise<AgentSurface> {
	if (launch.surface) return launch.surface;
	if (launch.model || launch.effort) return "terminal";
	const settings = await api.userSettings.get.query().catch(() => null);
	return settings?.experimentalChat ? "chat" : "terminal";
}
