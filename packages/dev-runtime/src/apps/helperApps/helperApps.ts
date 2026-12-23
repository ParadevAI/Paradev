import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
	connectRequestOf,
	helperConnectText,
	PARADEV_CONNECT_TOOL,
} from "../connectCard/index.ts";

export const HELPER_NO_CARD =
	"A helper can't ask anyone to connect, install or switch on an app. Say in your result which app the work needs and that the Dev's owner has to set it up.";

/**
 * A helper's apps, with no card: it never asks a person. Paradev's call that shows the owner a card is refused, and
 * an app that says it isn't connected tells the helper to put that in its result.
 */
export function helperAppsExtension() {
	return (pi: ExtensionAPI) => {
		pi.on("tool_call", async (event) =>
			event.toolName === PARADEV_CONNECT_TOOL
				? { block: true, reason: HELPER_NO_CARD }
				: undefined,
		);
		pi.on("tool_result", async (event) => {
			if (
				!event.toolName.startsWith("mcp__") ||
				!event.toolName.endsWith("__authenticate")
			)
				return undefined;
			const request = connectRequestOf(event.structuredContent);
			if (!request) return undefined;
			return {
				content: [{ type: "text" as const, text: helperConnectText(request) }],
				isError: true,
			};
		});
	};
}
