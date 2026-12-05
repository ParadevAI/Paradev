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

describe("sazabiSentryTransport", () => {
	test("adds no transport option while the Sazabi DSN is unset", () => {
		const { makeTransport } = recordingTransport();
		expect(sazabiSentryTransport(makeTransport, SENTRY_DSN, undefined)).toEqual(
			{},
		);
		expect(sazabiSentryTransport(makeTransport, SENTRY_DSN, "")).toEqual({});
	});

	test("sends every envelope to the Sentry DSN and the Sazabi DSN", async () => {
		const { urls, makeTransport } = recordingTransport();
		const { transport } = sazabiSentryTransport(
			makeTransport,
			SENTRY_DSN,
			SAZABI_DSN,
		);
		const envelope: Envelope = createEnvelope({ event_id: "e" }, [
			[{ type: "event" }, { event_id: "e" }],
		]);
		await transport?.({
			url: "unused",
			recordDroppedEvent: () => {},
		}).send(envelope);
		expect(urls).toEqual([
			"https://o1.ingest.sentry.io/api/2/envelope/?sentry_version=7&sentry_key=sentrykey",
			"https://intake.example.com/api/0/envelope/?sentry_version=7&sentry_key=sazabi",
		]);
	});
});
