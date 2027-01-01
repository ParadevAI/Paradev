import { describe, expect, test } from "bun:test";
import {
	type HistoryAgent,
	historyEntries,
	searchHistory,
} from "./historyEntries";

type SavedSession = Parameters<typeof historyEntries>[0][number];

const CLAUDE: HistoryAgent = {
	id: "config-claude",
	presetId: "claude",
	iconId: null,
	label: "Claude (work)",
};

function saved(overrides: Partial<SavedSession> = {}): SavedSession {
	return {
		sessionId: "saved-1",
		scopeId: "workspace",
		harness: "claude-acp",
		agentConfigId: "config-claude",
		launchTerminalId: null,
		harnessSessionId: "native-1",
		epoch: "epoch",
		status: "idle",
		title: "Saved chat",
		queuedCount: 0,
		updatedAt: 1000,
		closedAt: null,
		closedByUser: false,
		live: false,
		terminalId: null,
		...overrides,
	};
}

function discovered(...sessionIds: string[]) {
	return {
		harness: "claude-acp",
		agentConfigId: "config-claude",
		sessions: sessionIds.map((sessionId) => ({
			sessionId,
			cwd: "/repo",
			title: `Native ${sessionId}`,
			updatedAt: "2026-01-01T00:00:00Z",
		})),
	};
}

describe("historyEntries", () => {
	test("a chat both sources list is one entry that keeps its saved id and title", () => {
		const entries = historyEntries([saved()], [discovered("native-1")], []);
		expect(entries).toHaveLength(1);
		expect(entries[0]).toMatchObject({
			sessionId: "saved-1",
			title: "Saved chat",
			updatedAt: Date.parse("2026-01-01T00:00:00Z"),
		});
	});

	test("a conversation that runs now is left out of both sources", () => {
		const entries = historyEntries(
			[saved({ sessionId: "stopped-copy" }), saved({ live: true })],
			[discovered("native-1", "native-2")],
			[],
		);
		expect(entries.map((entry) => entry.harnessSessionId)).toEqual([
			"native-2",
		]);
	});

	test("every agent's chats are listed newest first, under the config's own name", () => {
		const entries = historyEntries(
			[
				saved({ updatedAt: 1000 }),
				saved({
					sessionId: "saved-2",
					harness: "codex-acp",
					agentConfigId: null,
					updatedAt: 2000,
				}),
			],
			[],
			[CLAUDE],
		);
		expect(entries.map((entry) => entry.agentLabel)).toEqual([
			"Codex",
			"Claude (work)",
		]);
	});

	test("a chat saved on a harness from before ACP is offered once, on that harness", () => {
		const entries = historyEntries(
			[saved({ harness: "claude-code" })],
			[discovered("native-1")],
			[CLAUDE],
		);
		expect(entries).toHaveLength(1);
		expect(entries[0]).toMatchObject({
			harness: "claude-code",
			sessionId: "saved-1",
			agentLabel: "Claude (work)",
		});
	});
});

test("search matches the title or the agent, in any case", () => {
	const entries = historyEntries(
		[saved(), saved({ harnessSessionId: "native-2", title: "Fix login" })],
		[],
		[CLAUDE],
	);
	expect(searchHistory(entries, " LOGIN ").map((entry) => entry.title)).toEqual(
		["Fix login"],
	);
	expect(searchHistory(entries, "claude (w")).toHaveLength(2);
	expect(searchHistory(entries, "nothing")).toEqual([]);
});
