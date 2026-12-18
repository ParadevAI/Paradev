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

	it("gives up on a box that does not answer", async () => {
		const client = createExecClient({
			baseUrl: "http://box",
			token: "t0ken",
			timeoutMs: 10,
			fetch: (_url, init) =>
				new Promise((_resolve, reject) =>
					init.signal?.addEventListener("abort", () =>
						reject(init.signal?.reason),
					),
				),
		});
		const error = await client
			.processList({})
			.catch((caught: unknown) => caught);
		expect(error).toMatchObject({ method: "process/list", code: "NETWORK" });
	});

	it("refuses a reply larger than the limit", async () => {
		const client = createExecClient({
			baseUrl: "http://box",
			token: "t0ken",
			maxResponseBytes: 100,
			fetch: async () => new Response(`{"processes":[]}${" ".repeat(100)}`),
		});
		const error = await client
			.processList({})
			.catch((caught: unknown) => caught);
		expect(error).toMatchObject({
			method: "process/list",
			code: "INVALID_RESPONSE",
		});
	});

	it("keeps the status and code of a failed reply whose body breaks", async () => {
		const broken = (status: number) =>
			new Response(
				new ReadableStream({
					start(controller) {
						controller.error(new Error("connection reset"));
					},
				}),
				{ status },
			);
		const call = (status: number) =>
			createExecClient({
				baseUrl: "http://box",
				token: "t0ken",
				fetch: async () => broken(status),
			})
				.processList({})
				.catch((caught: unknown) => caught);
		const unauthorized = await call(401);
		expect(unauthorized).toBeInstanceOf(ExecClientError);
		expect(unauthorized).toMatchObject({
			status: 401,
			code: "UNAUTHORIZED",
			isAuthError: true,
		});
		expect((unauthorized as Error).cause).toBeInstanceOf(Error);
		expect(await call(200)).toMatchObject({ status: 200, code: "NETWORK" });
	});

	it("refuses to send a token over plain HTTP to a host that is not this machine", () => {
		expect(() =>
			createExecClient({ baseUrl: "http://box.example.com", token: "t0ken" }),
		).toThrow("plain HTTP");
		for (const baseUrl of [
			"https://box.example.com",
			"http://127.0.0.1:7700",
			"http://localhost:7700",
			"http://[::1]:7700",
		])
			expect(() => createExecClient({ baseUrl, token: "t0ken" })).not.toThrow();
	});
});
