import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createExecServer } from "@superset/exec-server";
import { jobEventsOverHttp, postJobEventOverHttp } from "./job-events.ts";

interface Received {
	path: string;
	body: unknown;
}

let dir: string;
let api: ReturnType<typeof Bun.serve>;
let received: Received[] = [];
let failNext = 0;
let onReceive: () => void = () => {};

beforeAll(() => {
	dir = mkdtempSync(join(tmpdir(), "runner-job-events-"));
	api = Bun.serve({
		port: 0,
		fetch: async (request) => {
			if (failNext > 0) {
				failNext--;
				return new Response(null, { status: 503 });
			}
			received.push({
				path: new URL(request.url).pathname,
				body: await request.json(),
			});
			onReceive();
			return new Response(null, { status: 204 });
		},
	});
});

afterAll(() => {
	api.stop(true);
	rmSync(dir, { recursive: true, force: true });
});

const apiUrl = () => `${api.url.href}api/chats/box`;
const noWait = async () => {};

describe("job events", () => {
	test("posts one exited event when a process with notify.exit ends", async () => {
		received = [];
		const posted = new Promise<void>((resolve) => (onReceive = resolve));
		const server = createExecServer({
			root: join(dir, "jobs"),
			cwd: dir,
			notifier: jobEventsOverHttp(apiUrl(), { sleep: noWait }),
		});
		await server.call("process/start", {
			callId: "call-1",
			sessionId: "s1",
			processId: "j_exit",
			command: "exit 3",
			notify: { exit: true },
		});
		await posted;
		expect(received).toEqual([
			{
				path: "/api/chats/box/jobs/j_exit/events",
				body: {
					event: "process/exited",
					params: {
						processId: "j_exit",
						sessionId: "s1",
						status: "failed",
						exitCode: 3,
					},
				},
			},
		]);
	});

	test("retries a post the API failed", async () => {
		received = [];
		failNext = 1;
		const delays: number[] = [];
		const post = postJobEventOverHttp(apiUrl(), {
			sleep: async (ms) => void delays.push(ms),
		});
		await post("process/matched", {
			processId: "j_match",
			sessionId: "s1",
			lines: ["ERROR"],
		});
		expect(delays).toHaveLength(1);
		expect(received).toHaveLength(1);
		expect(received[0]?.path).toBe("/api/chats/box/jobs/j_match/events");
	});
});
