import { beforeEach, describe, expect, test } from "bun:test";
import { stub } from "../../test/stub";
import { userError } from "../i18n-error";
import * as analytics from "./analytics";
import {
	pluginActivationTracking,
	pluginToolCallObserver,
	sendPluginDisconnected,
} from "./plugin-activation";

const captured: { event: string; properties: Record<string, unknown> }[] = [];
stub(analytics.posthog, {
	capture: (event: { event: string; properties: Record<string, unknown> }) => {
		captured.push(event);
	},
	flush: async () => {},
});

beforeEach(() => {
	captured.length = 0;
});

const PERSON = { client: null, agentCaller: null, sandboxCaller: null };
const IDS = { userId: "user-1", organizationId: "org-1" };

describe("pluginActivationTracking", () => {
	test("sends an install with who started it", () => {
		pluginActivationTracking(PERSON, IDS).installed({
			plugin: "linear",
			marketplace: "superset",
			needsConnection: true,
			isUpdate: false,
		});

		expect(captured).toMatchObject([
			{
				event: "plugin_installed",
				properties: {
					plugin: "linear",
					needs_connection: true,
					is_update: false,
					trigger: "user",
					surface: "web",
				},
			},
		]);
	});

	test("names the refusal and rethrows it", () => {
		const refusal = userError({
			code: "NOT_FOUND",
			message: "Unknown plugin",
			i18nKey: "serverError.plugins.unknownPlugin",
		});

		expect(() =>
			pluginActivationTracking(PERSON, IDS).failed("plugin_install_failed", {
				plugin: "nope",
				marketplace: undefined,
			})(refusal),
		).toThrow(refusal);
		expect(captured).toMatchObject([
			{
				event: "plugin_install_failed",
				properties: { plugin: "nope", reason: "unknown_plugin" },
			},
		]);
	});

	test("sends nothing when the client turned telemetry off", () => {
		pluginActivationTracking(
			{
				...PERSON,
				client: { product: "desktop", telemetryOff: true },
			} as never,
			IDS,
		).uninstalled({
			plugin: "linear",
			marketplace: "superset",
			disconnected: 1,
		});

		expect(captured).toEqual([]);
	});

	test("names a disable and an enable apart", () => {
		const tracking = pluginActivationTracking(PERSON, IDS);
		tracking.enabledSet({
			plugin: "linear",
			marketplace: "superset",
			enabled: false,
		});
		tracking.enabledSet({
			plugin: "linear",
			marketplace: "superset",
			enabled: true,
		});

		expect(captured).toMatchObject([
			{
				event: "plugin_disabled",
				properties: { plugin: "linear", marketplace: "superset" },
			},
			{
				event: "plugin_enabled",
				properties: { plugin: "linear", marketplace: "superset" },
			},
		]);
	});
});

describe("pluginToolCallObserver", () => {
	test("sends a tool call with how long it took and where it came from", () => {
		pluginToolCallObserver({
			...IDS,
			plugin: "linear",
			marketplace: "superset",
			caller: "slack",
		})({
			tool: "list_issues",
			outcome: "vendor_error",
			durationMs: 412,
			errorCode: "rate_limited",
			connectionId: "conn-1",
		});

		expect(captured).toMatchObject([
			{
				event: "plugin_tool_called",
				properties: {
					plugin: "linear",
					marketplace: "superset",
					tool: "list_issues",
					outcome: "vendor_error",
					duration_ms: 412,
					caller: "slack",
					error_code: "rate_limited",
					connection_id: "conn-1",
				},
			},
		]);
	});
});

describe("sendPluginDisconnected", () => {
	test("names the connection that stopped", () => {
		sendPluginDisconnected(
			{
				id: "conn-1",
				connector: "linear",
				connectedByUserId: IDS.userId,
				organizationId: IDS.organizationId,
				authMethod: "oauth2",
				oauthClientId: null,
				tokenExpiresAt: null,
				createdAt: new Date("2026-12-01T00:00:00Z"),
			},
			{ reason: "needs_reauth", cause: "refresh_refused" },
		);

		expect(captured).toMatchObject([
			{
				event: "plugin_disconnected",
				properties: { connection_id: "conn-1", connector: "linear" },
			},
		]);
	});
});
