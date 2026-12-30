import { afterEach, expect, test } from "bun:test";
import type { ChatTransport } from "@superset/chat/client";
import { createTRPCClient, httpLink } from "@trpc/client";
import { chatFetch } from "@/lib/chat/notServed";
import { listEndedChats } from "./listEndedChats";

let server: ReturnType<typeof Bun.serve> | undefined;
afterEach(() => server?.stop(true));

function hostAnswering(answer: () => Response) {
	server = Bun.serve({ port: 0, fetch: answer });
	const client = createTRPCClient({
		links: [httpLink({ url: `${server.url}chat-v3/trpc`, fetch: chatFetch })],
	}) as unknown as {
		listSessions: { query: ChatTransport["listSessions"] };
	};
	return {
		listSessions: ((input) =>
			client.listSessions.query(input)) as ChatTransport["listSessions"],
	};
}

const trpcError = (status: number, message: string) =>
	Response.json(
		{ error: { message, code: -32603, data: { httpStatus: status } } },
		{ status },
	);

const chat = (sessionId: string, live: boolean, harnessSessionId: string) => ({
	sessionId,
	live,
	harnessSessionId,
});

test("a host with no chat route, or too old for this call, has no ended chats", async () => {
	const noRoute = hostAnswering(
		() => new Response("404 Not Found", { status: 404 }),
	);
	expect(await listEndedChats(noRoute, "w1")).toEqual([]);
	server?.stop(true);

	const tooOld = hostAnswering(() =>
		trpcError(404, 'No procedure found on path "listSessions"'),
	);
	expect(await listEndedChats(tooOld, "w1")).toEqual([]);
});

test("a host that is offline, gone, broken or cut off is still a failure", async () => {
	const offline = hostAnswering(() => trpcError(503, "Host is not online"));
	await expect(listEndedChats(offline, "w1")).rejects.toThrow(
		"Host is not online",
	);
	server?.stop(true);

	const sandboxGone = hostAnswering(
		() =>
			new Response("This sandbox was not found\n\nSANDBOX_NOT_FOUND\n\nsfo", {
				status: 404,
				headers: { "x-vercel-error": "SANDBOX_NOT_FOUND" },
			}),
	);
	await expect(listEndedChats(sandboxGone, "w1")).rejects.toThrow(
		"This sandbox was not found",
	);
	server?.stop(true);

	const broken = hostAnswering(
		() => new Response("Internal Server Error", { status: 500 }),
	);
	await expect(listEndedChats(broken, "w1")).rejects.toThrow();
	server?.stop(true);

	await expect(listEndedChats(broken, "w1")).rejects.toThrow();
});

test("lists stopped chats that no running chat has taken over", async () => {
	const host = hostAnswering(() =>
		Response.json({
			result: {
				data: [
					chat("running", true, "agent-1"),
					chat("replaced", false, "agent-1"),
					chat("ended", false, "agent-2"),
				],
			},
		}),
	);
	const ended = await listEndedChats(host, "w1");
	expect(ended.map((row) => row.sessionId)).toEqual(["ended"]);
});
