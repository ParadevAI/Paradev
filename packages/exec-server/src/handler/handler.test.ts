import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
	ExecMethod,
	ExecParams,
	ExecResult,
	ProcessExited,
} from "../protocol";
import { createExecServer, type ExecServer } from "../server";
import { execServerHandler } from "./handler";

let root: string;
let server: ExecServer;
let exits: ProcessExited[];

async function post<M extends ExecMethod>(
	method: M,
	params: ExecParams<M>,
): Promise<ExecResult<M>> {
	const handle = execServerHandler(server, () => true);
	return handle(
		new Request(`http://box/exec/v1/${method}`, {
			method: "POST",
			body: JSON.stringify(params),
		}),
	).then((response) => response.json() as Promise<ExecResult<M>>);
}

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "exec-handler-"));
	exits = [];
	server = createExecServer({
		root: join(root, "jobs"),
		cwd: root,
		notifier: { exited: (event) => exits.push(event), matched: () => {} },
	});
});

afterEach(() => {
	server.stopAll();
	rmSync(root, { recursive: true, force: true });
});

describe("execServerHandler", () => {
	it("starts a process, reads it, lists it and reports one exit", async () => {
		const started = await post("process/start", {
			callId: "s1:c1",
			sessionId: "s1",
			command: "sleep 1; echo hi",
			notify: { exit: true },
		});
		expect(started.status).toBe("running");

		const listed = await post("process/list", { status: "running" });
		expect(listed.processes.map((p) => p.processId)).toEqual([
			started.processId,
		]);

		const read = await post("process/read", {
			sessionId: "s1",
			processId: started.processId,
			fromOffset: 0,
			waitMs: 5_000,
		});
		expect(read.chunk).toBe("hi\n");
		const end = await post("process/read", {
			sessionId: "s1",
			processId: started.processId,
			fromOffset: read.nextOffset,
			waitMs: 2_000,
		});
		expect(end.status).toBe("done");
		expect(exits).toEqual([
			{
				processId: started.processId,
				sessionId: "s1",
				status: "done",
				exitCode: 0,
			},
		]);
	});

	it("refuses a body over the limit while it streams, before it ends", async () => {
		const handle = execServerHandler(server, () => true, { maxBodyBytes: 10 });
		const endless = new ReadableStream<Uint8Array>({
			start(controller) {
				controller.enqueue(new TextEncoder().encode("x".repeat(11)));
			},
		});
		const response = await handle(
			new Request("http://box/exec/v1/process/list", {
				method: "POST",
				body: endless,
				duplex: "half",
			} as RequestInit),
		);
		expect(response.status).toBe(413);
		expect(await response.json()).toMatchObject({
			error: { code: "PAYLOAD_TOO_LARGE" },
		});
	});
});
