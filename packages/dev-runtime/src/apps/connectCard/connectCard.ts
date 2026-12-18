import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
	type PluginConnectRequest,
	readPluginConnectRequest,
} from "@superset/shared/plugins/connect-request";

/** Shows the owner a card to connect an app; the card's answer starts the next turn. */
export type ShowConnectCard = (request: PluginConnectRequest) => Promise<void>;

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

/** Only the plugin route's own `authenticate` tool carries a connect request; an app's other tools pass on what its vendor says. */
const isAuthenticateTool = (toolName: string) =>
	toolName.startsWith("mcp__") && toolName.endsWith("__authenticate");

export const cardShownText = (app: string) =>
	`${app} isn't connected. Your owner now has a card in the chat to connect it, and their answer starts a new turn here. End this turn now: don't reply, and don't call ${app}'s tools again.`;

export const nobodyToConnectText = (app: string) =>
	`${app} isn't connected, and nobody is waiting on this turn to connect it. Don't call ${app}'s tools again in this turn. If the work needs ${app}, tell the chat that your owner has to connect it in Plugins.`;

const text = (t: string) => [{ type: "text" as const, text: t }];

/**
 * When an app's tool answers that the owner has not connected it: with `connect`, the owner gets a
 * connect card, one per app in a step, and `onAsked` ends the turn; without it (nobody waits on the
 * turn), a clear error.
 */
export function connectCardExtension(opts: {
	connect: ShowConnectCard | undefined;
	onAsked: () => void;
}) {
	const shown = new Map<string, Promise<void>>();
	return (pi: ExtensionAPI) => {
		pi.on("tool_result", async (event) => {
			if (!isAuthenticateTool(event.toolName)) return undefined;
			const request = connectRequestOf(event.structuredContent);
			if (!request) return undefined;
			const app = request.connectorLabel;
			if (!opts.connect)
				return { content: text(nobodyToConnectText(app)), isError: true };
			const key = `${request.marketplace ?? ""}/${request.plugin}/${request.connector ?? ""}`;
			const card = shown.get(key) ?? opts.connect(request);
			shown.set(key, card);
			try {
				await card;
			} catch (error) {
				const reason = error instanceof Error ? error.message : String(error);
				return {
					content: text(
						`${app} isn't connected, and the card to connect it could not be shown: ${reason}`,
					),
					isError: true,
				};
			}
			opts.onAsked();
			return { content: text(cardShownText(app)), isError: false };
		});
	};
}
