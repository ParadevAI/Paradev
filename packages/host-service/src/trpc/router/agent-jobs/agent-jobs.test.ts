import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	createExecServer,
	type ExecServer,
	type ProcessExited,
} from "@superset/exec-server";
import type { HostServiceContext } from "../../../types";
import { agentJobsRouter } from "./agent-jobs";

let root: string;
let cwd: string;
let server: ExecServer;
let exits: ProcessExited[];

function caller() {
	const ctx = {
		isAuthenticated: true,
		runtime: {
			agentJobs: server.runner,
			filesystem: { resolveWorkspaceRoot: () => cwd },
		},
	} as unknown as HostServiceContext;
	return agentJobsRouter.createCaller(ctx);
}

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "agent-jobs-router-"));
	cwd = mkdtempSync(join(tmpdir(), "agent-jobs-router-cwd-"));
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
	rmSync(cwd, { recursive: true, force: true });
});

describe("agentJobs router", () => {
	it("runs a command in the workspace and returns its output", async () => {
		const api = caller();
		const job = await api.exec({
			callId: "s1:c1",
			sessionId: "s1",
			workspaceId: "w1",
			command: "pwd",
		});
		let out = await api.output({
			sessionId: "s1",
			jobId: job.jobId,
			fromOffset: 0,
			waitMs: 2_000,
		});
		let text = out.chunk;
		while (out.status === "running") {
			out = await api.output({
				sessionId: "s1",
				jobId: job.jobId,
				fromOffset: out.nextOffset,
				waitMs: 2_000,
			});
			text += out.chunk;
		}
		expect(out.status).toBe("done");
		expect(text.trim().endsWith(cwd.split("/").pop() ?? "")).toBe(true);
	});

	it("reads and writes files by absolute path", async () => {
		const api = caller();
		const path = join(cwd, "nested", "a.txt");
		await api.writeFile({ path, base64: Buffer.from("hi").toString("base64") });
		const read = await api.readFile({ path });
		expect(Buffer.from(read.base64, "base64").toString()).toBe("hi");
		expect(await api.stat({ path: join(cwd, "missing") })).toEqual({
			exists: false,
		});
		const entries = await api.readdir({ path: join(cwd, "nested") });
		expect(entries).toEqual([{ name: "a.txt", isDirectory: false }]);
	});

	it("rejects relative paths, bad patterns and unknown jobs", async () => {
		const api = caller();
		await expect(api.readFile({ path: "a.txt" })).rejects.toThrow("absolute");
		await expect(
			api.output({
				sessionId: "s1",
				jobId: "j_x",
				fromOffset: 0,
				waitMs: 0,
				pattern: "(",
			}),
		).rejects.toThrow();
		await expect(
			api.output({
				sessionId: "s1",
				jobId: "j_missing",
				fromOffset: 0,
				waitMs: 0,
			}),
		).rejects.toThrow("not found");
	});

	it("is an alias of the exec server: list and exit notice", async () => {
		const api = caller();
		const job = await api.exec({
			callId: "s1:c2",
			sessionId: "s1",
			workspaceId: "w1",
			command: "sleep 1; echo hi",
			notify: { exit: true },
		});
		const listed = await server.call("process/list", { status: "running" });
		expect(listed.processes.map((p) => p.processId)).toEqual([job.jobId]);

		const out = await api.output({
			sessionId: "s1",
			jobId: job.jobId,
			fromOffset: 0,
			waitMs: 5_000,
		});
		expect(out.chunk).toBe("hi\n");
		const end = await api.output({
			sessionId: "s1",
			jobId: job.jobId,
			fromOffset: out.nextOffset,
			waitMs: 2_000,
		});
		expect(end.status).toBe("done");
		expect(exits).toEqual([
			{ processId: job.jobId, sessionId: "s1", status: "done", exitCode: 0 },
		]);
	});
});
