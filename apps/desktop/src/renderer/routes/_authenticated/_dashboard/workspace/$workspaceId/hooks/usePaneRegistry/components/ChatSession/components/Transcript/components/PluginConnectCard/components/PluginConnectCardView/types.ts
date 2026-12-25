import type { PluginConnectRequest } from "@superset/shared/plugins/connect-request";
import type { MissingPermission } from "@superset/shared/plugins/missing-permission";

export type PluginConnectPhase =
	| "needed"
	| "waiting"
	| "connected"
	| "continued";

export type PluginConnectStep = "install" | "turn_on" | "connect";

/**
 * Built in the chat, never read from a tool's result: released builds parse a request's `reason`
 * with a strict enum, so this one is not in it.
 */
export type PluginPermissionRequest = Omit<PluginConnectRequest, "reason"> &
	MissingPermission & {
		reason: "missing_permission";
		/** A new login was refused the same permission. */
		refused: boolean;
		/** Every tool that failed worked again later in the chat. */
		recovered: boolean;
		/** The chat continued or a failed tool ran again after the last failure. */
		resumed: boolean;
	};

export type PluginCardRequest = PluginConnectRequest | PluginPermissionRequest;
