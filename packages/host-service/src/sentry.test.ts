import { describe, expect, it } from "bun:test";
import { InMemoryLogRecordExporter } from "@opentelemetry/sdk-logs";
import { LOG_INTAKE_URL } from "@superset/shared/sandbox/gate";
import { HOST_SERVICE_VERSION } from "./install-source";
import { boxLogCredential, hostBoxLogs, hostSentryOptions } from "./sentry";

const DSN = "https://public@o0.ingest.sentry.io/0";
const DSNS = { HOST_SERVICE_SENTRY_DSN: DSN };
const HOST_SECRET = "hs_6c1f0b9e2d8a4f7e93b5c0d1a2e3f4b5";
const BOX = {
	SUPERSET_HOST_RUN_MODE: "sandbox",
	SUPERSET_SANDBOX_WORKSPACE_ID: "ws-1",
	HOST_SERVICE_SECRET: HOST_SECRET,
};

function boxLogsOf(env: NodeJS.ProcessEnv) {
	const exporter = new InMemoryLogRecordExporter();
	const calls: Array<{ url: string; headers?: Record<string, string> }> = [];
	const logs = hostBoxLogs(env, "org-1", (url, options) => {
		calls.push({ url, headers: options?.headers });
		return exporter;
	});
	const sent = async () => {
		await logs?.flush(1_000);
		return exporter.getFinishedLogRecords();
	};
	return { logs, calls, sent };
}

describe("hostSentryOptions", () => {
	it("sends no logs to Sentry from any host", () => {
		for (const env of [DSNS, { ...DSNS, ...BOX }]) {
			const options = hostSentryOptions(env, "org");
			expect(options?.enableLogs).toBe(false);
			expect(options?.beforeSendLog).toBeUndefined();
		}
	});

	it("needs no Sazabi URL", () => {
		expect(hostSentryOptions(DSNS, "org")).not.toBe(null);
	});

	it("names the release from the env, else the version of this build", () => {
		expect(
			hostSentryOptions({ ...DSNS, HOST_SERVICE_SENTRY_RELEASE: "2.0.15" }, "o")
				?.release,
		).toBe("2.0.15");
		expect(hostSentryOptions(DSNS, "o")?.release).toBe(HOST_SERVICE_VERSION);
	});

	it("drops the breadcrumb of a request to the log intake", () => {
		const options = hostSentryOptions(DSNS, "org");
		const other = { category: "http", data: { url: "https://api.github.com" } };
		expect(
			options?.beforeBreadcrumb?.(
				{ category: "http", data: { url: `${LOG_INTAKE_URL}/v1/logs` } },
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
		expect(hostSentryOptions({ ...DSNS, DO_NOT_TRACK: "1" }, "org")).toBe(null);
	});

	it("tags the workspace, organization and boot as the control plane and the readers do", () => {
		const scope = hostSentryOptions(
			{ ...DSNS, ...BOX, SUPERSET_SANDBOX_BOOT_ID: "boot-1" },
			"org-1",
		)?.initialScope as { tags: Record<string, unknown> };
		expect(scope.tags).toMatchObject({
			"cloud_workspace.id": "ws-1",
			"organization.id": "org-1",
			"boot.id": "boot-1",
		});
	});
});

describe("hostBoxLogs", () => {
	it("sends from every box, with or without a Sentry DSN, and from no other host", () => {
		expect(boxLogsOf(BOX).logs).not.toBe(null);
		expect(boxLogsOf({ ...BOX, ...DSNS }).logs).not.toBe(null);
		const notSending = [
			{ ...BOX, SUPERSET_HOST_RUN_MODE: "local" },
			{ ...BOX, SUPERSET_HOST_RUN_MODE: undefined },
			{ ...BOX, DO_NOT_TRACK: "1" },
			{ ...BOX, SUPERSET_SANDBOX_WORKSPACE_ID: undefined },
			{ ...BOX, HOST_SERVICE_SECRET: undefined },
		];
		for (const env of notSending) expect(boxLogsOf(env).logs).toBe(null);
	});

	it("posts to the log intake with the box's credential", () => {
		const { calls } = boxLogsOf(BOX);
		expect(calls).toEqual([
			{
				url: LOG_INTAKE_URL,
				headers: { "x-superset-sandbox-credential": `ws-1.${HOST_SECRET}` },
			},
		]);
		expect(boxLogCredential(BOX)).toBe(`ws-1.${HOST_SECRET}`);
	});

	it("names the service, release, workspace, organization and boot on the resource", async () => {
		const { logs, sent } = boxLogsOf({
			...BOX,
			SUPERSET_SANDBOX_BOOT_ID: "boot-1",
			HOST_SERVICE_SENTRY_RELEASE: "2.0.15",
			HOST_SERVICE_SENTRY_ENVIRONMENT: "production",
		});
		logs?.emit("info", "[sandbox] ready");
		const [record] = await sent();
		expect(record?.resource.attributes).toMatchObject({
			"service.name": "host-service",
			"service.version": "2.0.15",
			"deployment.environment.name": "production",
			run_mode: "sandbox",
			"cloud_workspace.id": "ws-1",
			"organization.id": "org-1",
			"boot.id": "boot-1",
		});
		expect(record?.body).toBe("[sandbox] ready");
		expect(record?.attributes["log.source"]).toBe("host-service");
	});

	it("redacts the host secret, the intake credential, the DSN and the Sazabi URL", async () => {
		const sazabi = "https://otlp-key.intake.sazabi.invalid/k";
		const { logs, sent } = boxLogsOf({
			...BOX,
			...DSNS,
			HOST_SERVICE_SAZABI_OTLP_URL: sazabi,
		});
		logs?.emit(
			"warn",
			`[x] ${boxLogCredential(BOX)} ${HOST_SECRET} ${DSN} ${sazabi}`,
		);
		const [record] = await sent();
		expect(String(record?.body)).toBe(
			"[x] [redacted] [redacted] [redacted] [redacted]",
		);
	});
});
