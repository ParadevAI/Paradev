import { describe, expect, test } from "bun:test";
import type { PluginConnectRequest } from "@superset/shared/plugins/connect-request";
import type { PluginPermissionRequest } from "../../components/PluginConnectCardView";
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

	describe("a missing permission", () => {
		const request: PluginPermissionRequest = {
			...REQUEST,
			reason: "missing_permission",
			connectionId: "work",
			grantedAt: 1_000,
			scopes: ["plans:write"],
			refused: false,
		};
		const granted = (id: string, grantedAt: number | null) => ({
			...mine(id, false),
			grantedAt,
		});

		test("waits until the login that failed is a new one", () => {
			expect(requestSatisfied(request, [granted("work", 1_000)])).toBe(false);
			expect(
				requestSatisfied(request, [
					granted("work", 1_000),
					granted("side", 2_000),
				]),
			).toBe(false);
			expect(requestSatisfied(request, [granted("work", 2_000)])).toBe(true);
		});

		test("a login from before the time was kept counts as the one that failed", () => {
			const old = { ...request, grantedAt: null };
			expect(requestSatisfied(old, [granted("work", null)])).toBe(false);
			expect(requestSatisfied(old, [granted("work", 2_000)])).toBe(true);
		});

		test("another account is enough once the one that failed is disconnected", () => {
			expect(requestSatisfied(request, [granted("side", 500)])).toBe(true);
			expect(requestSatisfied(request, [])).toBe(false);
		});
	});
});
