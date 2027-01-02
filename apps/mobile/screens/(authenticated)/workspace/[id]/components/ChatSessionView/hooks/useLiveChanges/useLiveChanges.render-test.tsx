import { afterAll, afterEach, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);

const asked: unknown[] = [];

mockNative({
	"@/lib/chat": {
		getChatTransport: () => ({
			getTurnChanges: async (input: unknown) => {
				asked.push(input);
				return {
					before: "a",
					after: "b",
					files: [
						{
							path: "src/a.ts",
							status: "modified",
							additions: 3,
							deletions: 1,
						},
					],
				};
			},
		}),
	},
});
const { cleanup, renderHook, waitFor } = await import("@testing-library/react");
const { useLiveChanges } = await import("./useLiveChanges");
afterEach(cleanup);

test("the running turn's own changes are counted", async () => {
	const client = new QueryClient();
	const wrapper = ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={client}>{children}</QueryClientProvider>
	);
	const { result } = renderHook(
		() =>
			useLiveChanges({
				workspaceId: "ws-1",
				hostUrl: "https://relay.test/hosts/a",
				turn: { sessionId: "chat-1", turnId: "turn-1" },
				settledTools: 0,
			}),
		{ wrapper },
	);
	await waitFor(() =>
		expect(result.current).toEqual({
			changedCount: 1,
			additions: 3,
			deletions: 1,
		}),
	);
	expect(asked).toEqual([
		{
			workspaceId: "ws-1",
			sessionId: "chat-1",
			turnId: "turn-1",
			live: true,
		},
	]);
});
