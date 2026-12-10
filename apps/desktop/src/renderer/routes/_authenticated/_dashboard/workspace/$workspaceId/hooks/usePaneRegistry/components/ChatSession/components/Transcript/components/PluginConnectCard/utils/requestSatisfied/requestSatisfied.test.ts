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
		{ connectionId: "side", label: "maya@side.dev", connectUrl: null },
	],
};

const mine = (id: string, needsReauth: boolean) => ({
	id,
	needsReauth,
	ownerKind: "user",
});

describe("requestSatisfied", () => {
	test("waits for a named account, not any account of the connector", () => {
		expect(
			requestSatisfied(REQUEST, [mine("personal", false), mine("work", true)]),
		).toBe(false);
		expect(
			requestSatisfied(REQUEST, [mine("work", false), mine("side", true)]),
		).toBe(true);
	});

	test("with no named account, any healthy connection of the user is enough", () => {
		const request = {
			...REQUEST,
			reason: "not_connected" as const,
			accounts: [],
		};
		expect(requestSatisfied(request, [])).toBe(false);
		expect(requestSatisfied(request, [mine("new", false)])).toBe(true);
	});

	test("an organization's connection does not count, as the proxy does not use it", () => {
		const request = {
			...REQUEST,
			reason: "not_connected" as const,
			accounts: [],
		};
		expect(
			requestSatisfied(request, [
				{ id: "shared", needsReauth: false, ownerKind: "org" },
			]),
		).toBe(false);
	});
});
