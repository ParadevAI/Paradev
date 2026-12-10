export type PluginConnectPhase =
	| "needed"
	| "waiting"
	| "connected"
	| "continued";

/** What the next action does: install the plugin, turn it back on, or sign in to its account. */
export type PluginConnectStep = "install" | "turn_on" | "connect";
