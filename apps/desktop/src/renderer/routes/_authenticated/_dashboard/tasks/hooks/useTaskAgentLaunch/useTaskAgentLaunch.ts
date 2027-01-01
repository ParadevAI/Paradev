import { errorMessage } from "@superset/i18n/errors";
import { toast } from "@superset/ui/sonner";
import { useState } from "react";
import type { AgentSelectAgent } from "renderer/components/AgentSelect";
import {
	agentLaunchPreset,
	useResolveOpenAsChat,
} from "renderer/hooks/useResolveOpenAsChat";

export function useTaskAgentLaunch(
	agents: readonly AgentSelectAgent[],
	selectedAgent: string,
	hostUrl: string | null,
) {
	const resolveOpenAsChat = useResolveOpenAsChat();
	const [checkingHost, setCheckingHost] = useState(false);

	const resolveLaunch = async () => {
		if (checkingHost) return null;
		const agent = agents.find((choice) => choice.id === selectedAgent);
		if (!agent) return {};

		setCheckingHost(true);
		try {
			const chat = await resolveOpenAsChat(agentLaunchPreset(agent), hostUrl);
			return chat ? { surface: "chat" as const } : {};
		} catch (error) {
			toast.error(errorMessage(error));
			return null;
		} finally {
			setCheckingHost(false);
		}
	};

	return { checkingHost, resolveLaunch };
}
