import { afterAll, afterEach, expect, test } from "bun:test";
import {
	agentNotFoundMessage,
	type DiscoverSessionsInput,
	type DiscoverSessionsResult,
} from "@superset/chat/protocol";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
const { act, cleanup, renderHook, waitFor } = await import(
	"@testing-library/react"
);
const { useChatHistory } = await import("./useChatHistory");

afterEach(cleanup);

const SAVED = {
	sessionId: "saved-1",
	scopeId: "workspace-1",
	harness: "claude-acp",
	agentConfigId: "claude",
	launchTerminalId: null,
	harnessSessionId: "native-saved",
	epoch: "epoch",
	status: "idle" as const,
	title: "Saved chat",
	queuedCount: 0,
	updatedAt: 1000,
	closedAt: null,
	closedByUser: false,
	live: false,
	terminalId: null,
};

const agent = (presetId: string) => ({
	id: presetId,
	presetId,
	iconId: null,
	label: presetId.toUpperCase(),
});

const page = (
	sessionIds: string[],
	nextCursor?: string,
): DiscoverSessionsResult => ({
	supported: true,
	sessions: sessionIds.map((sessionId) => ({ sessionId, cwd: "/repo" })),
	...(nextCursor ? { nextCursor } : {}),
});

function render({
	presets,
	discover,
	agentHistory = true,
}: {
	/** Null when the host's agent list failed to load. */
	presets: string[] | null;
	discover: (input: DiscoverSessionsInput) => DiscoverSessionsResult;
	agentHistory?: boolean;
}) {
	const asked: string[] = [];
	const refetched: string[] = [];
	const transport = {
		listSessions: async () => [SAVED],
		discoverSessions: async (input: DiscoverSessionsInput) => {
			asked.push([input.agentConfigId, input.cursor].filter(Boolean).join(":"));
			return discover(input);
		},
	};
	const agentsQuery = {
		data: presets?.map(agent),
		isPending: false,
		isError: presets === null,
		refetch: () => refetched.push("agents"),
	} as Parameters<typeof useChatHistory>[0]["agentsQuery"];
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	const { result } = renderHook(
		() =>
			useChatHistory({
				hostUrl: "http://host",
				workspaceId: "workspace-1",
				transport,
				agentsQuery,
				agentHistory,
			}),
		{
			wrapper: ({ children }: { children: ReactNode }) =>
				createElement(QueryClientProvider, { client }, children),
		},
	);
	const ids = () => result.current.entries.map((chat) => chat.harnessSessionId);
	return { result, asked, refetched, ids };
}

test("only an agent whose history failed is named, and only it is asked again", async () => {
	let codexWorks = false;
	const { result, asked, ids } = render({
		presets: ["claude", "codex", "gemini", "opencode"],
		discover: ({ agentConfigId }) => {
			if (agentConfigId === "claude") return page(["native-1"]);
			if (agentConfigId === "gemini")
				throw new Error(`${agentNotFoundMessage("gemini")} Install gemini`);
			if (agentConfigId === "opencode")
				throw new Error('No procedure found on path "discoverSessions"');
			if (codexWorks) return page(["native-codex"]);
			throw new Error("Not logged in");
		},
	});
	await waitFor(() => expect(result.current.isLoading).toBe(false));
	expect(result.current.failedAgents).toEqual(["CODEX"]);
	expect(ids()).toEqual(["native-saved", "native-1"]);

	codexWorks = true;
	asked.length = 0;
	act(() => result.current.retry());
	await waitFor(() => expect(ids()).toContain("native-codex"));
	expect(result.current.isError).toBe(false);
	expect(asked).toEqual(["codex"]);
});

test("a host that cannot list its agents shows the saved chats and says history is missing", async () => {
	const { result, refetched, ids } = render({
		presets: null,
		discover: () => page([]),
	});
	await waitFor(() => expect(result.current.isLoading).toBe(false));
	expect(ids()).toEqual(["native-saved"]);
	expect(result.current).toMatchObject({ isError: true, failedAgents: [] });
	act(() => result.current.retry());
	expect(refetched).toEqual(["agents"]);
});

test("a double tap on Load more asks once, and the last page ends it", async () => {
	const { result, asked, ids } = render({
		presets: ["claude"],
		discover: ({ cursor }) =>
			cursor ? page(["native-2"]) : page(["native-1"], "page-2"),
	});
	await waitFor(() => expect(result.current.hasMore).toBe(true));
	const { loadMore } = result.current;
	act(() => {
		loadMore();
		loadMore();
	});
	await waitFor(() => expect(ids()).toContain("native-2"));
	expect(result.current.hasMore).toBe(false);
	expect(asked).toEqual(["claude", "claude:page-2"]);
});

test("without agent history no agent is started", async () => {
	const { result, asked, ids } = render({
		presets: ["claude"],
		discover: () => page(["native-1"]),
		agentHistory: false,
	});
	await waitFor(() => expect(result.current.isLoading).toBe(false));
	expect(ids()).toEqual(["native-saved"]);
	expect(asked).toEqual([]);
});
