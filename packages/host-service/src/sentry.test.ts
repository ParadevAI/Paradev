import { describe, expect, it } from "bun:test";
import { InMemoryLogRecordExporter } from "@opentelemetry/sdk-logs";
import * as Sentry from "@sentry/node";
import {
	boxLogSend,
	captureConsoleAsBoxLogs,
	hostSazabiLogs,
	hostSentryOptions,
	structureBoxLogLine,
} from "./sentry";

const DSN = "https://public@o0.ingest.sentry.io/0";
const OTLP_URL = "https://otlp-key.intake.sazabi.invalid";
const DSNS = {
	HOST_SERVICE_SENTRY_DSN: DSN,
	HOST_SERVICE_SAZABI_OTLP_URL: OTLP_URL,
};
const BOX = {
	...DSNS,
	SUPERSET_HOST_RUN_MODE: "sandbox",
	SUPERSET_SANDBOX_BOX_LOGS: "1",
};

function sendsLines(env: NodeJS.ProcessEnv): boolean {
	const options = hostSentryOptions(env, "org");
	return Boolean(options?.enableLogs || options?.beforeSendLog);
}

describe("hostSentryOptions", () => {
	it("refuses a Sentry DSN without a Sazabi OTLP URL", () => {
		expect(() =>
			hostSentryOptions(
				{
					HOST_SERVICE_SENTRY_DSN: DSN,
				},
				"org",
			),
		).toThrow();
	});

	it("redacts the OTLP intake host in a box line", () => {
		const options = hostSentryOptions(BOX, "org");
		expect(
			options?.beforeSendLog?.({
				level: "info",
				message: `[sandbox] intake: ${new URL(OTLP_URL).host}`,
				attributes: { "sentry.origin": "auto.log.console" },
			}),
		).toEqual({
			level: "info",
			message: "[sandbox] intake: [redacted]",
			attributes: {
				"sentry.origin": "auto.log.console",
				"log.component": "sandbox",
			},
		});
	});

	it("drops the breadcrumb of a request to the OTLP intake", () => {
		const options = hostSentryOptions(DSNS, "org");
		const other = { category: "http", data: { url: "https://api.github.com" } };
		expect(
			options?.beforeBreadcrumb?.(
				{ category: "http", data: { url: `${OTLP_URL}/v1/logs` } },
				{},
			),
		).toBe(null);
		expect(options?.beforeBreadcrumb?.(other, {})).toBe(other);
	});

	it("drops events and envelopes once telemetry is turned off while running", async () => {
		let received = 0;
		const server = Bun.serve({
			port: 0,
			fetch: () => {
				received += 1;
				return new Response("{}");
			},
		});
		try {
			const env: NodeJS.ProcessEnv = {
				HOST_SERVICE_SENTRY_DSN: `http://public@127.0.0.1:${server.port}/1`,
				HOST_SERVICE_SAZABI_OTLP_URL: OTLP_URL,
			};
			const options = hostSentryOptions(env, "org");
			if (!options?.beforeSend || typeof options.transport !== "function") {
				throw new Error("expected beforeSend and a transport");
			}
			const transport = options.transport({
				url: `http://127.0.0.1:${server.port}/api/1/envelope/`,
				recordDroppedEvent: () => {},
			});
			const session = [
				{},
				[[{ type: "session" }, { status: "exited" }]],
			] as never;
			const event = { type: undefined, message: "probe" } as const;

			expect(options.beforeSend(event, {})).toBe(event);
			await transport.send(session);
			expect(received).toBe(1);

			env.DO_NOT_TRACK = "1";
			expect(options.beforeSend(event, {})).toBe(null);
			await transport.send(session);
			expect(received).toBe(1);
		} finally {
			server.stop(true);
		}
	});

	it("does not set up Sentry when DO_NOT_TRACK is set", () => {
		expect(hostSentryOptions(DSNS, "org")).not.toBe(null);
		expect(hostSentryOptions({ ...DSNS, DO_NOT_TRACK: "1" }, "org")).toBe(null);
	});

	it("sends no lines, to Sentry or Sazabi, from a host that is not a flagged box", () => {
		const notFlagged = [
			DSNS,
			{
				...DSNS,
				SUPERSET_HOST_RUN_MODE: "local",
				SUPERSET_SANDBOX_BOX_LOGS: "1",
			},
			{ ...DSNS, SUPERSET_SANDBOX_BOX_LOGS: "1" },
			{ ...DSNS, SUPERSET_HOST_RUN_MODE: "sandbox" },
			{ ...BOX, DO_NOT_TRACK: "1" },
		];
		for (const env of notFlagged) {
			expect(sendsLines(env)).toBe(false);
			expect(hostSazabiLogs(env, "org")).toBe(null);
		}
		expect(sendsLines(BOX)).toBe(true);
		expect(hostSazabiLogs(BOX, "org")).not.toBe(null);
	});

	it("names the workspace and organization as the control plane and the readers do", () => {
		const options = hostSentryOptions(
			{ ...DSNS, SUPERSET_SANDBOX_WORKSPACE_ID: "ws-1" },
			"org-1",
		);
		const scope = options?.initialScope as {
			tags: Record<string, unknown>;
			attributes: Record<string, unknown>;
		};
		const ids = { "cloud_workspace.id": "ws-1", "organization.id": "org-1" };
		expect(scope.tags).toMatchObject(ids);
		expect(scope.attributes).toMatchObject(ids);
	});

	it("sends a flagged box's lines whole, with every value redacted and cut at 2 KB", () => {
		const env = {
			...BOX,
			HOST_SERVICE_SECRET: "hs_6c1f0b9e2d8a4f7e93b5c0d1a2e3f4b5",
		};
		expect(sendsLines(env)).toBe(true);
		const sent = hostSentryOptions(env, "org")?.beforeSendLog?.({
			level: "warn",
			message: `[git] fetch failed: ${env.HOST_SERVICE_SECRET} ${"x".repeat(3_000)}`,
			attributes: {
				"sentry.origin": "auto.log.console",
				"sentry.message.template": "[git] fetch failed: {}",
				"sentry.message.parameter.0": env.HOST_SERVICE_SECRET,
				"sentry.message.parameter.1": 7,
			},
		});
		expect(sent?.message).toStartWith("[git] fetch failed: [redacted] xxx");
		expect(Buffer.byteLength(String(sent?.message))).toBe(2_048);
		expect(sent?.attributes).toEqual({
			"sentry.origin": "auto.log.console",
			"log.component": "git",
			"sentry.message.template": "[git] fetch failed: {}",
			"sentry.message.parameter.0": "[redacted]",
			"sentry.message.parameter.1": 7,
		});
	});

	it("names the boot the control plane authorized", () => {
		const scope = hostSentryOptions(
			{ ...BOX, SUPERSET_SANDBOX_BOOT_ID: "boot-1" },
			"org",
		)?.initialScope as { attributes: Record<string, unknown> };
		expect(scope.attributes["boot.id"]).toBe("boot-1");
	});
});

describe("captureConsoleAsBoxLogs", () => {
	it("prints the line as written and sends it with each error reduced, at the console's level", () => {
		const printed: unknown[][] = [];
		const sent: Array<[string, string]> = [];
		const print = (...args: unknown[]) => void printed.push(args);
		const target = { log: print, info: print, warn: print, error: print };
		const send =
			(level: string) =>
			(...[message]: Parameters<typeof Sentry.logger.info>) =>
				void sent.push([level, String(message)]);
		captureConsoleAsBoxLogs(target, {
			info: send("info"),
			warn: send("warn"),
			error: send("error"),
		});
		const error = Object.assign(new Error("Command failed: git push"), {
			cmd: "git push",
			stderr: "customer-output",
		});
		target.warn("[git] push failed:", error);
		target.log("[host-service] listening on %d", 3000);
		target.error("[host-service] uncaughtException — staying up");
		expect(printed[0]?.[1]).toBe(error);
		expect(sent[0]?.[0]).toBe("warn");
		expect(sent[0]?.[1]).toStartWith("[git] push failed: Error\n    at ");
		expect(sent[0]?.[1]).not.toContain("customer-output");
		expect(sent[0]?.[1]).not.toContain("git push");
		expect(sent[1]).toEqual(["info", "[host-service] listening on 3000"]);
		expect(sent[2]).toEqual([
			"error",
			"[host-service] uncaughtException — staying up",
		]);
	});

	it("keeps a failed send away from the caller and prints one line instead", () => {
		const printed: unknown[][] = [];
		const print = (...args: unknown[]) => void printed.push(args);
		const target = { log: print, info: print, warn: print, error: print };
		const fail = () => {};
		captureConsoleAsBoxLogs(target, { info: fail, warn: fail, error: fail });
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

describe("box log pipeline", () => {
	it("hands the Sazabi copy the line after redaction", () => {
		const env = {
			...BOX,
			HOST_SERVICE_SECRET: "hs_6c1f0b9e2d8a4f7e93b5c0d1a2e3f4b5",
		};
		const options = hostSentryOptions(env, "org");
		const client = new Sentry.NodeClient({
			...options,
			dsn: DSN,
			integrations: [],
			stackParser: Sentry.defaultStackParser,
			transport: () => ({
				send: async () => ({}),
				flush: async () => true,
			}),
		});
		const copies: Sentry.Log[] = [];
		client.on("afterCaptureLog", (log) => void copies.push(log));
		const scope = new Sentry.Scope();
		scope.setClient(client);
		Sentry.logger.info(
			`[tunnel] secret ${env.HOST_SERVICE_SECRET}\n    at connect (/srv/${env.HOST_SERVICE_SECRET}.js:1:1)`,
			{},
			{ scope },
		);
		expect(copies[0]?.message).toBe("[tunnel] secret [redacted]");
		expect(copies[0]?.attributes).toMatchObject({
			"log.component": "tunnel",
			"exception.stacktrace": "    at connect (/srv/[redacted].js:1:1)",
		});
	});
});

describe("boxLogSend", () => {
	it("sends at most the cap an hour, then one capped line, and starts again the next hour", () => {
		let now = 0;
		const send = boxLogSend({ secrets: () => [], cap: 2, now: () => now });
		const line = (message: string) => send({ level: "info", message });
		expect(
			["a", "b", "c", "d"].map((message) => line(message)?.message ?? null),
		).toEqual(["a", "b", "box.logs.capped", null]);
		now += 60 * 60_000;
		expect(line("e")?.message).toBe("e");
	});
});

describe("structureBoxLogLine", () => {
	it("lifts the leading tag into log.component and keeps the message", () => {
		const message =
			"[host-service] starting (org, port, NODE_ENV): org-1 4879 production";
		expect(structureBoxLogLine(message)).toEqual({
			message,
			attributes: { "log.component": "host-service" },
		});
	});

	it("moves the stack frames into exception.stacktrace and keeps the error's first line", () => {
		expect(
			structureBoxLogLine(
				"[sandbox] could not fetch a plugin tree (plugin): admin Error [TRPCClientError]: fetch failed\n    at TRPCClientError.from (file:///host-service.js:1:2)\n    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)",
			),
		).toEqual({
			message:
				"[sandbox] could not fetch a plugin tree (plugin): admin Error [TRPCClientError]: fetch failed",
			attributes: {
				"log.component": "sandbox",
				"exception.stacktrace":
					"    at TRPCClientError.from (file:///host-service.js:1:2)\n    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)",
			},
		});
	});
});

describe("hostSazabiLogs", () => {
	it("sends a flagged box's lines with the service resource and the box's attributes", async () => {
		const exporter = new InMemoryLogRecordExporter();
		const logs = hostSazabiLogs(
			{
				...BOX,
				SUPERSET_SANDBOX_WORKSPACE_ID: "ws-1",
				HOST_SERVICE_SENTRY_RELEASE: "2.0.15",
				HOST_SERVICE_SENTRY_ENVIRONMENT: "production",
			},
			"org-1",
			() => exporter,
		);
		logs?.emit({ level: "info", message: "[sandbox] ready" });
		await logs?.flush(1_000);
		const [record] = exporter.getFinishedLogRecords();
		expect(record?.resource.attributes).toEqual({
			"service.name": "host-service",
			"service.version": "2.0.15",
			"deployment.environment.name": "production",
			run_mode: "sandbox",
		});
		expect(record?.severityText).toBe("info");
		expect(record?.body).toBe("[sandbox] ready");
		expect(record?.attributes).toMatchObject({
			"cloud_workspace.id": "ws-1",
			"organization.id": "org-1",
			"log.source": "host-service",
		});
	});
});
