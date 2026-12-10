import { describe, expect, test } from "bun:test";
import type { PluginConnectRequest } from "@superset/shared/plugins/connect-request";
import { requestSatisfied } from "./requestSatisfied";

const REQUEST: PluginConnectRequest = {
	plugin: "gmail",
	connector: "google",
	connectorLabel: "Google",
	connectUrl: null,
	reason: "expired",
	accounts: [
		{ connectionId: "work", label: "maya@acme.dev", connectUrl: null },
	],
};

describe("requestSatisfied", () => {
	test("waits for the named account, not any account of the connector", () => {
		const connections = [
			{ id: "personal", needsReauth: false },
			{ id: "work", needsReauth: true },
		];
		expect(requestSatisfied(REQUEST, connections)).toBe(false);
		expect(
			requestSatisfied(REQUEST, [
				{ id: "personal", needsReauth: false },
				{ id: "work", needsReauth: false },
			]),
		).toBe(true);
	});

	test("with no named account, any healthy connection is enough", () => {
		const request = {
			...REQUEST,
			reason: "not_connected" as const,
			accounts: [],
		};
		expect(requestSatisfied(request, [])).toBe(false);
		expect(requestSatisfied(request, [{ id: "new", needsReauth: false }])).toBe(
			true,
		);
	});
});
