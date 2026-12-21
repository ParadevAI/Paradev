import { afterAll, expect, test } from "bun:test";
import { join } from "node:path";

const seen: Headers[] = [];
const api = Bun.serve({
	port: 0,
	fetch(request) {
		seen.push(request.headers);
		return Response.json({ people: [], devs: [] });
	},
});
afterAll(() => api.stop(true));

async function dev(env: Record<string, string>, ...args: string[]) {
	seen.length = 0;
	const run = Bun.spawn(
		[process.execPath, join(import.meta.dir, "main.ts"), ...args],
		{
			env: {
				PATH: process.env.PATH ?? "",
				DEV_API_URL: api.url.href,
				DEV_GROUP_ID: "chat-1",
				...env,
			},
			stdout: "pipe",
			stderr: "pipe",
		},
	);
	expect(await run.exited).toBe(0);
	return seen.map((headers) => ({
		chat: headers.get("x-dev-chat"),
		turn: headers.get("x-dev-turn"),
	}));
}

test("dev sends the turn token from DEV_TURN_TOKEN, and none when it is not set", async () => {
	expect(await dev({ DEV_TURN_TOKEN: "turn-token-1" }, "members")).toEqual([
		{ chat: "chat-1", turn: "turn-token-1" },
	]);
	expect(await dev({}, "members")).toEqual([{ chat: "chat-1", turn: null }]);
});
