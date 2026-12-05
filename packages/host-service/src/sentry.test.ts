import { describe, expect, it } from "bun:test";
import { hostSentryOptions } from "./sentry";

const DSN = "https://public@o0.ingest.sentry.io/0";

function sendsLines(env: NodeJS.ProcessEnv): boolean {
	const options = hostSentryOptions(env, "org");
	if (!options) return false;
	const integrations = Array.isArray(options.integrations)
		? options.integrations
		: [];
	const consoleLogs = integrations.some((i) => i.name === "ConsoleLogs");
	return Boolean(options.enableLogs || options.beforeSendLog || consoleLogs);
}

async function receiversOf(env: NodeJS.ProcessEnv): Promise<string[]> {
	const received: string[] = [];
	const listen = (name: string) =>
		Bun.serve({
			port: 0,
			fetch: () => {
				received.push(name);
				return new Response("{}");
			},
		});
	const sentry = listen("sentry");
	const sazabi = listen("sazabi");
	try {
		const options = hostSentryOptions(
			{
				...env,
				HOST_SERVICE_SENTRY_DSN: `http://public@127.0.0.1:${sentry.port}/1`,
				...(env.HOST_SERVICE_SAZABI_SENTRY_DSN
					? {
							HOST_SERVICE_SAZABI_SENTRY_DSN: `http://sazabi@127.0.0.1:${sazabi.port}/0`,
						}
					: {}),
			},
			"org",
		);
		if (typeof options?.transport !== "function") {
			throw new Error("expected a transport");
		}
		await options
			.transport({
				url: `http://127.0.0.1:${sentry.port}/api/1/envelope/`,
				recordDroppedEvent: () => {},
			})
			.send([{}, [[{ type: "session" }, { status: "exited" }]]] as never);
		return received.sort();
	} finally {
		sentry.stop(true);
		sazabi.stop(true);
	}
}

describe("hostSentryOptions", () => {
	it("sends only to Sentry without a Sazabi DSN", async () => {
		expect(await receiversOf({})).toEqual(["sentry"]);
	});

	it("sends every envelope to Sentry and Sazabi with a Sazabi DSN", async () => {
		expect(
			await receiversOf({ HOST_SERVICE_SAZABI_SENTRY_DSN: "set" }),
		).toEqual(["sazabi", "sentry"]);
	});

	it("withholds a box line that carries the Sazabi DSN", () => {
		const sazabiDsn = "https://sazabi@intake.example.test/0";
		const options = hostSentryOptions(
			{
				HOST_SERVICE_SENTRY_DSN: DSN,
				HOST_SERVICE_SAZABI_SENTRY_DSN: sazabiDsn,
				SUPERSET_HOST_RUN_MODE: "sandbox",
				SUPERSET_SANDBOX_BOX_LOGS: "1",
			},
			"org",
		);
		expect(
			options?.beforeSendLog?.({
				level: "info",
				message: `[sandbox] dsn: ${sazabiDsn}`,
				attributes: {
					"sentry.origin": "auto.log.console",
					"sentry.message.template": "[sandbox] dsn: {}",
					"sentry.message.parameter.0": sazabiDsn,
				},
			}),
		).toEqual({
			level: "info",
			message: "box.logs.withheld",
			attributes: { "sentry.origin": "auto.log.console" },
		});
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
		expect(hostSentryOptions({ HOST_SERVICE_SENTRY_DSN: DSN }, "org")).not.toBe(
			null,
		);
		expect(
			hostSentryOptions(
				{ HOST_SERVICE_SENTRY_DSN: DSN, DO_NOT_TRACK: "1" },
				"org",
			),
		).toBe(null);
	});

	it("never sends log lines from a desktop user's own host-service, flag or not", () => {
		expect(sendsLines({ HOST_SERVICE_SENTRY_DSN: DSN })).toBe(false);
		expect(
			sendsLines({
				HOST_SERVICE_SENTRY_DSN: DSN,
				SUPERSET_HOST_RUN_MODE: "local",
				SUPERSET_SANDBOX_BOX_LOGS: "1",
			}),
		).toBe(false);
		expect(
			sendsLines({
				HOST_SERVICE_SENTRY_DSN: DSN,
				SUPERSET_SANDBOX_BOX_LOGS: "1",
			}),
		).toBe(false);
	});

	it("sends nothing from a box whose organization does not have the flag", () => {
		expect(
			sendsLines({
				HOST_SERVICE_SENTRY_DSN: DSN,
				SUPERSET_HOST_RUN_MODE: "sandbox",
			}),
		).toBe(false);
	});

	it("names the workspace and organization as the control plane and the readers do", () => {
		const options = hostSentryOptions(
			{ HOST_SERVICE_SENTRY_DSN: DSN, SUPERSET_SANDBOX_WORKSPACE_ID: "ws-1" },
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

	it("sends a flagged box's lines through the filter", () => {
		const env = {
			HOST_SERVICE_SENTRY_DSN: DSN,
			SUPERSET_HOST_RUN_MODE: "sandbox",
			SUPERSET_SANDBOX_BOX_LOGS: "1",
			HOST_SERVICE_SECRET: "hs_6c1f0b9e2d8a4f7e93b5c0d1a2e3f4b5",
		};
		expect(sendsLines(env)).toBe(true);
		expect(
			hostSentryOptions(env, "org")?.beforeSendLog?.({
				level: "info",
				message: `[sandbox] gate: ${env.HOST_SERVICE_SECRET}`,
				attributes: {
					"sentry.origin": "auto.log.console",
					"sentry.message.template": "[sandbox] gate: {}",
					"sentry.message.parameter.0": env.HOST_SERVICE_SECRET,
				},
			}),
		).toEqual({
			level: "info",
			message: "box.logs.withheld",
			attributes: { "sentry.origin": "auto.log.console" },
		});
	});
});
