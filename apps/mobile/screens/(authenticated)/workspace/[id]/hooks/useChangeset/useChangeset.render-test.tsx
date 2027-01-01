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

mockNative({
	"@/lib/chat": {
		getChatTransport: () => ({
			getTurnChanges: async () => ({
				before: "before",
				after: "after",
				files: [TURN_FILE],
			}),
		}),
	},
	"@/lib/host-service/client": {
		getHostServiceClientByUrl: () => ({
			git: {
				getStatus: {
					query: async () => ({
						againstBase: [],
						staged: [],
						unstaged: [TURN_FILE, { ...TURN_FILE, path: "README.md" }],
					}),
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
afterEach(cleanup);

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

	view.rerender({ turn: null });
	await waitFor(() => expect(view.result.current.status).toBe("ready"));
	expect(view.result.current.files.map((file) => file.path)).toEqual([
		"README.md",
		"src/a.ts",
	]);
});
