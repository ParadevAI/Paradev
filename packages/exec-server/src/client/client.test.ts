import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runConformance } from "../conformance";
import { execServerHandler } from "../handler";
import { createExecServer, type ExecServer } from "../server";
import { createExecClient, ExecClientError, type ExecFetch } from "./client";

let root: string;
let server: ExecServer;
let inProcess: ExecFetch;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "exec-client-"));
	server = createExecServer({ root: join(root, "jobs"), cwd: root });
	const handle = execServerHandler(
		server,
		(request) => request.headers.get("authorization") === "Bearer t0ken",
	);
	inProcess = (url, init) => handle(new Request(url, init));
});

afterEach(() => {
	server.stopAll();
	rmSync(root, { recursive: true, force: true });
});

describe("createExecClient", () => {
	it("passes the conformance cases against the in-process server", async () => {
		const report = await runConformance({
			baseUrl: "http://box",
			token: "t0ken",
			fetch: inProcess,
		});
		expect(report.failed).toEqual([]);
	});

	it("turns a 401 into a typed auth error", async () => {
		const client = createExecClient({
			baseUrl: "http://box",
			token: "expired",
			fetch: inProcess,
		});
		const error = await client
			.initialize({ sessionId: "s1" })
			.catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(ExecClientError);
		expect(error).toMatchObject({
			method: "initialize",
			status: 401,
			code: "UNAUTHORIZED",
			isAuthError: true,
		});
	});

	it("calls the token function once per request", async () => {
		let calls = 0;
		const client = createExecClient({
			baseUrl: "http://box",
			token: async () => {
				calls++;
				return "t0ken";
			},
			fetch: inProcess,
		});
		await client.initialize({ sessionId: "s1" });
		await client.processList({});
		await client.fsGetMetadata({ path: root });
		expect(calls).toBe(3);
	});

	it("refuses a result that does not match the schema", async () => {
		const client = createExecClient({
			baseUrl: "http://box",
			token: "t0ken",
			fetch: async () => Response.json({ processes: "none" }),
		});
		const error = await client
			.processList({})
			.catch((caught: unknown) => caught);
		expect(error).toMatchObject({
			method: "process/list",
			status: 200,
			code: "INVALID_RESPONSE",
		});
	});
});
