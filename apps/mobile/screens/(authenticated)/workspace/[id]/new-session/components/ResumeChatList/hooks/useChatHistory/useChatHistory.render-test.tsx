import { afterAll, afterEach, expect, test } from "bun:test";
import {
	agentNotFoundMessage,
	type DiscoverSessionsInput,
	type DiscoverSessionsResult,
} from "@superset/chat/protocol";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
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
	chat = "on",
	listSessions = async () => [SAVED],
}: {
	/** Null when the host's agent list failed to load. */
	presets: string[] | null;
	discover: (input: DiscoverSessionsInput) => DiscoverSessionsResult;
	chat?: "on" | "off" | "loading" | "failed";
	listSessions?: () => Promise<(typeof SAVED)[]>;
}) {
	const asked: string[] = [];
	const refetched: string[] = [];
	const transport = {
		listSessions,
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
	const settingsQuery = {
		data:
			chat === "on" || chat === "off"
				? { experimentalChat: chat === "on" }
				: undefined,
		isPending: chat === "loading",
		isError: chat === "failed",
		refetch: () => refetched.push("settings"),
	} as Parameters<typeof useChatHistory>[0]["settingsQuery"];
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
				settingsQuery,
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
		presets: ["claude", "codex", "agy", "opencode"],
		discover: ({ agentConfigId }) => {
			if (agentConfigId === "claude") return page(["native-1"]);
			if (agentConfigId === "agy")
				throw new Error(`${agentNotFoundMessage("agy")} Install agy`);
			if (agentConfigId === "opencode")
				throw new TRPCClientError(
					'No procedure found on path "discoverSessions"',
				);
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

test("with chat off no agent is started", async () => {
	const { result, asked, ids } = render({
		presets: ["claude"],
		discover: () => page(["native-1"]),
		chat: "off",
	});
	await waitFor(() => expect(result.current.isLoading).toBe(false));
	expect(ids()).toEqual(["native-saved"]);
	expect(asked).toEqual([]);
});

test("a chat setting that is not known yet, or failed, is not an empty history", async () => {
	const loading = render({
		presets: ["claude"],
		discover: () => page([]),
		chat: "loading",
	});
	await waitFor(() => expect(loading.ids()).toEqual(["native-saved"]));
	expect(loading.result.current.isLoading).toBe(true);

	const failed = render({
		presets: ["claude"],
		discover: () => page([]),
		chat: "failed",
	});
	await waitFor(() => expect(failed.result.current.isLoading).toBe(false));
	expect(failed.result.current.isError).toBe(true);
	act(() => failed.result.current.retry());
	expect(failed.refetched).toEqual(["settings"]);
});

test("a host that does not serve chat has no history, and offers no retry", async () => {
	const notServed = () => {
		throw new TRPCClientError('No procedure found on path "listSessions"');
	};
	const { result, ids } = render({
		presets: ["claude"],
		discover: notServed,
		listSessions: async () => notServed(),
	});
	await waitFor(() => expect(result.current.isLoading).toBe(false));
	expect(ids()).toEqual([]);
	expect(result.current.isError).toBe(false);
});
