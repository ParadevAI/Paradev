import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { hostQueryFn } from "renderer/lib/hostQueryFn";
import { useWorkspaceConnectionRefresh } from "../useWorkspaceConnectionRefresh";
import { useWorkspaceEvent } from "../useWorkspaceEvent";
import { useWorkspaceHostUrl } from "../useWorkspaceHostUrl";

type ListByWorkspaceClient = ReturnType<
	typeof getHostServiceClientByUrl
>["terminalAgents"]["listByWorkspace"];
type TerminalAgentBindings = Awaited<
	ReturnType<ListByWorkspaceClient["query"]>
>;
export type TerminalAgentBinding = TerminalAgentBindings[number];

/**
 * Keyed by workspaceId alone (globally unique): hostUrl in the key meant a
 * host-service port change cold-started every agent chip. The queryFn
 * resolves the current host URL at fetch time.
 */
export const TERMINAL_AGENT_BINDINGS_QUERY_KEY_PREFIX = [
	"terminal-agent-bindings",
] as const;

export function getTerminalAgentBindingsQueryKey(
	workspaceId: string,
	includeChatActivity = false,
) {
	if (includeChatActivity)
		return [
			...TERMINAL_AGENT_BINDINGS_QUERY_KEY_PREFIX,
			workspaceId,
			"activity",
		] as const;
	return [...TERMINAL_AGENT_BINDINGS_QUERY_KEY_PREFIX, workspaceId] as const;
}

/**
 * Map of `terminalId → agent binding` for a workspace, read from the host
 * store and invalidated on `agent:lifecycle` / `terminal:lifecycle` events.
 */
export function useTerminalAgentBindings(
	workspaceId: string,
	options?: { enabled?: boolean; includeChatActivity?: boolean },
): Map<string, TerminalAgentBinding> {
	const hostUrl = useWorkspaceHostUrl(workspaceId);
	const queryKey = useMemo(
		() =>
			getTerminalAgentBindingsQueryKey(
				workspaceId,
				options?.includeChatActivity,
			),
		[workspaceId, options?.includeChatActivity],
	);

	const enabled =
		(options?.enabled ?? true) && Boolean(workspaceId) && Boolean(hostUrl);

	const { data } = useQuery({
		queryKey,
		enabled,
		queryFn: hostQueryFn(hostUrl, (url, { signal }) =>
			getHostServiceClientByUrl(url).terminalAgents.listByWorkspace.query(
				{ workspaceId, includeChatActivity: options?.includeChatActivity },
				{ signal },
			),
		),
		staleTime: 30_000,
	});

	const invalidate = useWorkspaceConnectionRefresh(
		workspaceId,
		queryKey,
		enabled,
	);

	useWorkspaceEvent("agent:lifecycle", workspaceId, invalidate, enabled);
	useWorkspaceEvent("agent:bindings-changed", workspaceId, invalidate, enabled);
	useWorkspaceEvent("terminal:lifecycle", workspaceId, invalidate, enabled);

	return useMemo(() => {
		const map = new Map<string, TerminalAgentBinding>();
		for (const binding of data ?? []) {
			map.set(binding.terminalId, binding);
		}
		return map;
	}, [data]);
}

export function useTerminalAgentBinding(
	workspaceId: string,
	terminalId: string,
): TerminalAgentBinding | undefined {
	const bindings = useTerminalAgentBindings(workspaceId);
	return bindings.get(terminalId);
}
