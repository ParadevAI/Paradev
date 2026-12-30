import { afterAll, afterEach, expect, test } from "bun:test";
import {
	type ChatTransport,
	createSessionClient,
	type StreamSocket,
} from "@superset/chat/client";
import type { StoredItem } from "@superset/chat/core";
import type { ToolCall } from "@superset/chat/protocol";
import { useChatSession, useItemBody } from "@superset/chat/react";
import { useMemo, useState } from "react";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";
import { useChatActivityStore } from "../../../../stores/chatActivityStore";
import { ChatBodiesProvider } from "../../../ChatBodiesProvider";
import { useFilledHistory } from "../useFilledHistory";
import { useShownBodies } from "./useShownBodies";

registerDom();
afterAll(unregisterDom);
const { act, cleanup, render, waitFor } = await import(
	"@testing-library/react"
);
afterEach(cleanup);

const CURSOR = { epoch: "e1", seq: 1 };
const CALL = {
	id: "call",
	kind: "tool_call",
	title: "ls",
	toolKind: "execute",
	toolName: "Bash",
	status: "completed",
	content: [],
	startedAtMs: 1,
};

function liveChat() {
	const asked: string[][] = [];
	const answers: Record<string, unknown> = {
		getSession: { live: true, cursor: CURSOR, session: { harness: "claude" } },
		getOutline: {
			ok: true,
			outline: {
				session: { status: "idle", harness: "claude" },
				turns: [],
				items: [{ item: { ...CALL, bodyOmitted: true }, turnId: "t1" }],
				cursor: CURSOR,
			},
		},
		getItemBodies: { ok: true, items: [{ item: CALL, turnId: "t1" }] },
	};
	const transport = new Proxy({} as ChatTransport, {
		get:
			(_, procedure: string) =>
			async ({ itemIds }: { itemIds: string[] }) => {
				if (procedure === "getItemBodies") asked.push(itemIds);
				return answers[procedure];
			},
	});
	const createSocket = (): StreamSocket => ({
		onopen: null,
		onmessage: null,
		onclose: null,
		onerror: null,
		close() {},
	});
	const client = createSessionClient({
		sessionId: crypto.randomUUID(),
		transport,
		streamBaseUrl: "http://host.test",
		createSocket,
	});
	return { asked, client };
}

test("the activity sheet reads a live chat's tool bodies from the host, and nothing once the chat closes", async () => {
	const { asked, client } = liveChat();
	const stored = { request: () => {} };
	const sheetBodies = () => useChatActivityStore.getState().bodies;
	function View() {
		const chat = useChatSession({ client, hostReady: true });
		return (
			<ChatBodiesProvider bodies={useShownBodies(chat, stored, true)}>
				{chat.snapshot.items.size}
			</ChatBodiesProvider>
		);
	}

	const { container, unmount } = render(<View />);
	expect(sheetBodies()).toBe(stored);
	await waitFor(() => expect(container.textContent).toBe("1"));
	act(() => sheetBodies()?.request(["call"]));
	await waitFor(() => expect(asked).toEqual([["call"]]));
	expect(sheetBodies()).toMatchObject({
		status: "ok",
		retry: expect.any(Function),
	});

	unmount();
	expect(sheetBodies()).toBeNull();
	client.close();
});

test("while the box sleeps, a step of the saved chat opens with the body the API read", async () => {
	const { asked, client } = liveChat();
	const fromApi: string[][] = [];
	function Step({ item }: { item: ToolCall }) {
		useItemBody(item);
		return item.bodyOmitted ? "closed" : "open";
	}
	function View({ hostAnswers }: { hostAnswers: boolean }) {
		const chat = useChatSession({ client });
		const [read, setRead] = useState<StoredItem[]>([]);
		const stored = useMemo(
			() => ({
				request: (itemIds: readonly string[]) => {
					fromApi.push([...itemIds]);
					setRead([{ item: CALL as ToolCall, turnId: "t1" }]);
				},
			}),
			[],
		);
		const history = useFilledHistory(chat.snapshot, read);
		const item = history.items.get("call")?.item as ToolCall | undefined;
		return (
			<ChatBodiesProvider bodies={useShownBodies(chat, stored, hostAnswers)}>
				{item ? <Step item={item} /> : null}
			</ChatBodiesProvider>
		);
	}

	const { container, rerender, unmount } = render(<View hostAnswers={false} />);
	await waitFor(() => expect(container.textContent).toBe("open"));
	expect(fromApi).toEqual([["call"]]);
	rerender(<View hostAnswers />);
	await act(async () => {});
	expect(container.textContent).toBe("open");
	expect(asked).toEqual([]);
	unmount();
	client.close();
});
