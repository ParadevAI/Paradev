import { afterAll, afterEach, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";
import type { ChatTurn } from "../useTurnChanges";

registerDom();
afterAll(unregisterDom);

const SCREEN = "@/screens/(authenticated)/workspace/[id]";
const TURN_FILE = {
	path: "src/a.ts",
	status: "modified",
	additions: 3,
	deletions: 1,
};

const askedTurns: unknown[] = [];
let statusReads = 0;

mockNative({
	"@/lib/chat": {
		getChatTransport: () => ({
			getTurnChanges: async (input: unknown) => {
				askedTurns.push(input);
				return { before: "before", after: "after", files: [TURN_FILE] };
			},
		}),
	},
	"@/lib/host-service/client": {
		getHostServiceClientByUrl: () => ({
			git: {
				getStatus: {
					query: async () => {
						statusReads += 1;
						return {
							againstBase: [],
							staged: [],
							unstaged: [TURN_FILE, { ...TURN_FILE, path: "README.md" }],
						};
					},
				},
			},
		}),
	},
	[`${SCREEN}/hooks/useWorkspaceHostUrl`]: {
		useWorkspaceHostUrl: (workspaceId: string | null) => ({
			hostUrl: workspaceId && "https://relay.test/hosts/a",
			isResolving: false,
			retryHost: async () => {},
		}),
	},
});
const { cleanup, renderHook, waitFor } = await import("@testing-library/react");
const { useChangeset } = await import("./useChangeset");
afterEach(() => {
	cleanup();
	askedTurns.length = 0;
	statusReads = 0;
});

test("a turn narrows the list to its files, and leaving it lists the whole workspace", async () => {
	const client = new QueryClient();
	const wrapper = ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={client}>{children}</QueryClientProvider>
	);
	const view = renderHook(
		({ turn }: { turn: ChatTurn | null }) => useChangeset("ws-1", turn),
		{
			wrapper,
			initialProps: {
				turn: { sessionId: "chat-1", turnId: "turn-1" } as ChatTurn | null,
			},
		},
	);
	await waitFor(() => expect(view.result.current.status).toBe("ready"));
	expect(view.result.current).toMatchObject({
		additions: 3,
		deletions: 1,
		files: [
			{
				path: "src/a.ts",
				source: "commit",
				range: { fromHash: "before", commitHash: "after" },
			},
		],
	});

	expect(askedTurns).toEqual([
		{
			workspaceId: "ws-1",
			sessionId: "chat-1",
			turnId: "turn-1",
			live: true,
		},
	]);

	view.rerender({ turn: null });
	await waitFor(() => expect(view.result.current.status).toBe("ready"));
	expect(view.result.current.files.map((file) => file.path)).toEqual([
		"README.md",
		"src/a.ts",
	]);
});

test("the changes screen reads again each time it opens, a sheet only when they are old", async () => {
	const client = new QueryClient();
	const wrapper = ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={client}>{children}</QueryClientProvider>
	);
	const open = async (
		turn: ChatTurn | null,
		options?: { staleTime: number },
	) => {
		const view = renderHook(() => useChangeset("ws-1", turn, options), {
			wrapper,
		});
		await waitFor(() => expect(view.result.current.status).toBe("ready"));
		await waitFor(() => expect(client.isFetching()).toBe(0));
		view.unmount();
	};
	const turn = { sessionId: "chat-1", turnId: "turn-1" };

	await open(turn);
	await waitFor(() =>
		expect(
			client.getQueryCache().findAll({ queryKey: ["chat-turn-changes"] }),
		).toEqual([]),
	);
	await open(turn);
	expect(askedTurns).toHaveLength(2);

	await open(null, { staleTime: 0 });
	await open(null, { staleTime: 0 });
	expect(statusReads).toBe(2);
	await open(null);
	expect(statusReads).toBe(2);
});
