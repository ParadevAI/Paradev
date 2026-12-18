import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runConformance } from "@superset/exec-server/conformance";
import { generateKeyPair, SignJWT } from "jose";
import { createExecTokenVerifier, createTokenVerifier } from "../auth/auth.ts";
import { Hub } from "../hub/hub.ts";
import { startRunnerServer } from "../server/server.ts";
import { type BoxExec, createBoxExec } from "./exec.ts";

const { privateKey, publicKey } = await generateKeyPair("ES256");
const BOX = "box-1";
const MAX_BODY_BYTES = 64 * 1024;
let dir: string;
let exec: BoxExec;
let server: Server;
let base: string;

const execToken = (aud = BOX) =>
	new SignJWT({ scope: "exec" })
		.setProtectedHeader({ alg: "ES256" })
		.setSubject("chats-api")
		.setAudience(aud)
		.setIssuedAt()
		.setExpirationTime("10m")
		.sign(privateKey);

const controlToken = () =>
	new SignJWT({ scope: "control", sid: "group-1" })
		.setProtectedHeader({ alg: "ES256" })
		.setAudience(BOX)
		.setExpirationTime("2m")
		.sign(privateKey);

const post = (
	path: string,
	token: string,
	body: unknown = { sessionId: "s1" },
) =>
	fetch(`${base}${path}`, {
		method: "POST",
		headers: {
			authorization: `Bearer ${token}`,
			"content-type": "application/json",
		},
		body: JSON.stringify(body),
	});

/** Sends the headers and a first piece of the body, and never ends the body. */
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

beforeAll(async () => {
	dir = mkdtempSync(join(tmpdir(), "runner-exec-"));
	exec = createBoxExec({
		cwd: dir,
		jobsDir: join(dir, ".exec", "jobs"),
		verify: createExecTokenVerifier({ publicKey, boxId: BOX }),
		maxBodyBytes: MAX_BODY_BYTES,
	});
	server = await startRunnerServer({
		port: 0,
		hub: new Hub(() => Promise.reject(new Error("no sessions in this test"))),
		verify: createTokenVerifier({ publicKey, boxId: BOX }),
		settle: async () => {},
		busy: () => false,
		exec,
	});
	base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
	exec.server.stopAll();
	server.close();
	rmSync(dir, { recursive: true, force: true });
});

describe("exec/v1 on the runner's port", () => {
	test("passes the conformance suite with an exec token for this box", async () => {
		const report = await runConformance({
			baseUrl: base,
			token: await execToken(),
		});
		expect(report.failed).toEqual([]);
		expect(report.passed.length).toBeGreaterThan(10);
	});

	test("refuses an exec token for another box", async () => {
		const res = await post("/exec/v1/initialize", await execToken("box-2"));
		expect(res.status).toBe(401);
	});

	test("refuses a control token", async () => {
		const res = await post("/exec/v1/initialize", await controlToken());
		expect(res.status).toBe(401);
	});

	test("an exec token can't call the turn routes", async () => {
		const res = await post("/turns", await execToken());
		expect(res.status).toBe(401);
	});

	test("runs calls in the configured folder", async () => {
		const res = await post("/exec/v1/initialize", await execToken());
		expect(((await res.json()) as { cwd: string }).cwd).toBe(dir);
	});

	test("refuses a caller with no token before it reads the body", async () => {
		expect(await openPost("/exec/v1/fs/writeFile", {})).toBe(401);
	});

	test("refuses a body over the limit", async () => {
		const token = await execToken();
		expect(
			await openPost("/exec/v1/fs/writeFile", {
				authorization: `Bearer ${token}`,
			}),
		).toBe(413);
	});
});
