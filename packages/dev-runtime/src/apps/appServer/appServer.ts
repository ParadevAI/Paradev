import type { McpServerEntry } from "@earendil-works/pi-coding-agent";

/** The chat a request to the API's app routes is for. Not a secret: the credential or token says who asks. */
export const CHAT_HEADER = "x-dev-chat";
/** The token a turn's step sends to the API's app routes instead of the box credential. */
export const TURN_TOKEN_HEADER = "x-dev-turn";
/** The id of the tool call a `tools/call` request is for, so the route can find a call it already ran. */
export const TOOL_CALL_HEADER = "x-dev-tool-call";

/** pi's namespace for a server's tools: `mcp__<namespace>__<tool>`. */
export const mcpNamespace = (name: string) =>
	name.replace(/[^A-Za-z0-9_]/g, "_");

/** The API's address with one trailing slash, which app paths are relative to. */
export const apiBase = (apiUrl: string) => `${apiUrl.replace(/\/+$/, "")}/`;

/** The server config of one app at the API: its tools are found with tool search, not declared up front. */
export const appServerConfig = (
	apiUrl: string,
	app: { path: string; description: string },
): McpServerEntry["config"] => ({
	url: `${apiBase(apiUrl)}${app.path.replace(/^\/+/, "")}`,
	exposure: "deferred",
	description: app.description,
});
