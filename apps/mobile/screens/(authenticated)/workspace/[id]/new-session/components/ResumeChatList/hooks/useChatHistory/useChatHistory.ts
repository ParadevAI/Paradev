import type { ChatTransport } from "@superset/chat/client";
import { acpHarnessForPreset } from "@superset/chat/core";
import {
	type DiscoverSessionsResult,
	isAgentNotFound,
} from "@superset/chat/protocol";
import { rawErrorMessage } from "@superset/i18n/errors";
import {
	skipToken,
	type UseQueryResult,
	useQueries,
	useQuery,
} from "@tanstack/react-query";
import { useState } from "react";
import { isChatNotServed } from "@/lib/chat/notServed";
import { type HistoryAgent, historyEntries } from "../../utils/historyEntries";

const SAVED_LIMIT = 200;
// Listing an agent's history starts its process on the host.
const DISCOVERY_STALE_MS = 60_000;
const NO_AGENTS: readonly HistoryAgent[] = [];

function unsupportedWhenAbsent(error: unknown): DiscoverSessionsResult {
	if (isChatNotServed(error) || isAgentNotFound(rawErrorMessage(error)))
		return { supported: false, sessions: [] };
	throw error;
}

function emptyWhenNotServed(error: unknown): [] {
	if (isChatNotServed(error)) return [];
	throw error;
}

export function chatHistoryQueryKey(
	hostUrl: string | null,
	workspaceId: string,
) {
	return ["chat-v3", "history", hostUrl, workspaceId];
}

/** The workspace's finished chats: those saved on the host, and those each agent keeps in its own history. */
export function useChatHistory({
	hostUrl,
	workspaceId,
	transport,
	agentsQuery,
	settingsQuery,
}: {
	hostUrl: string | null;
	workspaceId: string;
	/** Null while the workspace's host is not known. */
	transport: Pick<ChatTransport, "listSessions" | "discoverSessions"> | null;
	agentsQuery: Pick<
		UseQueryResult<readonly HistoryAgent[]>,
		"data" | "isPending" | "isError"
	> & { refetch: () => unknown };
	/** With chat on, each agent is asked for its own history too. */
	settingsQuery: Pick<
		UseQueryResult<{ experimentalChat: boolean }>,
		"data" | "isPending" | "isError"
	> & { refetch: () => unknown };
}) {
	const agentHistory = settingsQuery.data?.experimentalChat === true;
	const settingsFailed = settingsQuery.isError && !settingsQuery.data;
	const agents = agentsQuery.data ?? NO_AGENTS;
	const agentsFailed = agentHistory && agentsQuery.isError && !agentsQuery.data;
	const [cursors, setCursors] = useState<Record<string, string[]>>({});

	const saved = useQuery({
		queryKey: chatHistoryQueryKey(hostUrl, workspaceId),
		queryFn: transport
			? () =>
					transport
						.listSessions({ workspaceId, limit: SAVED_LIMIT })
						.catch(emptyWhenNotServed)
			: skipToken,
		networkMode: "always",
	});

	const requests =
		transport && agentHistory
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
			networkMode: "always" as const,
			queryFn: transport
				? () =>
						transport
							.discoverSessions({
								workspaceId,
								harness,
								agentConfigId,
								...(cursor ? { cursor } : {}),
							})
							.catch(unsupportedWhenAbsent)
				: skipToken,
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
		isLoading:
			saved.isPending ||
			settingsQuery.isPending ||
			agentsQuery.isPending ||
			pages.isFetching,
		isError:
			saved.isError ||
			settingsFailed ||
			agentsFailed ||
			pages.failed.length > 0,
		/** Empty when more than single agents failed. */
		failedAgents:
			saved.isError || settingsFailed || agentsFailed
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
			if (settingsFailed) void settingsQuery.refetch();
			if (agentsFailed) void agentsQuery.refetch();
			for (const page of pages.failed) void page.refetch();
		},
		hasMore: nextPages.length > 0,
		loadMore: () =>
			setCursors((current) => {
				const next = { ...current };
				for (const { agentConfigId, cursor } of nextPages)
					next[agentConfigId] = [
						...new Set([...(next[agentConfigId] ?? []), cursor]),
					];
				return next;
			}),
	};
}
