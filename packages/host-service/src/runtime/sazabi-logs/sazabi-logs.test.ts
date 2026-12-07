import { describe, expect, it } from "bun:test";
import { InMemoryLogRecordExporter } from "@opentelemetry/sdk-logs";
import { createSazabiLogs, otlpHttpLogExporter } from "./sazabi-logs";

const AT = Date.UTC(2026, 11, 6, 12, 0, 0);

describe("createSazabiLogs", () => {
	it("posts a record as OTLP/HTTP JSON to <url>/v1/logs with the resource, severity, body and attributes", async () => {
		const requests: { path: string; body: unknown }[] = [];
		const server = Bun.serve({
			port: 0,
			fetch: async (request) => {
				requests.push({
					path: new URL(request.url).pathname,
					body: await request.json(),
				});
				return Response.json({});
			},
		});
		try {
			const logs = createSazabiLogs({
				exporter: otlpHttpLogExporter(`http://127.0.0.1:${server.port}`),
				resource: { "service.name": "host-service", run_mode: undefined },
				attributes: { "organization.id": "org-1", image_tag: undefined },
				enabled: () => true,
				now: () => AT,
			});
			logs.emit({
				level: "warn",
				message: "box.logs.capped",
				attributes: { "box.logs.cap": 1000, "log.source": "host-service" },
			});
			await logs.flush(1_000);
		} finally {
			server.stop(true);
		}
		expect(requests).toHaveLength(1);
		expect(requests[0]?.path).toBe("/v1/logs");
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
				body: { stringValue: "box.logs.capped" },
				attributes: [
					{ key: "organization.id", value: { stringValue: "org-1" } },
					{ key: "box.logs.cap", value: { intValue: 1000 } },
					{ key: "log.source", value: { stringValue: "host-service" } },
				],
			}),
		]);
	});

	it("sends nothing once telemetry is turned off, including records already queued", async () => {
		const exporter = new InMemoryLogRecordExporter();
		let enabled = true;
		const logs = createSazabiLogs({
			exporter,
			resource: {},
			attributes: {},
			enabled: () => enabled,
		});
		logs.emit({ level: "info", message: "queued" });
		enabled = false;
		logs.emit({ level: "info", message: "after" });
		await logs.flush(1_000);
		expect(exporter.getFinishedLogRecords()).toEqual([]);
	});

	it("resolves a flush and never throws when the intake is unreachable", async () => {
		const closed = Bun.serve({ port: 0, fetch: () => new Response() });
		const port = closed.port;
		closed.stop(true);
		const logs = createSazabiLogs({
			exporter: otlpHttpLogExporter(`http://127.0.0.1:${port}`, 200),
			resource: {},
			attributes: {},
			enabled: () => true,
		});
		const circular: Record<string, unknown> = {};
		circular.self = circular;
		expect(() =>
			logs.emit({ level: "error", message: "lost", attributes: { circular } }),
		).not.toThrow();
		await logs.flush(500);
	});
});
