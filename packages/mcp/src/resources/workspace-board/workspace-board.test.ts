import { expect, test } from "bun:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createMcpServer } from "../../server";
import {
	MCP_APP_MIME_TYPE,
	WORKSPACE_BOARD_HTML,
	WORKSPACE_BOARD_URI,
} from "./workspace-board";

function openBoard() {
	const [, content = ""] =
		/<main id="board">(.*)<\/main>/.exec(WORKSPACE_BOARD_HTML) ?? [];
	const [, script = ""] =
		/<script>([\s\S]*)<\/script>/.exec(WORKSPACE_BOARD_HTML) ?? [];
	const board = { innerHTML: content, addEventListener() {} };
	const host = { postMessage() {} };
	let receive = (_event: { source: unknown; data: unknown }) => {};
	let wait: (() => void) | undefined;
	new Function(
		"window",
		"document",
		"ResizeObserver",
		"setTimeout",
		"clearTimeout",
		script,
	)(
		{
			parent: host,
			addEventListener: (_type: string, listener: typeof receive) => {
				receive = listener;
			},
		},
		{ getElementById: () => board },
		class {
			observe() {}
		},
		(callback: () => void) => {
			wait = callback;
		},
		() => {
			wait = undefined;
		},
	);
	return {
		board,
		endWait: () => wait?.(),
		send: (method: string, params: unknown) =>
			receive({ source: host, data: { jsonrpc: "2.0", method, params } }),
	};
}

const oneWorkspace = {
	structuredContent: { result: [{ id: "1", name: "Docs", status: "awake" }] },
};

test("has text before the result, and explains a result that never comes", () => {
	const { board, endWait, send } = openBoard();
	expect(board.innerHTML).toContain("Loading workspaces");

	endWait();
	expect(board.innerHTML).toContain("has not reached this card");

	send("ui/notifications/tool-result", oneWorkspace);
	expect(board.innerHTML).toContain(">Docs<");
});

test("keeps the workspaces on screen after the wait ends", () => {
	const { board, endWait, send } = openBoard();
	send("ui/notifications/tool-result", oneWorkspace);
	endWait();

	expect(board.innerHTML).toContain(">Docs<");
});

test("shows why a call was cancelled", () => {
	const { board, send } = openBoard();
	send("ui/notifications/tool-cancelled", { reason: "Stopped by the user" });

	expect(board.innerHTML).toBe('<p class="error">Stopped by the user</p>');
});

test("serves the workspace board and links workspaces_list to it", async () => {
	const server = createMcpServer();
	const [serverTransport, clientTransport] =
		InMemoryTransport.createLinkedPair();
	await server.connect(serverTransport);
	const client = new Client({ name: "test", version: "1.0.0" });
	await client.connect(clientTransport);
	try {
		const { resources } = await client.listResources();
		expect(resources).toContainEqual(
			expect.objectContaining({
				uri: WORKSPACE_BOARD_URI,
				mimeType: MCP_APP_MIME_TYPE,
			}),
		);

		const { contents } = await client.readResource({
			uri: WORKSPACE_BOARD_URI,
		});
		expect(contents).toHaveLength(1);
		expect(contents[0]).toMatchObject({
			mimeType: "text/html;profile=mcp-app",
			text: expect.stringContaining("ui/notifications/tool-result"),
		});

		const { tools } = await client.listTools();
		const list = tools.find((tool) => tool.name === "workspaces_list");
		expect(list?._meta).toEqual({
			ui: { resourceUri: "ui://paradev/workspace-board/v1" },
		});
	} finally {
		await client.close();
		await server.close();
	}
});
