/// <reference types="bun" />
import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import {
	SANDBOX_GATE_READDRESSED_HEADER,
	SANDBOX_GATE_TICKET_PARAM,
	signSandboxGateTicket,
} from "@superset/shared/sandbox/gate";
import gate from "./index";

const SECRET = "a-shared-secret-that-is-at-least-thirty-two-bytes";
const ENV = {
	SANDBOX_GATE_SECRET: SECRET,
	NEXT_PUBLIC_API_URL: "https://api.test",
};
const VALIDATE = "https://api.test/api/auth/validate-bearer";
const API = "https://api.test/api/cloud-workspaces/gate-address";
const realFetch = globalThis.fetch;
const realRandom = Math.random;

function serve(answers: Record<string, number | { target: string }>) {
	const asked: string[] = [];
	globalThis.fetch = (async (input: Request | URL | string) => {
		const url = new URL(input instanceof Request ? input.url : input);
		if (url.href === VALIDATE)
			return new Response(null, { status: Number(answers[VALIDATE] ?? 204) });
		const key = url.href === API ? API : url.origin;
		asked.push(key);
		const answer = answers[key];
		return typeof answer === "number"
			? new Response(null, { status: answer })
			: Response.json(answer ?? {});
	}) as typeof fetch;
	return asked;
}

const ticket = (target?: string, port = 4879) =>
	signSandboxGateTicket(SECRET, {
		workspaceId: "ws-1",
		port,
		userId: "user-1",
		exp: Math.floor(Date.now() / 1000) + 60,
		...(target && { target }),
	});

const call = async (method: string, target?: string, port = 4879) => {
	const token = await ticket(target, port);
	const request = new Request("https://gate.test/trpc/health.check", {
		method,
		headers: { authorization: `Bearer ${token}` },
		...(method === "POST" && { body: "{}" }),
	});
	return gate.fetch(request as never, ENV as never);
};

const quiet = () => {};
type Level = "log" | "warn" | "error";
let logs: Record<Level, ReturnType<typeof spyOn<Console, Level>>>;

beforeEach(() => {
	Math.random = () => 0.99;
	logs = {
		log: spyOn(console, "log").mockImplementation(quiet),
		warn: spyOn(console, "warn").mockImplementation(quiet),
		error: spyOn(console, "error").mockImplementation(quiet),
	};
});

afterEach(() => {
	globalThis.fetch = realFetch;
	Math.random = realRandom;
	for (const spy of Object.values(logs)) spy.mockRestore();
});

const events = (level: Level) =>
	logs[level].mock.calls.map(
		(call) => (call[0] as { event?: string } | undefined)?.event,
	);

describe("gate", () => {
	test("an unavailable validator refuses the request without invalidating the ticket", async () => {
		const asked = serve({ [VALIDATE]: 503, "https://box.test": 200 });
		expect((await call("POST", "https://box.test")).status).toBe(503);
		expect(asked).toEqual([]);
	});
	test("a signed direct ticket cannot reach a box when access is revoked", async () => {
		const asked = serve({ [VALIDATE]: 401, "https://box.test": 200 });
		expect((await call("POST", "https://box.test")).status).toBe(401);
		expect(asked).toEqual([]);
	});

	test("a ticket without a target is forwarded to the address the API gives, and a box still being made answers 425", async () => {
		const asked = serve({
			[API]: { target: "https://new.test" },
			"https://new.test": 200,
		});
		expect((await call("GET")).status).toBe(200);
		expect(asked).toEqual([API, "https://new.test"]);
		serve({ [API]: 425 });
		expect((await call("GET")).status).toBe(425);
	});

	test("a GET the old address answers 410 is replayed at the new one, and a 502 from an asleep box becomes 410", async () => {
		const asked = serve({
			"https://old.test": 410,
			[API]: { target: "https://new.test" },
			"https://new.test": 200,
		});
		const replayed = await call("GET", "https://old.test");
		expect(replayed.status).toBe(200);
		expect(replayed.headers.get(SANDBOX_GATE_READDRESSED_HEADER)).toBe("1");
		expect(asked).toEqual(["https://old.test", API, "https://new.test"]);
		serve({ "https://old.test": 502, [API]: 410 });
		expect((await call("GET", "https://old.test")).status).toBe(410);
	});

	test("the upstream answer stands when the API does not know the workspace, refuses, or names no target, and on another port", async () => {
		serve({ "https://old.test": 410, [API]: 404 });
		expect((await call("GET", "https://old.test")).status).toBe(410);
		serve({ "https://old.test": 410, [API]: 403 });
		expect((await call("GET", "https://old.test")).status).toBe(410);
		serve({ "https://old.test": 502, [API]: {} as { target: string } });
		expect((await call("GET", "https://old.test")).status).toBe(502);
		const asked = serve({ "https://old.test": 410 });
		expect((await call("GET", "https://old.test", 3000)).status).toBe(410);
		expect(asked).toEqual(["https://old.test"]);
	});

	test("an error is never kept by the browser cache, so an asleep box's 410 cannot outlive the box", async () => {
		const cacheControl = (response: Response) =>
			response.headers.get("cache-control");
		serve({ "https://old.test": 502, [API]: 410 });
		expect(cacheControl(await call("GET", "https://old.test"))).toBe(
			"no-store",
		);
		serve({ "https://old.test": 410 });
		expect(cacheControl(await call("GET", "https://old.test", 3000))).toBe(
			"no-store",
		);
		serve({ "https://box.test": 200 });
		expect(cacheControl(await call("GET", "https://box.test"))).toBeNull();
	});

	test("a POST is never replayed", async () => {
		const asked = serve({ "https://old.test": 410 });
		expect((await call("POST", "https://old.test")).status).toBe(410);
		expect(asked).toEqual(["https://old.test"]);
	});

	test("a sampled request logs its box latency with the tRPC procedure, and no ticket or query string", async () => {
		serve({ "https://box.test": 200 });
		Math.random = () => 0;
		const log = logs.log;
		const token = await ticket("https://box.test");
		const request = new Request(
			`https://gate.test/trpc/health.check?${SANDBOX_GATE_TICKET_PARAM}=${token}&input=private`,
		);
		expect((await gate.fetch(request as never, ENV as never)).status).toBe(200);
		expect(log).toHaveBeenCalledTimes(1);
		const line = log.mock.calls[0]?.[0];
		expect(line).toEqual({
			event: "gate.box_response",
			message: "[gate] box response",
			ms: expect.any(Number),
			boxMs: expect.any(Number),
			status: 200,
			method: "GET",
			webSocket: false,
			colo: null,
			country: null,
			workspaceId: "ws-1",
			userId: "user-1",
			port: 4879,
			procedure: "health.check",
			attempt: 1,
		});
		const text = JSON.stringify(line);
		expect(text).not.toContain(token);
		expect(text).not.toContain("private");
	});

	test("an unsampled success logs nothing, and a 5xx from the box is always logged as an error", async () => {
		serve({ "https://box.test": 200 });
		expect((await call("GET", "https://box.test")).status).toBe(200);
		expect(events("log")).toEqual([]);
		serve({ "https://box.test": 500 });
		expect((await call("GET", "https://box.test")).status).toBe(500);
		expect(events("error")).toEqual(["gate.box_response"]);
	});

	test("a replayed request logs both attempts, and a 502 that is replayed is not an error", async () => {
		serve({
			"https://old.test": 502,
			[API]: { target: "https://new.test" },
			"https://new.test": 200,
		});
		expect((await call("GET", "https://old.test")).status).toBe(200);
		expect(events("error")).toEqual([]);
		expect(logs.log.mock.calls.map((call) => call[0])).toMatchObject([
			{ event: "gate.box_response", status: 502, attempt: 1 },
			{ event: "gate.box_response", status: 200, attempt: 2 },
		]);
	});

	test("a request with no ticket is refused without a log", async () => {
		const request = new Request("https://gate.test/favicon.ico");
		expect((await gate.fetch(request as never, ENV as never)).status).toBe(401);
		expect(events("warn")).toEqual([]);
	});

	test("an API the gate cannot reach is logged before the 502", async () => {
		globalThis.fetch = (async () => {
			throw new TypeError("network down");
		}) as unknown as typeof fetch;
		expect((await call("GET")).status).toBe(502);
		expect(logs.error.mock.calls[0]?.[0]).toEqual({
			event: "gate.api_failed",
			workspaceId: "ws-1",
			userId: "user-1",
			port: 4879,
			error: "network down",
		});
	});

	test("a workspace the API does not know is a warning, not an error", async () => {
		serve({ [API]: 404 });
		expect((await call("GET")).status).toBe(502);
		expect(logs.warn.mock.calls[0]?.[0]).toEqual({
			event: "gate.unknown_workspace",
			workspaceId: "ws-1",
			userId: "user-1",
			port: 4879,
		});
		expect(logs.error).not.toHaveBeenCalled();
	});

	test("a refused ticket is sampled as a warning without the ticket", async () => {
		const request = () =>
			new Request("https://gate.test/trpc/health.check", {
				headers: { authorization: "Bearer not-a-ticket" },
			});
		expect((await gate.fetch(request() as never, ENV as never)).status).toBe(
			401,
		);
		expect(events("warn")).toEqual([]);
		Math.random = () => 0;
		expect((await gate.fetch(request() as never, ENV as never)).status).toBe(
			401,
		);
		expect(logs.warn.mock.calls[0]?.[0]).toEqual({
			event: "gate.refused",
			reason: "bad_ticket",
		});
	});
});
