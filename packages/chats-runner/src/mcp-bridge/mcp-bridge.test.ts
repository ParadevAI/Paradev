import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { generateKeyPair, SignJWT } from "jose";
import { createExecTokenVerifier, createTokenVerifier } from "../auth/auth.ts";
import { Hub } from "../hub/hub.ts";
import { startRunnerServer } from "../server/server.ts";
import {
	createMcpBridge,
	type McpBridge,
	mcpJsonServers,
} from "./mcp-bridge.ts";

const { privateKey, publicKey } = await generateKeyPair("ES256");
const BOX = "box-1";
const MAX_BODY_BYTES = 64 * 1024;
let dir: string;
let bridge: McpBridge;
let server: Server;
let base: string;
let remote: ReturnType<typeof Bun.serve>;
const remoteSeen: { authorization: string | null; body: unknown }[] = [];

const execToken = () =>
	new SignJWT({ scope: "exec" })
		.setProtectedHeader({ alg: "ES256" })
		.setAudience(BOX)
		.setExpirationTime("10m")
		.sign(privateKey);

const controlToken = () =>
	new SignJWT({ scope: "control", sid: "group-1" })
		.setProtectedHeader({ alg: "ES256" })
		.setAudience(BOX)
		.setExpirationTime("2m")
		.sign(privateKey);

async function connect(name: string) {
	const client = new Client({ name: "bridge-test", version: "1.0.0" });
	await client.connect(
		new StreamableHTTPClientTransport(new URL(`${base}/mcp/${name}`), {
			requestInit: {
				headers: { authorization: `Bearer ${await execToken()}` },
			},
		}),
	);
	return client;
}

const post = (path: string, token: string) =>
	fetch(`${base}${path}`, {
		method: "POST",
		headers: {
			authorization: `Bearer ${token}`,
			"content-type": "application/json",
			accept: "application/json, text/event-stream",
		},
		body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
	});

/** Sends the headers and a body one byte over the limit, and never ends the body. */
const openPost = (path: string, headers: Record<string, string>) =>
	new Promise<number>((resolve, reject) => {
		const req = httpRequest(`${base}${path}`, {
			method: "POST",
			headers: { "transfer-encoding": "chunked", ...headers },
		});
		req.on("response", (res) => {
			resolve(res.statusCode ?? 0);
			req.destroy();
		});
		req.on("error", reject);
		req.write("x".repeat(MAX_BODY_BYTES + 1));
	});

const pidOf = (result: unknown) =>
	(result as { content: { text: string }[] }).content[0]?.text;

beforeAll(async () => {
	dir = mkdtempSync(join(tmpdir(), "runner-mcp-"));
	process.env.BRIDGE_TEST_KEY = "remote-secret";
	remote = Bun.serve({
		port: 0,
		fetch: async (request) => {
			remoteSeen.push({
				authorization: request.headers.get("authorization"),
				body: await request.json(),
			});
			return Response.json({ jsonrpc: "2.0", id: 1, result: { tools: [] } });
		},
	});
	writeFileSync(
		join(dir, "mcp.json"),
		JSON.stringify({
			mcpServers: {
				local: {
					command: process.execPath,
					args: [join(import.meta.dir, "test-server", "test-server.ts")],
				},
				remote: {
					url: remote.url.href,
					headers: { authorization: "Bearer ${BRIDGE_TEST_KEY}" },
				},
			},
		}),
	);
	bridge = createMcpBridge({
		servers: mcpJsonServers(dir),
		verify: createExecTokenVerifier({ publicKey, boxId: BOX }),
		cwd: dir,
		maxBodyBytes: MAX_BODY_BYTES,
	});
	server = await startRunnerServer({
		port: 0,
		hub: new Hub(() => Promise.reject(new Error("no sessions in this test"))),
		verify: createTokenVerifier({ publicKey, boxId: BOX }),
		settle: async () => {},
		busy: () => false,
		mcp: bridge,
	});
	base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
	await bridge.close();
	server.close();
	remote.stop(true);
	delete process.env.BRIDGE_TEST_KEY;
	rmSync(dir, { recursive: true, force: true });
});

describe("the box's MCP bridge", () => {
	test("serves a command server's tools over HTTP", async () => {
		const client = await connect("local");
		const { tools } = await client.listTools();
		expect(tools.map((t) => t.name)).toEqual(["whoami", "exit"]);
		expect(pidOf(await client.callTool({ name: "whoami" }))).toMatch(
			/^pid \d+$/,
		);
		await client.close();
	});

	test("starts a command server again after it exits", async () => {
		const client = await connect("local");
		const before = pidOf(await client.callTool({ name: "whoami" }));
		await expect(client.callTool({ name: "exit" })).rejects.toThrow(/exited/);
		const after = pidOf(await client.callTool({ name: "whoami" }));
		expect(after).toMatch(/^pid \d+$/);
		expect(after).not.toBe(before);
		await client.close();
	});

	test("sends a url server's requests from the box with the entry's headers", async () => {
		const res = await post("/mcp/remote", await execToken());
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({
			jsonrpc: "2.0",
			id: 1,
			result: { tools: [] },
		});
		expect(remoteSeen).toEqual([
			{
				authorization: "Bearer remote-secret",
				body: { jsonrpc: "2.0", id: 1, method: "tools/list" },
			},
		]);
	});

	test("answers 404 for a name that is not in the list", async () => {
		const res = await post("/mcp/missing", await execToken());
		expect(res.status).toBe(404);
	});

	test("refuses a caller with no token before it reads the body", async () => {
		expect(await openPost("/mcp/local", {})).toBe(401);
	});

	test("refuses a body over the limit", async () => {
		expect(
			await openPost("/mcp/local", {
				authorization: `Bearer ${await execToken()}`,
			}),
		).toBe(413);
	});

	test("refuses a control token", async () => {
		const res = await post("/mcp/local", await controlToken());
		expect(res.status).toBe(401);
	});
});

describe("a command server that never finishes starting", () => {
	test("is stopped at the time limit, its request gets an error, and the next request starts it again", async () => {
		const pids = join(dir, "silent-pids");
		const silent = createMcpBridge({
			servers: () => [
				{
					name: "silent",
					config: {
						command: "sh",
						args: ["-c", `echo $$ >> ${pids}; exec cat > /dev/null`],
					},
				},
			],
			verify: createExecTokenVerifier({ publicKey, boxId: BOX }),
			cwd: dir,
			startTimeoutMs: 50,
		});
		const call = async () =>
			silent.handle(
				new Request("http://box/mcp/silent", {
					method: "POST",
					headers: {
						authorization: `Bearer ${await execToken()}`,
						"content-type": "application/json",
						accept: "application/json, text/event-stream",
					},
					body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
				}),
			);
		const first = await call();
		expect(first.status).toBe(502);
		expect(((await first.json()) as { error: string }).error).toBe(
			'MCP server "silent" did not start: it did not finish the MCP handshake within 50 ms',
		);
		expect((await call()).status).toBe(502);
		const started = readFileSync(pids, "utf8").trim().split("\n").map(Number);
		expect(started).toHaveLength(2);
		for (const pid of started) expect(() => process.kill(pid, 0)).toThrow();
		await silent.close();
	});
});
