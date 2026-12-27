import { describe, expect, it } from "bun:test";
import {
	InMemoryLogRecordExporter,
	type ReadableLogRecord,
} from "@opentelemetry/sdk-logs";
import {
	captureConsoleAsBoxLogs,
	createBoxLogs,
	groupByBytes,
	otlpHttpLogExporter,
} from "./box-logs";

const AT = Date.UTC(2026, 11, 6, 12, 0, 0);
const SECRET = "hs_6c1f0b9e2d8a4f7e93b5c0d1a2e3f4b5";

function memoryLogs(
	options: Partial<Parameters<typeof createBoxLogs>[0]> = {},
) {
	const exporter = new InMemoryLogRecordExporter();
	const logs = createBoxLogs({
		exporter,
		resource: {},
		secrets: () => [SECRET],
		enabled: () => true,
		...options,
	});
	const sent = async () => {
		await logs.flush(1_000);
		return exporter.getFinishedLogRecords();
	};
	return { logs, sent };
}

describe("createBoxLogs", () => {
	it("posts a line as OTLP/HTTP JSON to <url>/v1/logs with the resource, the headers and the line", async () => {
		const requests: {
			path: string;
			credential: string | null;
			body: unknown;
		}[] = [];
		const server = Bun.serve({
			port: 0,
			fetch: async (request) => {
				requests.push({
					path: new URL(request.url).pathname,
					credential: request.headers.get("x-credential"),
					body: await request.json(),
				});
				return Response.json({});
			},
		});
		try {
			const logs = createBoxLogs({
				exporter: otlpHttpLogExporter(`http://127.0.0.1:${server.port}`, {
					headers: { "x-credential": "ws-1.key" },
				}),
				resource: { "service.name": "host-service", image_tag: undefined },
				secrets: () => [],
				enabled: () => true,
				now: () => AT,
			});
			logs.emit("warn", "[git] fetch failed", { "git.attempt": 2 });
			await logs.flush(1_000);
		} finally {
			server.stop(true);
		}
		expect(requests).toHaveLength(1);
		expect(requests[0]?.path).toBe("/v1/logs");
		expect(requests[0]?.credential).toBe("ws-1.key");
		const [resourceLogs] = (
			requests[0]?.body as {
				resourceLogs: {
					resource: { attributes: unknown[] };
					scopeLogs: { logRecords: unknown[] }[];
				}[];
			}
		).resourceLogs;
		expect(resourceLogs?.resource.attributes).toEqual([
			{ key: "service.name", value: { stringValue: "host-service" } },
		]);
		expect(resourceLogs?.scopeLogs[0]?.logRecords).toEqual([
			expect.objectContaining({
				timeUnixNano: String(AT * 1_000_000),
				severityNumber: 13,
				severityText: "warn",
				body: { stringValue: "[git] fetch failed" },
				attributes: [
					{ key: "log.source", value: { stringValue: "host-service" } },
					{ key: "git.attempt", value: { intValue: 2 } },
				],
			}),
		]);
	});

	it("redacts and cuts the line and every string attribute at 2 KB", async () => {
		const { logs, sent } = memoryLogs();
		logs.emit("info", `[git] token ${SECRET} ${"x".repeat(3_000)}`, {
			"git.remote": `https://x:${SECRET}@example.com`,
			"git.ms": 7,
			"git.detail": { token: SECRET },
		});
		const [record] = await sent();
		expect(String(record?.body)).toStartWith("[git] token [redacted] xxx");
		expect(Buffer.byteLength(String(record?.body))).toBe(2_048);
		expect(JSON.stringify(record?.attributes)).not.toContain(SECRET);
		expect(record?.attributes["git.ms"]).toBe(7);
	});

	it("stamps a line with the time it gives, and with the clock otherwise", async () => {
		const { logs, sent } = memoryLogs({ now: () => AT });
		logs.emit("info", "read later", {}, AT - 7_000);
		logs.emit("info", "now");
		const records = await sent();
		expect(records.map((record) => record.hrTime[0])).toEqual([
			AT / 1_000 - 7,
			AT / 1_000,
		]);
	});

	it("caps info lines an hour without using up the budget of warn and error lines", async () => {
		let now = 0;
		const { logs, sent } = memoryLogs({ linesPerHour: 2, now: () => now });
		for (const line of ["a", "b", "c", "d"]) logs.emit("info", line);
		logs.emit("error", "e");
		logs.emit("warn", "f");
		logs.emit("warn", "g");
		now += 60 * 60_000;
		logs.emit("info", "h");
		const records = await sent();
		expect(records.map((record) => [record.severityText, record.body])).toEqual(
			[
				["info", "a"],
				["info", "b"],
				["warn", "box.logs.capped"],
				["error", "e"],
				["warn", "f"],
				["warn", "box.logs.capped"],
				["info", "h"],
			],
		);
		expect(records[2]?.attributes["box.logs.budget"]).toBe("info");
		expect(records[5]?.attributes["box.logs.budget"]).toBe("problem");
	});

	it("sends nothing once telemetry is turned off, including lines already queued", async () => {
		let enabled = true;
		const { logs, sent } = memoryLogs({ enabled: () => enabled });
		logs.emit("info", "queued");
		enabled = false;
		logs.emit("info", "after");
		expect(await sent()).toEqual([]);
	});

	it("resolves a flush and never throws when the intake is unreachable", async () => {
		const closed = Bun.serve({ port: 0, fetch: () => new Response() });
		const port = closed.port;
		closed.stop(true);
		const logs = createBoxLogs({
			exporter: otlpHttpLogExporter(`http://127.0.0.1:${port}`, {
				timeoutMillis: 200,
			}),
			resource: {},
			secrets: () => [],
			enabled: () => true,
		});
		const circular: Record<string, unknown> = {};
		circular.self = circular;
		expect(() => logs.emit("error", "lost", { circular })).not.toThrow();
		await logs.flush(500);
	});
});

describe("groupByBytes", () => {
	it("cuts a batch so that no request is over the size, in send order", () => {
		const record = (body: string) =>
			({ body, attributes: {} }) as unknown as ReadableLogRecord;
		const records = ["a", "b", "c", "d", "e"].map((name) =>
			record(name.repeat(1_000)),
		);
		const groups = groupByBytes(records, 2_600);
		expect(groups.map((group) => group.map((r) => String(r.body)[0]))).toEqual([
			["a", "b"],
			["c", "d"],
			["e"],
		]);
		expect(groupByBytes([record("x".repeat(5_000))], 2_600)).toHaveLength(1);
	});
});

describe("captureConsoleAsBoxLogs", () => {
	it("prints the line as written and sends it with each error reduced, at the console's level", () => {
		const printed: unknown[][] = [];
		const sent: Array<[string, string]> = [];
		const print = (...args: unknown[]) => void printed.push(args);
		const target = { log: print, info: print, warn: print, error: print };
		captureConsoleAsBoxLogs(
			(level, message) => void sent.push([level, message]),
			target,
		);
		const error = Object.assign(new Error("Command failed: git push"), {
			cmd: "git push",
			stderr: "customer-output",
		});
		target.warn("[git] push failed:", error);
		target.log("[host-service] listening on %d", 3000);
		target.error("[event-bus] down");
		expect(printed[0]?.[1]).toBe(error);
		expect(sent[0]?.[0]).toBe("warn");
		expect(sent[0]?.[1]).toStartWith("[git] push failed: Error\n    at ");
		expect(sent[0]?.[1]).not.toContain("customer-output");
		expect(sent[0]?.[1]).not.toContain("git push");
		expect(sent[1]).toEqual(["info", "[host-service] listening on 3000"]);
		expect(sent[2]).toEqual(["error", "[event-bus] down"]);
	});

	it("keeps a failed send away from the caller and prints one line instead", () => {
		const printed: unknown[][] = [];
		const print = (...args: unknown[]) => void printed.push(args);
		const target = { log: print, info: print, warn: print, error: print };
		captureConsoleAsBoxLogs(() => {}, target);
		const hostile = {
			get detail(): string {
				throw new Error("getter failed");
			},
		};
		expect(() => target.warn("[x] state:", hostile)).not.toThrow();
		expect(printed[1]).toEqual([
			"[box-logs] could not send a line:",
			"Error: getter failed",
		]);
	});
});
