import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

/** Paradev's own plugin search: its `ready` is the owner's, not the Dev's. */
export const PARADEV_SEARCH_TOOL = "mcp__paradev__plugins_search";

const NOT_ON = "not_on_for_you";

const notOnNote = (who: string) =>
	`${NOT_ON}: ready for ${who}, but not switched on for you, so its tools are not yours. Call plugins_request_connection with it: ${who} gets a card in the chat to switch it on for you.`;

interface FoundPlugin {
	name?: unknown;
	status?: unknown;
}

/** The search's plugins: pi keeps the MCP result, less its `_meta`, as its structured content. */
function foundPlugins(structuredContent: unknown): FoundPlugin[] | null {
	const result = structuredContent as { structuredContent?: unknown } | null;
	const output = (result?.structuredContent ?? structuredContent) as {
		plugins?: unknown;
	} | null;
	return Array.isArray(output?.plugins) ? output.plugins : null;
}

/**
 * When Paradev's `plugins_search` says a plugin is ready: ready for the owner is not on for the Dev. A ready plugin
 * that is not one of `devPlugins` reads as `not_on_for_you`, with the call that shows the owner the switch-on card.
 */
export function pluginsSearchNoteExtension(opts: {
	devPlugins: ReadonlySet<string>;
	who?: string;
}) {
	return (pi: ExtensionAPI) => {
		pi.on("tool_result", async (event) => {
			if (event.toolName !== PARADEV_SEARCH_TOOL) return undefined;
			const plugins = foundPlugins(event.structuredContent);
			const notOn = (plugin: FoundPlugin) =>
				plugin.status === "ready" &&
				typeof plugin.name === "string" &&
				!opts.devPlugins.has(plugin.name);
			if (!plugins?.some(notOn)) return undefined;
			const marked = plugins.map((plugin) =>
				notOn(plugin) ? { ...plugin, status: NOT_ON } : plugin,
			);
			return {
				content: [
					{
						type: "text" as const,
						text: `${JSON.stringify({ plugins: marked }, null, 2)}\n\n${notOnNote(opts.who ?? "your owner")}`,
					},
				],
			};
		});
	};
}
