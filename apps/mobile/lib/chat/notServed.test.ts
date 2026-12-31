import { afterEach, expect, test } from "bun:test";
import { createTRPCClient, httpLink } from "@trpc/client";
import { chatFetch, isChatNotServed } from "./notServed";

let server: ReturnType<typeof Bun.serve> | undefined;
afterEach(() => server?.stop(true));

async function errorFrom(answer: () => Response): Promise<unknown> {
	server?.stop(true);
	server = Bun.serve({ port: 0, fetch: answer });
	const client = createTRPCClient({
		links: [httpLink({ url: `${server.url}chat-v3/trpc`, fetch: chatFetch })],
	}) as unknown as { listSessions: { query: () => Promise<unknown> } };
	return client.listSessions.query().then(
		() => undefined,
		(error: unknown) => error,
	);
}

const trpcError = (status: number, message: string) =>
	Response.json(
		{ error: { message, code: -32603, data: { httpStatus: status } } },
		{ status },
	);

test("a host with no chat route, or too old for this call, does not serve chat", async () => {
	const noRoute = await errorFrom(
		() => new Response("404 Not Found", { status: 404 }),
	);
	expect(isChatNotServed(noRoute)).toBe(true);

	const tooOld = await errorFrom(() =>
		trpcError(404, 'No procedure found on path "listSessions"'),
	);
	expect(isChatNotServed(tooOld)).toBe(true);
});

test("a host that is offline, gone, broken or cut off is still a failure", async () => {
	const offline = await errorFrom(() => trpcError(503, "Host is not online"));
	expect(offline).toHaveProperty("message", "Host is not online");
	expect(isChatNotServed(offline)).toBe(false);

	const sandboxGone = await errorFrom(
		() =>
			new Response("This sandbox was not found\n\nSANDBOX_NOT_FOUND\n\nsfo", {
				status: 404,
				headers: { "x-vercel-error": "SANDBOX_NOT_FOUND" },
			}),
	);
	expect(String(sandboxGone)).toContain("This sandbox was not found");
	expect(isChatNotServed(sandboxGone)).toBe(false);

	const broken = await errorFrom(
		() => new Response("Internal Server Error", { status: 500 }),
	);
	expect(broken).toBeInstanceOf(Error);
	expect(isChatNotServed(broken)).toBe(false);

	const client = createTRPCClient({
		links: [httpLink({ url: "http://127.0.0.1:1", fetch: chatFetch })],
	}) as unknown as { listSessions: { query: () => Promise<unknown> } };
	const cutOff = await client.listSessions.query().catch((e: unknown) => e);
	expect(cutOff).toBeInstanceOf(Error);
	expect(isChatNotServed(cutOff)).toBe(false);
});
