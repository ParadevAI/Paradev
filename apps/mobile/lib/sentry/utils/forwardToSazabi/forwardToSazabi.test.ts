import { describe, expect, test } from "bun:test";
import {
	createTransport,
	type Envelope,
	parseEnvelope,
	type Transport,
} from "@sentry/core";
import { BrowserClient, defaultStackParser } from "@sentry/react";
import { forwardToSazabi } from "./forwardToSazabi";

const SENTRY_DSN = "https://public@sentry.example/1";
const SAZABI_DSN = "https://sazabi@intake.example/0";

function captureTransport(
	sent: { url: string; envelope: Envelope }[],
	fail = false,
) {
	return (options: { url: string }): Transport =>
		createTransport(
			{ ...options, recordDroppedEvent: () => {} },
			async (request) => {
				sent.push({
					url: options.url,
					envelope: parseEnvelope(request.body),
				});
				if (fail) throw new Error("sazabi down");
				return { statusCode: 200 };
			},
		);
}

function makeClient(sent: { url: string; envelope: Envelope }[]) {
	const client = new BrowserClient({
		dsn: SENTRY_DSN,
		integrations: [],
		stackParser: defaultStackParser,
		transport: captureTransport(sent),
	});
	client.init();
	return client;
}

describe("forwardToSazabi", () => {
	test("sends only to Sentry when the Sazabi DSN is unset", async () => {
		const sent: { url: string; envelope: Envelope }[] = [];
		const client = makeClient(sent);
		let created = false;
		forwardToSazabi(client, undefined, () => {
			created = true;
			return captureTransport(sent)({ url: "" });
		});

		client.captureException(new Error("boom"));
		await client.flush(1000);

		expect(created).toBe(false);
		expect(sent.map((s) => new URL(s.url).host)).toEqual(["sentry.example"]);
	});

	test("sends every envelope to Sentry and to the Sazabi DSN", async () => {
		const sentry: { url: string; envelope: Envelope }[] = [];
		const sazabi: { url: string; envelope: Envelope }[] = [];
		const client = makeClient(sentry);
		forwardToSazabi(client, SAZABI_DSN, captureTransport(sazabi));

		client.captureException(new Error("boom"));
		await client.flush(1000);

		expect(sentry).toHaveLength(1);
		expect(sazabi).toHaveLength(1);
		expect(new URL(sazabi[0]?.url ?? "").host).toBe("intake.example");
		expect(sazabi[0]?.envelope[0].dsn).toBe(SAZABI_DSN);
		expect(sazabi[0]?.envelope[1]).toEqual(sentry[0]?.envelope[1]);
	});

	test("a failing Sazabi send does not stop the Sentry send", async () => {
		const sentry: { url: string; envelope: Envelope }[] = [];
		const sazabi: { url: string; envelope: Envelope }[] = [];
		const client = makeClient(sentry);
		forwardToSazabi(client, SAZABI_DSN, captureTransport(sazabi, true));

		client.captureException(new Error("first"));
		client.captureException(new Error("second"));
		await client.flush(1000);

		expect(sazabi).toHaveLength(2);
		expect(sentry).toHaveLength(2);
	});
});
