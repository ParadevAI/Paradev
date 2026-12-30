import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
	type PluginConnectRequest,
	readPluginConnectRequest,
} from "@superset/shared/plugins/connect-request";

/** Where the card stands: `posted` now, or still `open` from an earlier turn. Either one's answer starts the next turn. */
export type ConnectCardState = "posted" | "open";

/** Shows the owner a card to connect an app, unless one for the app is still open. */
export type ShowConnectCard = (
	request: PluginConnectRequest,
) => Promise<ConnectCardState>;

/**
 * The connection an app's tool result asks for. pi keeps the MCP result, less its `_meta`, as the
 * tool's structured content; the plugin route puts the request in that result's own structured content.
 */
export function connectRequestOf(
	structuredContent: unknown,
): PluginConnectRequest | null {
	const result = structuredContent as { structuredContent?: unknown } | null;
	return (
		readPluginConnectRequest(result?.structuredContent) ??
		readPluginConnectRequest(structuredContent)
	);
}

/** Paradev's own tool that asks the user to set up a plugin; its result claims the user sees a card. */
export const PARADEV_CONNECT_TOOL = "mcp__paradev__plugins_request_connection";

/** Only our own tools carry a connect request: the plugin route's `authenticate` and Paradev's. An app's other tools pass on what its vendor says. */
const asksToConnect = (toolName: string) =>
	toolName === PARADEV_CONNECT_TOOL ||
	(toolName.startsWith("mcp__") && toolName.endsWith("__authenticate"));

const SETUP: Record<
	PluginConnectRequest["reason"],
	{ state: string; verb: string }
> = {
	not_installed: { state: "isn't installed", verb: "install" },
	disabled: { state: "is turned off", verb: "turn on" },
	not_connected: { state: "isn't connected", verb: "connect" },
	expired: { state: "isn't connected", verb: "connect" },
	rejected: { state: "isn't connected", verb: "connect" },
};

/** Who sets up a Dev's apps, as its texts say it: its owner, or for a group's Dev the member whose access it uses. */
export const YOUR_OWNER = "your owner";
export const LENDING_MEMBER = "the member whose account it is";

const startOf = (who: string) => who.charAt(0).toUpperCase() + who.slice(1);

export function cardShownText(request: PluginConnectRequest, who = YOUR_OWNER) {
	const app = request.connectorLabel;
	const { state, verb } = SETUP[request.reason];
	return `${app} ${state}. ${startOf(who)} now has a card in the chat to ${verb} it, and their answer starts a new turn here. End this turn now: don't reply, and don't call ${app}'s tools again.`;
}

export function cardOpenText(request: PluginConnectRequest, who = YOUR_OWNER) {
	const app = request.connectorLabel;
	const { state, verb } = SETUP[request.reason];
	return `${app} ${state}. ${startOf(who)} still has the card from earlier in the chat to ${verb} it, and their answer starts a new turn here. Don't call ${app}'s tools again in this turn. Answer the new message: do what you can without ${app}, and say that you need ${who} to ${verb} ${app} with that card first.`;
}

export function nobodyToConnectText(
	request: PluginConnectRequest,
	who = YOUR_OWNER,
) {
	const app = request.connectorLabel;
	const { state, verb } = SETUP[request.reason];
	return `${app} ${state}, and nobody is waiting on this turn to ${verb} it. Don't call ${app}'s tools again in this turn. If the work needs ${app}, tell the chat that ${who} has to ${verb} it in Plugins.`;
}

export function helperConnectText(
	request: PluginConnectRequest,
	who = "the Dev's owner",
) {
	const app = request.connectorLabel;
	const { state, verb } = SETUP[request.reason];
	return `${app} ${state}. A helper can't ask anyone to ${verb} it: don't call ${app}'s tools again, and say in your result that ${who} has to ${verb} ${app}.`;
}

function noCardText(request: PluginConnectRequest, reason: string) {
	const { state, verb } = SETUP[request.reason];
	return `${request.connectorLabel} ${state}, and the card to ${verb} it could not be shown: ${reason}`;
}

const text = (t: string) => [{ type: "text" as const, text: t }];

/**
 * When an app's tool answers that the owner has not connected it: with `connect`, the owner gets a
 * connect card, one per app in a step, and `onAsked` ends the turn. A card still open from an earlier
 * turn posts nothing and does not end the turn, so the new message gets an answer. Without `connect`
 * (nobody waits on the turn), a clear error.
 */
export function connectCardExtension(opts: {
	connect: ShowConnectCard | undefined;
	onAsked: () => void;
	who?: string;
}) {
	const shown = new Map<string, Promise<ConnectCardState>>();
	return (pi: ExtensionAPI) => {
		pi.on("tool_result", async (event) => {
			if (!asksToConnect(event.toolName)) return undefined;
			const request = connectRequestOf(event.structuredContent);
			if (!request) return undefined;
			if (!opts.connect)
				return {
					content: text(nobodyToConnectText(request, opts.who)),
					isError: true,
				};
			const key = `${request.marketplace ?? ""}/${request.plugin}/${request.connector ?? ""}`;
			const card = shown.get(key) ?? opts.connect(request);
			shown.set(key, card);
			let state: ConnectCardState;
			try {
				state = await card;
			} catch (error) {
				const reason = error instanceof Error ? error.message : String(error);
				return { content: text(noCardText(request, reason)), isError: true };
			}
			if (state === "open")
				return {
					content: text(cardOpenText(request, opts.who)),
					isError: false,
				};
			opts.onAsked();
			return {
				content: text(cardShownText(request, opts.who)),
				isError: false,
			};
		});
	};
}
