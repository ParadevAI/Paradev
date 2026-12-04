import type { ApiClient } from "./api-client";

export const AGENT_SURFACES = ["chat", "terminal"] as const;
export type AgentSurface = (typeof AGENT_SURFACES)[number];

/**
 * The surface a launch asked for, else the user's chat setting, as the desktop
 * modal, mobile and automations pick it. The host still opens a terminal for an
 * agent it cannot chat with.
 */
export async function resolveAgentSurface(
	api: Pick<ApiClient, "userSettings">,
	requested: AgentSurface | null | undefined,
): Promise<AgentSurface> {
	if (requested) return requested;
	const settings = await api.userSettings.get.query().catch(() => null);
	return settings?.experimentalChat ? "chat" : "terminal";
}
