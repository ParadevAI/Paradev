import { afterAll, afterEach, expect, test } from "bun:test";
import {
	type ChatTransport,
	createSessionClient,
	type StreamSocket,
} from "@superset/chat/client";
import { useChatSession } from "@superset/chat/react";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";
import { useChatActivityStore } from "../../../../stores/chatActivityStore";
import { ChatBodiesProvider } from "../../../ChatBodiesProvider";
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
			<ChatBodiesProvider bodies={useShownBodies(chat, stored)}>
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
