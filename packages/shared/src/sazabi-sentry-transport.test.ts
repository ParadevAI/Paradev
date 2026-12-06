import { describe, expect, test } from "bun:test";
import {
	type BaseTransportOptions,
	createEnvelope,
	type Envelope,
	type Transport,
} from "@sentry/core";
import { sazabiSentryTransport } from "./sazabi-sentry-transport";

const SENTRY_DSN = "https://sentrykey@o1.ingest.sentry.io/2";
const SAZABI_DSN = "https://sazabi@intake.example.com/0";

function recordingTransport() {
	const urls: string[] = [];
	const makeTransport = (options: BaseTransportOptions): Transport => ({
		send: async () => {
			urls.push(options.url);
			return {};
		},
		flush: async () => true,
	});
	return { urls, makeTransport };
}

const SENTRY_URL =
	"https://o1.ingest.sentry.io/api/2/envelope/?sentry_version=7&sentry_key=sentrykey";

describe("sazabiSentryTransport", () => {
	test("sends an envelope with an event to the Sentry DSN and the Sazabi DSN", async () => {
		const { urls, makeTransport } = recordingTransport();
		const transport = sazabiSentryTransport(
			makeTransport,
			SENTRY_DSN,
			SAZABI_DSN,
		);
		const envelope: Envelope = createEnvelope({ event_id: "e" }, [
			[{ type: "event" }, { event_id: "e" }],
		]);
		await transport({
			url: "unused",
			recordDroppedEvent: () => {},
		}).send(envelope);
		expect(urls).toEqual([
			SENTRY_URL,
			"https://intake.example.com/api/0/envelope/?sentry_version=7&sentry_key=sazabi",
		]);
	});

	test("sends session and client report envelopes to the Sentry DSN only", async () => {
		const { urls, makeTransport } = recordingTransport();
		const transport = sazabiSentryTransport(
			makeTransport,
			SENTRY_DSN,
			SAZABI_DSN,
		)({ url: "unused", recordDroppedEvent: () => {} });
		await transport.send(
			createEnvelope({}, [
				[{ type: "sessions" }, { aggregates: [{ started: "", exited: 1 }] }],
			]),
		);
		await transport.send(
			createEnvelope({}, [
				[{ type: "client_report" }, { timestamp: 0, discarded_events: [] }],
			]),
		);
		expect(urls).toEqual([SENTRY_URL, SENTRY_URL]);
	});
});
