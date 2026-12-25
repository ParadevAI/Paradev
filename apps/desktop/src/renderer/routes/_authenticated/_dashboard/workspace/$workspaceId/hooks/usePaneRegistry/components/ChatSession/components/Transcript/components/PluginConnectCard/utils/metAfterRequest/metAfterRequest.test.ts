import { expect, test } from "bun:test";
import type { PluginConnectRequest } from "@superset/shared/plugins/connect-request";
import type { PluginPermissionRequest } from "../../components/PluginConnectCardView";
import { metAfterRequest } from "./metAfterRequest";

const NOT_CONNECTED: PluginConnectRequest = {
	plugin: "linear",
	connector: "linear",
	connectorLabel: "Linear",
	connectUrl: null,
	reason: "not_connected",
	accounts: [],
};

const PERMISSION: PluginPermissionRequest = {
	...NOT_CONNECTED,
	reason: "missing_permission",
	connectionId: "work",
	grantedAt: 1_000,
	failedAt: 5_000,
	scopes: ["issues:create"],
	refused: false,
	recovered: false,
	resumed: false,
};

test("a card that watched the sign-in has something to continue", () => {
	expect(
		metAfterRequest({
			request: NOT_CONNECTED,
			satisfied: true,
			sawUnmet: true,
		}),
	).toBe(true);
});

test("a missing permission that was met while the card was off screen can still continue", () => {
	expect(
		metAfterRequest({ request: PERMISSION, satisfied: true, sawUnmet: false }),
	).toBe(true);
});

test("a card shown again after the agent called the tool again has nothing to continue", () => {
	expect(
		metAfterRequest({
			request: { ...PERMISSION, resumed: true },
			satisfied: true,
			sawUnmet: false,
		}),
	).toBe(false);
});

test("a connection that was there when the card first showed was not made for it", () => {
	expect(
		metAfterRequest({
			request: NOT_CONNECTED,
			satisfied: true,
			sawUnmet: false,
		}),
	).toBe(false);
});

test("a request that is not met has nothing to continue", () => {
	expect(
		metAfterRequest({ request: PERMISSION, satisfied: false, sawUnmet: true }),
	).toBe(false);
});
