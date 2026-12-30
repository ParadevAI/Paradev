import { expect, test } from "bun:test";
import type { PluginConnectRequest } from "@superset/shared/plugins/connect-request";
import type { PluginPermissionRequest } from "../../components/PluginConnectCardView";
import { continuation } from "./continuation";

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

test("a new login on the same connection needs no restart: the agent's next call already uses it", () => {
	expect(continuation(PERMISSION, [{ id: "work" }], true)).toBe("send");
});

test("a new connection or a new plugin changes the agent's tools, so the agent restarts", () => {
	expect(continuation(PERMISSION, [{ id: "new" }], true)).toBe("restart");
	expect(continuation(NOT_CONNECTED, [{ id: "work" }], true)).toBe("restart");
});

test("a failure whose tools worked again has nothing to continue", () => {
	expect(
		continuation({ ...PERMISSION, recovered: true }, [{ id: "work" }], true),
	).toBeNull();
});

test("an older permission card can send Continue but cannot restart a newer turn", () => {
	expect(continuation(PERMISSION, [{ id: "work" }], false)).toBe("send");
	expect(continuation(PERMISSION, [{ id: "new" }], false)).toBeNull();
});
