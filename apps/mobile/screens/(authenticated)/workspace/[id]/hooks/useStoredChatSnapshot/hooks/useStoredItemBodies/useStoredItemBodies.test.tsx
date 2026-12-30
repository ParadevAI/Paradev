import { afterAll, afterEach, expect, test } from "bun:test";
import { loadStoredFirstPage, type StoredChat } from "@superset/chat/core";
import type { DurableEvent, ToolCall } from "@superset/chat/protocol";
import { useItemBody } from "@superset/chat/react";
import type { AppRouter } from "@superset/trpc";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createTRPCProxyClient, httpLink } from "@trpc/client";
import superjson from "superjson";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";
import { ChatBodiesProvider } from "../../../../components/ChatBodiesProvider";
import { storedSnapshotKey } from "../../utils/storedSnapshotKey";
import { useStoredItemBodies } from "./useStoredItemBodies";

registerDom();
afterAll(unregisterDom);
const { cleanup, render, waitFor } = await import("@testing-library/react");
afterEach(cleanup);

const CHAT_ID = "c1";
const CALL: ToolCall = {
	id: "call",
	kind: "tool_call",
	title: "ls",
	toolKind: "execute",
	toolName: "Bash",
	status: "completed",
	content: [],
	startedAtMs: 1,
};
const OUTLINED: ToolCall = { ...CALL, bodyOmitted: true };

function apiAnswering(answer: unknown) {
	const asked: { path: string; input: unknown }[] = [];
	const api = createTRPCProxyClient<AppRouter>({
		links: [
			httpLink({
				url: "http://api.test/trpc",
				transformer: superjson,
				fetch: async (request) => {
					const url = new URL(String(request));
					asked.push({
						path: url.pathname,
						input: superjson.parse(url.searchParams.get("input") ?? "null"),
					});
					return Response.json({
						result: { data: superjson.serialize(answer) },
					});
				},
			}),
		],
	});
	return { api, asked };
}

test("a tool row of a stored chat gets its body from chatHistory.itemBodies", async () => {
	const queries = new QueryClient();
	const key = storedSnapshotKey(CHAT_ID);
	queries.setQueryData(
		key,
		await loadStoredFirstPage(CHAT_ID, async () => ({
			epoch: "e1",
			events: [
				{
					seq: 1,
					version: 1,
					event: { type: "item", turnId: "t1", item: OUTLINED } as DurableEvent,
				},
			],
			nextBeforeSeq: null,
		})),
	);
	const { api, asked } = apiAnswering({
		epoch: "e1",
		items: [
			{ seq: 1, turnId: "t1", item: { ...CALL, rawInput: { command: "ls" } } },
		],
	});
	function Row() {
		useItemBody(OUTLINED);
		return null;
	}
	function View() {
		return (
			<ChatBodiesProvider bodies={useStoredItemBodies(api, CHAT_ID)}>
				<Row />
			</ChatBodiesProvider>
		);
	}
	render(
		<QueryClientProvider client={queries}>
			<View />
		</QueryClientProvider>,
	);

	const shown = () =>
		queries.getQueryData<StoredChat>(key)?.snapshot.items.get("call")?.item;
	await waitFor(() =>
		expect(shown()).toMatchObject({ rawInput: { command: "ls" } }),
	);
	expect(shown()).not.toHaveProperty("bodyOmitted");
	expect(asked).toEqual([
		{
			path: "/trpc/chatHistory.itemBodies",
			input: { chatSessionId: CHAT_ID, itemIds: ["call"] },
		},
	]);
	queries.clear();
});
