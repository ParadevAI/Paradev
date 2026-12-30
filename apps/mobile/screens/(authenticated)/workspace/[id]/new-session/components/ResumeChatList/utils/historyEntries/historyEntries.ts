import type { ChatTransport } from "@superset/chat/client";
import { presetForAnyHarness } from "@superset/chat/core";
import type { DiscoveredSession } from "@superset/chat/protocol";
import { HOST_AGENT_PRESETS } from "@superset/shared/host-agent-presets";

type SavedSession = Awaited<ReturnType<ChatTransport["listSessions"]>>[number];

export interface HistoryAgent {
	id: string;
	presetId: string;
	iconId: string | null;
	label: string;
}

/** What one agent config lists in its own native history. */
export interface DiscoveredChats {
	harness: string;
	agentConfigId: string;
	sessions: DiscoveredSession[];
}

export interface HistoryEntry {
	key: string;
	harness: string;
	harnessSessionId: string;
	/** Null for a chat only the agent's own history knows. */
	sessionId: string | null;
	agentConfigId: string | null;
	agentIconId: string;
	agentLabel: string;
	title: string | undefined;
	/** 0 when the agent gave no date. */
	updatedAt: number;
}

/** The workspace's finished chats, newest first: one entry per agent conversation, without those that run now. */
export function historyEntries(
	saved: readonly SavedSession[],
	discovered: readonly DiscoveredChats[],
	agents: readonly HistoryAgent[],
): HistoryEntry[] {
	const running = new Set(
		saved.flatMap((row) =>
			row.live && row.harnessSessionId
				? [entryKey(row.harness, row.harnessSessionId)]
				: [],
		),
	);
	const entries = new Map<string, HistoryEntry>();
	const add = (
		chat: Pick<
			HistoryEntry,
			| "harness"
			| "harnessSessionId"
			| "sessionId"
			| "agentConfigId"
			| "title"
			| "updatedAt"
		>,
	) => {
		const presetId = presetForAnyHarness(chat.harness) ?? chat.harness;
		const key = entryKey(chat.harness, chat.harnessSessionId);
		if (running.has(key)) return;
		const known = entries.get(key);
		if (known) {
			known.title ??= chat.title;
			known.updatedAt = Math.max(known.updatedAt, chat.updatedAt);
			return;
		}
		const agent =
			agents.find((candidate) => candidate.id === chat.agentConfigId) ??
			agents.find((candidate) => candidate.presetId === presetId);
		entries.set(key, {
			...chat,
			key,
			agentIconId: agent?.iconId ?? presetId,
			agentLabel:
				agent?.label ??
				HOST_AGENT_PRESETS.find((preset) => preset.presetId === presetId)
					?.label ??
				presetId,
		});
	};

	for (const row of [...saved].sort((a, b) => b.updatedAt - a.updatedAt)) {
		if (row.live || !row.harnessSessionId) continue;
		add({
			harness: row.harness,
			harnessSessionId: row.harnessSessionId,
			sessionId: row.sessionId,
			agentConfigId: row.agentConfigId,
			title: row.title || undefined,
			updatedAt: row.updatedAt,
		});
	}
	for (const { harness, agentConfigId, sessions } of discovered) {
		for (const session of sessions) {
			add({
				harness,
				harnessSessionId: session.sessionId,
				sessionId: null,
				agentConfigId,
				title: session.title || undefined,
				updatedAt: Date.parse(session.updatedAt ?? "") || 0,
			});
		}
	}
	return [...entries.values()].sort((a, b) => b.updatedAt - a.updatedAt);
}

export function searchHistory(
	entries: readonly HistoryEntry[],
	query: string,
): readonly HistoryEntry[] {
	const wanted = query.trim().toLowerCase();
	if (!wanted) return entries;
	return entries.filter((entry) =>
		`${entry.title ?? ""} ${entry.agentLabel} ${entry.harnessSessionId}`
			.toLowerCase()
			.includes(wanted),
	);
}

function entryKey(harness: string, harnessSessionId: string): string {
	return `${presetForAnyHarness(harness) ?? harness}:${harnessSessionId}`;
}
