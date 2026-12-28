import type { PluginCardRequest } from "../../components/PluginConnectCardView";

/**
 * How the chat goes on once the request is met; null when nothing is left to continue.
 * The proxy reads the login on each call, so a new login on the same connection needs no restart.
 */
export function continuation(
	request: PluginCardRequest,
	connections: readonly { id: string }[],
	latest: boolean,
): "send" | "restart" | null {
	if (request.reason !== "missing_permission") return "restart";
	if (request.recovered) return null;
	if (connections.some(({ id }) => id === request.connectionId)) return "send";
	return latest ? "restart" : null;
}
