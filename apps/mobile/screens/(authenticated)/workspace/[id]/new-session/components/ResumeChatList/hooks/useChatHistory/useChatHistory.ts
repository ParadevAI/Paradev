import { acpHarnessForPreset } from "@superset/chat/core";
import type { DiscoverSessionsResult } from "@superset/chat/protocol";
import { rawErrorMessage } from "@superset/i18n/errors";
import { isMissingProcedureError } from "@superset/shared/missing-procedure-error";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { getChatTransport } from "@/lib/chat";
import { useAcpChatEnabled } from "@/screens/(authenticated)/hooks/useAcpChatEnabled";
import { type HistoryAgent, historyEntries } from "../../utils/historyEntries";

const SAVED_LIMIT = 200;
// Listing an agent's history starts its process on the host.
const DISCOVERY_STALE_MS = 60_000;
const AGENT_NOT_INSTALLED = /was not found, so this chat cannot start/;
const NO_AGENTS: readonly HistoryAgent[] = [];

function unsupportedWhenAbsent(error: unknown): DiscoverSessionsResult {
	if (
		isMissingProcedureError(error) ||
		AGENT_NOT_INSTALLED.test(rawErrorMessage(error))
	)
		return { supported: false, sessions: [] };
	throw error;
}

/** The workspace's finished chats: those saved on the host, and those each agent keeps in its own history. */
export function useChatHistory({
	hostUrl,
	workspaceId,
	agents = NO_AGENTS,
}: {
	hostUrl: string | null;
	workspaceId: string | null;
	agents: readonly HistoryAgent[] | undefined;
}) {
	const chatEnabled = useAcpChatEnabled();
	const reachable = !!hostUrl && !!workspaceId;
	const [cursors, setCursors] = useState<Record<string, string[]>>({});

	const saved = useQuery({
		queryKey: ["chat-v3", "history", hostUrl, workspaceId],
		enabled: reachable,
		queryFn: () =>
			getChatTransport(hostUrl as string).listSessions({
				workspaceId: workspaceId as string,
				limit: SAVED_LIMIT,
			}),
	});

	const requests =
		reachable && chatEnabled
			? agents.flatMap((agent) => {
					const harness = acpHarnessForPreset(agent.presetId);
					if (!harness) return [];
					return [undefined, ...(cursors[agent.id] ?? [])].map((cursor) => ({
						agentConfigId: agent.id,
						harness,
						cursor,
					}));
				})
			: [];
	const pages = useQueries({
		queries: requests.map(({ agentConfigId, harness, cursor }) => ({
			queryKey: [
				"chat-v3",
				"discoverSessions",
				hostUrl,
				workspaceId,
				harness,
				agentConfigId,
				cursor ?? null,
			],
			staleTime: DISCOVERY_STALE_MS,
			retry: false,
			refetchOnWindowFocus: false,
			queryFn: () =>
				getChatTransport(hostUrl as string)
					.discoverSessions({
						workspaceId: workspaceId as string,
						harness,
						agentConfigId,
						...(cursor ? { cursor } : {}),
					})
					.catch(unsupportedWhenAbsent),
		})),
		combine: (results) => ({
			sessions: results.map((result) => result.data?.sessions),
			nextCursors: results.map((result) => result.data?.nextCursor),
			isFetching: results.some((result) => result.isFetching),
			errored: results.map((result) => result.isError),
			failed: results.filter((result) => result.isError),
		}),
	});

	const discovered = requests.flatMap(({ harness, agentConfigId }, index) => {
		const sessions = pages.sessions[index];
		return sessions ? [{ harness, agentConfigId, sessions }] : [];
	});
	const nextPages = requests.flatMap(({ agentConfigId }, index) => {
		const cursor = pages.nextCursors[index];
		return cursor && !cursors[agentConfigId]?.includes(cursor)
			? [{ agentConfigId, cursor }]
			: [];
	});

	return {
		entries: historyEntries(saved.data ?? [], discovered, agents),
		isLoading: reachable && (saved.isPending || pages.isFetching),
		isError: saved.isError || pages.failed.length > 0,
		/** Empty when the host's own saved chats are what failed. */
		failedAgents: saved.isError
			? []
			: agents
					.filter((agent) =>
						requests.some(
							(request, index) =>
								request.agentConfigId === agent.id && pages.errored[index],
						),
					)
					.map((agent) => agent.label),
		retry: () => {
			if (saved.isError) void saved.refetch();
			for (const page of pages.failed) void page.refetch();
		},
		hasMore: nextPages.length > 0,
		loadMore: () =>
			setCursors((current) => {
				const next = { ...current };
				for (const { agentConfigId, cursor } of nextPages)
					next[agentConfigId] = [...(next[agentConfigId] ?? []), cursor];
				return next;
			}),
	};
}
