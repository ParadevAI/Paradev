import { afterEach, describe, expect, test } from "bun:test";
import {
	type BaseTransportOptions,
	createEnvelope,
	type Envelope,
	type Transport,
	type TransportMakeRequestResponse,
} from "@sentry/core";
import {
	telemetryGatedOfflineTransport,
	telemetryGatedTransport,
	withSazabiCopy,
} from "./sentry-transport";

const original = process.env.DO_NOT_TRACK;

afterEach(() => {
	if (original === undefined) delete process.env.DO_NOT_TRACK;
	else process.env.DO_NOT_TRACK = original;
});

describe("telemetryGatedTransport", () => {
	test("reads the setting for every envelope, so sessions stop once it is off", async () => {
		const sent: string[] = [];
		const transport = telemetryGatedTransport(() => ({
			send: async (envelope: string) => {
				sent.push(envelope);
				return {};
			},
			flush: async () => true,
		}))({});

		delete process.env.DO_NOT_TRACK;
		await transport.send("session-ok");
		process.env.DO_NOT_TRACK = "1";
		await transport.send("session-exited");

		expect(sent).toEqual(["session-ok"]);
	});
});

describe("telemetryGatedOfflineTransport", () => {
	test("an envelope queued while it was on is not sent by a retry after it is turned off", async () => {
		const sent: string[] = [];
		let online = false;
		const makeBase = (_options: object) => ({
			send: async (envelope: string) => {
				if (!online) throw new Error("offline");
				sent.push(envelope);
				return {};
			},
			flush: async () => true,
		});
		const queue: string[] = [];
		const makeOffline =
			(makeBaseTransport: typeof makeBase) => (options: object) => {
				const base = makeBaseTransport(options);
				return {
					send: async (envelope: string) => {
						try {
							return await base.send(envelope);
						} catch {
							queue.push(envelope);
							return {};
						}
					},
					retry: async () => {
						const envelope = queue.shift();
						if (envelope) await base.send(envelope);
					},
				};
			};
		const transport = telemetryGatedOfflineTransport(makeOffline, makeBase)({});

		delete process.env.DO_NOT_TRACK;
		await transport.send("crash");
		process.env.DO_NOT_TRACK = "1";
		online = true;
		await transport.retry();

		expect(queue).toEqual([]);
		expect(sent).toEqual([]);
	});
});

const SENTRY_DSN = "http://sentrykey@sentry.test/1";
const SAZABI_DSN = "https://sazabi@intake.sazabi.test/0";

function recordingTransport(
	respond: (url: string) => Promise<TransportMakeRequestResponse> = () =>
		Promise.resolve({ statusCode: 200 }),
) {
	const sent: { url: string; dsn: unknown }[] = [];
	const make = (options: BaseTransportOptions): Transport => ({
		send: (envelope: Envelope) => {
			sent.push({ url: options.url, dsn: envelope[0].dsn });
			return respond(options.url);
		},
		flush: async () => true,
	});
	return { sent, make };
}

const event = () =>
	createEnvelope<Envelope>({}, [[{ type: "event" }, { message: "boom" }]]);

describe("withSazabiCopy", () => {
	test("without a Sazabi DSN the transport is unchanged", () => {
		const { make } = recordingTransport();
		expect(withSazabiCopy(make, SENTRY_DSN, undefined)).toBe(make);
	});

	test("with a Sazabi DSN every envelope goes to both DSNs", async () => {
		const { sent, make } = recordingTransport();
		const transport = withSazabiCopy(
			make,
			SENTRY_DSN,
			SAZABI_DSN,
		)({
			url: "unused",
			recordDroppedEvent: () => {},
		});

		await transport.send(event());

		expect(sent.map((s) => s.dsn)).toEqual([SENTRY_DSN, SAZABI_DSN]);
		expect(sent.map((s) => new URL(s.url).host)).toEqual([
			"sentry.test",
			"intake.sazabi.test",
		]);
	});

	test("a Sazabi failure or hang does not fail or hold the Sentry send", async () => {
		const { make } = recordingTransport((url) =>
			url.includes("sazabi")
				? new Promise(() => {})
				: Promise.resolve({ statusCode: 200 }),
		);
		const failing = recordingTransport((url) =>
			url.includes("sazabi")
				? Promise.reject(new Error("sazabi down"))
				: Promise.resolve({ statusCode: 200 }),
		);
		const options = { url: "unused", recordDroppedEvent: () => {} };

		expect(
			await withSazabiCopy(make, SENTRY_DSN, SAZABI_DSN)(options).send(event()),
		).toEqual({ statusCode: 200 });
		expect(
			await withSazabiCopy(
				failing.make,
				SENTRY_DSN,
				SAZABI_DSN,
			)(options).send(event()),
		).toEqual({ statusCode: 200 });
	});

	test("an envelope queued while offline reaches both destinations on retry", async () => {
		let online = false;
		const { sent, make } = recordingTransport(() =>
			online
				? Promise.resolve({ statusCode: 200 })
				: Promise.reject(new Error("offline")),
		);
		const queue: Envelope[] = [];
		const makeOffline =
			(makeBase: typeof make) => (options: BaseTransportOptions) => {
				const base = makeBase(options);
				return {
					send: async (envelope: Envelope) => {
						try {
							return await base.send(envelope);
						} catch {
							queue.push(envelope);
							return {};
						}
					},
					retry: async () => {
						const envelope = queue.shift();
						if (envelope) await base.send(envelope);
					},
				};
			};
		const transport = telemetryGatedOfflineTransport(
			makeOffline,
			withSazabiCopy(make, SENTRY_DSN, SAZABI_DSN),
		)({ url: "unused", recordDroppedEvent: () => {} });

		delete process.env.DO_NOT_TRACK;
		await transport.send(event());
		expect(queue).toHaveLength(1);
		sent.length = 0;
		online = true;
		await transport.retry();

		expect(sent.map((s) => s.dsn)).toEqual([SENTRY_DSN, SAZABI_DSN]);
	});

	test("with telemetry off nothing goes to either destination", async () => {
		const { sent, make } = recordingTransport();
		const passThroughOffline =
			(makeBase: typeof make) => (options: BaseTransportOptions) =>
				makeBase(options);
		const transport = telemetryGatedOfflineTransport(
			passThroughOffline,
			withSazabiCopy(make, SENTRY_DSN, SAZABI_DSN),
		)({ url: "unused", recordDroppedEvent: () => {} });

		process.env.DO_NOT_TRACK = "1";
		await transport.send(event());

		expect(sent).toEqual([]);
	});
});
