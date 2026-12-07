import type { ApiClient } from "./api-client";

export type AgentSurface = "chat" | "terminal";

export async function resolveAgentSurface(
	api: Pick<ApiClient, "userSettings">,
): Promise<AgentSurface> {
	try {
		const settings = await api.userSettings.get.query();
		return settings.experimentalChat ? "chat" : "terminal";
	} catch (error) {
		process.stderr.write(
			`Could not read your chat setting, so the agent opens as a terminal: ${error instanceof Error ? error.message : String(error)}\n`,
		);
		return "terminal";
	}
}
