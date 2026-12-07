import { presetForAnyHarness } from "@superset/chat/core";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { getChatTransport } from "@/lib/chat";
import {
	getHostServiceClientByUrl,
	hostServiceUrl,
} from "@/lib/host-service/client";
import { useTerminalSeenStore } from "@/screens/(authenticated)/stores/terminalSeenStore";
import { ATTENTION_PRIORITY, type TerminalAttention } from "./attention";
import { listChatsOrKeep, shownChats } from "./utils/listChatsOrKeep";
import { listOpenChats, type OpenChat } from "./utils/listOpenChats";

export interface TerminalsHost {
	organizationId: string;
	machineId: string;
	isOnline: boolean;
	/**
	 * Poll cadence override. Session marks on a list can be lazier than the
	 * tab strip of an open workspace — and the query key is shared, so when a
	 * workspace screen also observes this host, its faster interval wins for
	 * as long as it is open.
	 */
	refetchIntervalMs?: number;
	/** Lists only this workspace's chats, as desktop does for an open workspace. */
	workspaceId?: string;
}

export interface TerminalRowData {
	/** A chat has no PTY: `terminalId` is its chat session id. */
	kind: "terminal" | "chat";
	terminalId: string;
	workspaceId: string;
	/** What to show: the name the user gave the session, else the shell's. */
	title: string;
	/** The user's name on its own, for prefilling a rename. */
	customTitle: string | null;
	ts: number;
	/** Session creation time — the stable ordering key for tab strips. */
	createdAt: number;
	/** Host-clock timestamp of the binding's last agent event. */
	lastEventAt: number | null;
	/** Agent bound to the terminal via lifecycle hooks; null = plain shell. */
	agentId: string | null;
	/** Specific agent definition (a custom config id, or the preset id). */
	definitionId: string | null;
	attention: TerminalAttention | null;
	/** Set on chat rows: a finished chat resumes its agent session when opened. */
	chat?: { live: boolean; harness: string; harnessSessionId: string | null };
}

const TERMINALS_REFETCH_INTERVAL_MS = 5_000;

export function getHostTerminalsQueryKey(
	machineId: string | null,
	workspaceId?: string,
) {
	return workspaceId
		? (["host-terminals", "list", machineId, workspaceId] as const)
		: (["host-terminals", "list", machineId] as const);
}

async function fetchHostTerminals(
	hostUrl: string,
	workspaceId: string | undefined,
	previousChats: OpenChat[],
) {
	const client = getHostServiceClientByUrl(hostUrl);
	const [listed, bindings, { chats, chatsListed }] = await Promise.all([
		client.terminal.list.query({}),
		client.terminalAgents.list.query(),
		listChatsOrKeep(
			() => listOpenChats(getChatTransport(hostUrl), workspaceId),
			previousChats,
		),
	]);
	return { sessions: listed.sessions, bindings, chats, chatsListed };
}

type HostTerminalsData = Awaited<ReturnType<typeof fetchHostTerminals>>;

/**
 * Mirror of desktop's deriveTerminalAgentStatus. `permission` is a live
 * blocking state, never seen-gated; `review` is an unseen Stop — it clears
 * when the seen mark catches up to the binding's lastEventAt.
 */
function chatAttention(
	chat: OpenChat,
	lastSeenAt: number | undefined,
): TerminalAttention | null {
	switch (chat.status) {
		case "awaiting_input":
			return "permission";
		case "starting":
		case "running":
			return "working";
		case "dead":
			return "failed";
		case "idle":
			return chat.updatedAt > (lastSeenAt ?? 0) ? "review" : null;
		default:
			return null;
	}
}

// The host keeps no creation time for a chat; first sight keeps tabs still.
const chatFirstSeenAt = new Map<string, number>();

function attentionFromEvent(
	lastEventType: string,
	lastEventAt: number,
	lastSeenAt: number | undefined,
): TerminalAttention | null {
	switch (lastEventType) {
		case "PermissionRequest":
			return "permission";
		case "Start":
			return "working";
		case "Failed":
			return "failed";
		case "Stop":
			return lastEventAt > (lastSeenAt ?? 0) ? "review" : null;
		default:
			return null;
	}
}

export interface UseHostTerminalsResult {
	terminalsByWorkspace: Map<string, TerminalRowData[]>;
	/** Per-workspace attention rollup by desktop's status priority. */
	attentionByWorkspace: Map<string, TerminalAttention>;
	/**
	 * True once the host answered or failed (or is offline). Gates empty
	 * states only — existing rows always render (cache-first rule).
	 */
	isReady: boolean;
	/** True while the last answer from some host was a failure. */
	isError: boolean;
	/** True when every host's last chat list answered. */
	chatsListed: boolean;
}

/**
 * Live terminals served by a set of hosts — the host-wide `terminal.list`
 * joined with `terminalAgents.list` by terminalId, merged across hosts.
 * Terminals are the rows (they're the attachable unit and outlive their
 * agent); bindings supply what terminals can't: agent identity and attention.
 * Home passes the selected machine plus every addressed sandbox, so cloud
 * rows carry session marks the same way.
 */
export function useHostsTerminals(
	hosts: TerminalsHost[],
): UseHostTerminalsResult {
	const terminalSeenAt = useTerminalSeenStore((state) => state.terminalSeenAt);
	const queryClient = useQueryClient();

	const online = useMemo(
		() =>
			hosts
				.filter((host) => host.isOnline)
				.map((host) => ({
					machineId: host.machineId,
					hostUrl: hostServiceUrl(host.organizationId, host.machineId),
					refetchIntervalMs:
						host.refetchIntervalMs ?? TERMINALS_REFETCH_INTERVAL_MS,
					workspaceId: host.workspaceId,
				})),
		[hosts],
	);

	const queries = useQueries({
		queries: online.map((host) => ({
			queryKey: getHostTerminalsQueryKey(host.machineId, host.workspaceId),
			placeholderData: host.workspaceId
				? queryClient.getQueryData<HostTerminalsData>(
						getHostTerminalsQueryKey(host.machineId),
					)
				: undefined,
			refetchInterval: host.refetchIntervalMs,
			refetchIntervalInBackground: false,
			refetchOnWindowFocus: false,
			retry: 1,
			networkMode: "always" as const,
			queryFn: () =>
				fetchHostTerminals(
					host.hostUrl,
					host.workspaceId,
					shownChats({
						scoped: queryClient.getQueryData<HostTerminalsData>(
							getHostTerminalsQueryKey(host.machineId, host.workspaceId),
						)?.chats,
						hostWide: queryClient.getQueryData<HostTerminalsData>(
							getHostTerminalsQueryKey(host.machineId),
						)?.chats,
						workspaceId: host.workspaceId,
					}),
				),
		})),
	});

	return useMemo(() => {
		const terminalsByWorkspace = new Map<string, TerminalRowData[]>();
		const attentionByWorkspace = new Map<string, TerminalAttention>();

		for (const query of queries) {
			const bindingsByTerminal = new Map(
				(query.data?.bindings ?? []).map((binding) => [
					binding.terminalId,
					binding,
				]),
			);
			for (const session of query.data?.sessions ?? []) {
				if (session.exited) continue;
				const binding = bindingsByTerminal.get(session.terminalId);
				const attention = binding
					? attentionFromEvent(
							binding.lastEventType,
							binding.lastEventAt,
							terminalSeenAt[session.terminalId],
						)
					: null;
				const row: TerminalRowData = {
					kind: "terminal",
					terminalId: session.terminalId,
					workspaceId: session.workspaceId,
					title: session.title ?? (binding ? binding.agentId : "Terminal"),
					customTitle: session.customTitle,
					ts: binding?.lastEventAt ?? session.createdAt,
					createdAt: session.createdAt,
					lastEventAt: binding?.lastEventAt ?? null,
					agentId: binding?.agentId ?? null,
					definitionId: binding?.definitionId ?? binding?.agentId ?? null,
					attention,
				};
				const group = terminalsByWorkspace.get(session.workspaceId);
				if (group) group.push(row);
				else terminalsByWorkspace.set(session.workspaceId, [row]);

				// Stale statuses are worse than none: attention only from live data.
				if (attention) {
					const existing = attentionByWorkspace.get(session.workspaceId);
					if (
						!existing ||
						ATTENTION_PRIORITY[attention] > ATTENTION_PRIORITY[existing]
					) {
						attentionByWorkspace.set(session.workspaceId, attention);
					}
				}
			}
			for (const chat of query.data?.chats ?? []) {
				const agentId = presetForAnyHarness(chat.harness) ?? null;
				const attention = chatAttention(chat, terminalSeenAt[chat.sessionId]);
				let firstSeenAt = chatFirstSeenAt.get(chat.sessionId);
				if (firstSeenAt === undefined) {
					firstSeenAt = Date.now();
					chatFirstSeenAt.set(chat.sessionId, firstSeenAt);
				}
				const row: TerminalRowData = {
					kind: "chat",
					terminalId: chat.sessionId,
					workspaceId: chat.workspaceId,
					title: chat.title ?? agentId ?? chat.harness,
					customTitle: null,
					ts: chat.updatedAt,
					createdAt: firstSeenAt,
					lastEventAt: chat.updatedAt,
					agentId,
					definitionId: agentId,
					attention,
					chat: {
						live: chat.live,
						harness: chat.harness,
						harnessSessionId: chat.harnessSessionId,
					},
				};
				const group = terminalsByWorkspace.get(chat.workspaceId);
				if (group) group.push(row);
				else terminalsByWorkspace.set(chat.workspaceId, [row]);
				if (attention) {
					const existing = attentionByWorkspace.get(chat.workspaceId);
					if (
						!existing ||
						ATTENTION_PRIORITY[attention] > ATTENTION_PRIORITY[existing]
					) {
						attentionByWorkspace.set(chat.workspaceId, attention);
					}
				}
			}
		}
		for (const group of terminalsByWorkspace.values()) {
			group.sort((a, b) => b.ts - a.ts);
		}
		return {
			terminalsByWorkspace,
			attentionByWorkspace,
			// The host-wide placeholder can miss this workspace's chat; it is not an answer.
			isReady: queries.every(
				(query) =>
					(query.isSuccess && !query.isPlaceholderData) || query.isError,
			),
			isError: queries.some((query) => query.isError),
			chatsListed: queries.every(
				(query) => !query.isPlaceholderData && query.data?.chatsListed === true,
			),
		};
	}, [queries, terminalSeenAt]);
}

/**
 * One host's terminals — see `useHostsTerminals`. Pass `workspaceId` when the
 * caller only reads that workspace's rows.
 */
export function useHostTerminals(
	host: TerminalsHost | null,
	workspaceId?: string,
): UseHostTerminalsResult {
	const hosts = useMemo(
		() => (host ? [workspaceId ? { ...host, workspaceId } : host] : []),
		[host, workspaceId],
	);
	return useHostsTerminals(hosts);
}
