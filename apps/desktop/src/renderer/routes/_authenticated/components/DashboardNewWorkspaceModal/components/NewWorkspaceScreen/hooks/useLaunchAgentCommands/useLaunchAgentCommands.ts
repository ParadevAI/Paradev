import type { AvailableCommand } from "@superset/chat/protocol";
import { useQuery } from "@tanstack/react-query";
import {
	getHostServiceClientByUrl,
	hostServiceQueryRetry,
	hostServiceQueryRetryDelay,
} from "renderer/lib/host-service-client";

const NONE: AvailableCommand[] = [];

/** The commands a new chat with this agent would offer. A host that cannot say gives none. */
export function useLaunchAgentCommands({
	hostUrl,
	agent,
	projectId,
}: {
	hostUrl: string | null;
	agent: string | null;
	projectId?: string;
}): AvailableCommand[] {
	const query = useQuery({
		queryKey: ["launch-agent-commands", hostUrl, agent, projectId],
		enabled: Boolean(hostUrl && agent),
		staleTime: 60_000,
		retry: hostServiceQueryRetry,
		retryDelay: hostServiceQueryRetryDelay,
		queryFn: async (): Promise<AvailableCommand[]> => {
			if (!hostUrl || !agent) return NONE;
			const { commands } = await getHostServiceClientByUrl(
				hostUrl,
			).agents.commands.query({ agent, projectId });
			return commands;
		},
	});
	return query.data ?? NONE;
}
