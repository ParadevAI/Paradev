import {
	afterEach,
	beforeEach,
	describe,
	expect,
	jest,
	spyOn,
	test,
} from "bun:test";
import * as childProcess from "node:child_process";
import { PassThrough } from "node:stream";
import type {
	CodexNotification,
	CodexServerRequest,
	CodexTransportHandlers,
} from "./rpcClient";
import {
	CodexRpcClient,
	CodexRpcError,
	spawnCodexTransport,
} from "./rpcClient";

type Harness = {
	client: CodexRpcClient;
	sent: Record<string, unknown>[];
	receive(frame: unknown): void;
	notifications: CodexNotification[];
	requests: CodexServerRequest[];
	exit(code: number | null): void;
};

function createHarness(): Harness {
	const sent: Record<string, unknown>[] = [];
	const notifications: CodexNotification[] = [];
	const requests: CodexServerRequest[] = [];
	let handlers: CodexTransportHandlers | null = null;

	const client = new CodexRpcClient({
		createTransport: (transportHandlers) => {
			handlers = transportHandlers;
			return {
				send: (line) => sent.push(JSON.parse(line)),
				close: async () => {},
			};
		},
		onNotification: (notification) => notifications.push(notification),
		onServerRequest: (request) => requests.push(request),
	});

	return {
		client,
		sent,
		notifications,
		requests,
		receive: (frame) => handlers?.onLine(JSON.stringify(frame)),
		exit: (code) => handlers?.onExit(code, null),
	};
}

describe("CodexRpcClient", () => {
	test("correlates responses to requests by id", async () => {
		const harness = createHarness();
		const pending = harness.client.request("thread/start", { cwd: "/tmp" });

		expect(harness.sent[0]).toEqual({
			jsonrpc: "2.0",
			id: 1,
			method: "thread/start",
			params: { cwd: "/tmp" },
		});

		harness.receive({ id: 1, result: { thread: { id: "t1" } } });
		expect(await pending).toEqual({ thread: { id: "t1" } });
	});

	test("rejects with the server error and keeps other requests pending", async () => {
		const harness = createHarness();
		const failing = harness.client.request("turn/interrupt");
		const other = harness.client.request("thread/start");

		harness.receive({
			id: 1,
			error: { code: -32602, message: "no such turn" },
		});

		await expect(failing).rejects.toBeInstanceOf(CodexRpcError);
		harness.receive({ id: 2, result: {} });
		expect(await other).toEqual({});
	});

	test("routes frames without an id to notifications and with one to requests", () => {
		const harness = createHarness();

		harness.receive({ method: "turn/started", params: { threadId: "t1" } });
		harness.receive({
			id: "srv-1",
			method: "item/fileChange/requestApproval",
			params: { itemId: "i1" },
		});

		expect(harness.notifications).toEqual([
			{ method: "turn/started", params: { threadId: "t1" } },
		]);
		expect(harness.requests).toEqual([
			{
				id: "srv-1",
				method: "item/fileChange/requestApproval",
				params: { itemId: "i1" },
			},
		]);
	});

	test("survives unparseable and unrecognized lines", () => {
		const harness = createHarness();
		harness.receive("not json at all");
		expect(() => harness.receive({ id: 1, result: {} })).not.toThrow();
		expect(harness.notifications).toEqual([]);
	});

	test("rejects in-flight requests when the process exits", async () => {
		const harness = createHarness();
		const pending = harness.client.request("turn/start");
		harness.exit(1);
		await expect(pending).rejects.toThrow(/exited/);
	});
});

test("rejects initialization once when the working directory is missing", async () => {
	const stderr: string[] = [];
	let exits = 0;
	const client = new CodexRpcClient({
		createTransport: (handlers) =>
			spawnCodexTransport(
				{
					command: process.execPath,
					args: ["--version"],
					cwd: `${process.cwd()}/missing-${crypto.randomUUID()}`,
				},
				handlers,
			),
		onNotification: () => undefined,
		onServerRequest: () => undefined,
		onStderr: (chunk) => stderr.push(chunk),
		onExit: () => {
			exits++;
		},
	});
	await expect(client.initialize()).rejects.toThrow(/ENOENT/);
	await expect(client.request("thread/start")).rejects.toThrow(/closed/);
	expect(stderr.join("")).toContain("ENOENT");
	expect(exits).toBe(1);
});

describe("Codex transport shutdown", () => {
	beforeEach(() => {
		jest.useFakeTimers();
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	function createProcessHarness() {
		const stdout = new PassThrough();
		const child = Object.defineProperties(new childProcess.ChildProcess(), {
			stdin: { value: new PassThrough() },
			stdout: { value: stdout },
			stderr: { value: new PassThrough() },
		});
		const exits: [number | null, string | null][] = [];
		const spawn = spyOn(childProcess, "spawn").mockReturnValue(child);
		try {
			const client = new CodexRpcClient({
				createTransport: (handlers) => spawnCodexTransport({}, handlers),
				onNotification: () => undefined,
				onServerRequest: () => undefined,
				onExit: (code, signal) => exits.push([code, signal]),
			});
			return { child, stdout, client, exits };
		} finally {
			spawn.mockRestore();
		}
	}

	test("delivers a buffered response between exit and close", async () => {
		const { child, stdout, client, exits } = createProcessHarness();
		const pending = client.request("turn/start");
		child.emit("exit", 0, null);
		stdout.write('{"id":1,"result":{"turnId":"t1"}}\n');
		child.emit("close", 0, null);
		await expect(pending).resolves.toEqual({ turnId: "t1" });
		expect(exits).toEqual([[0, null]]);
		expect(jest.getTimerCount()).toBe(0);
	});

	test("reports exit once if a descendant keeps stdout open", () => {
		const { child, exits } = createProcessHarness();
		child.emit("exit", null, "SIGTERM");
		expect(exits).toEqual([]);
		jest.advanceTimersByTime(500);
		expect(exits).toEqual([[null, "SIGTERM"]]);
		child.emit("close", null, "SIGTERM");
		expect(exits).toHaveLength(1);
	});
});
