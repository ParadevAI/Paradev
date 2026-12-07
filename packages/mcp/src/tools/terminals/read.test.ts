import { afterAll, afterEach, expect, test } from "bun:test";
import superjson from "superjson";
import type { McpContext } from "../../auth";
import { readTerminal } from "./read";

let bindings: Array<{ terminalId: string; chatSessionId?: string }> = [];

const relay = Bun.serve({
	port: 0,
	hostname: "127.0.0.1",
	fetch(request) {
		const procedure = new URL(request.url).pathname.split("/trpc/")[1];
		if (procedure === "terminal.snapshot") {
			return Response.json(
				{ error: { message: "Terminal session is not active" } },
				{ status: 404 },
			);
		}
		const data =
			procedure === "terminalAgents.listByWorkspace"
				? bindings
				: {
						ok: true,
						envelopes: [
							{
								event: {
									type: "item",
									item: { kind: "agent_message", text: "done" },
								},
							},
						],
					};
		return Response.json({ result: { data: superjson.serialize(data) } });
	},
});

const ctx = {
	relayUrl: `http://127.0.0.1:${relay.port}`,
	organizationId: "org-1",
	bearerToken: "jwt",
} as McpContext;
const input = {
	hostId: "host-1",
	workspaceId: "00000000-0000-4000-8000-000000000001",
	terminalId: "terminal-1",
};

afterEach(() => {
	bindings = [];
});
afterAll(() => relay.stop(true));

test("reads a chat agent's messages when its terminal has no screen", async () => {
	bindings = [{ terminalId: "terminal-1", chatSessionId: "chat-1" }];
	expect(await readTerminal(input, ctx)).toEqual({
		terminalId: "terminal-1",
		chatSessionId: "chat-1",
		text: "[agent] done",
	});
});

test("keeps the snapshot error for a terminal that is not a chat", async () => {
	await expect(readTerminal(input, ctx)).rejects.toThrow(/not active/);
});

test("does not look for a chat when the host did not answer", async () => {
	bindings = [{ terminalId: "terminal-1", chatSessionId: "chat-1" }];
	await expect(
		readTerminal(input, {
			...ctx,
			relayUrl: "http://127.0.0.1:1",
		}),
	).rejects.toThrow(/could not be reached/);
});
