export type PluginConnectPhase =
	| "needed"
	| "waiting"
	| "connected"
	| "continued";

export type PluginConnectStep = "install" | "turn_on" | "connect";
