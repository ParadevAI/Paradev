import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
	type ConnectCardState,
	PARADEV_CONNECT_TOOL,
} from "../connectCard/index.ts";

/** A plugin that is ready for the owner, as Paradev's `plugins_request_connection` reports it. */
export interface ReadyPlugin {
	plugin: string;
	label: string;
}

/** Where the plugin stands for the Dev: already `on`, or a card to switch it on `posted` now or still `open`. */
export type SwitchOnState = "on" | ConnectCardState;

/** Shows the owner a card to switch a ready plugin on for the Dev, unless the Dev has it or a card is still open. */
export type ShowSwitchOnCard = (plugin: ReadyPlugin) => Promise<SwitchOnState>;

/** The ready plugin in the tool's result: pi keeps the MCP result, less its `_meta`, as its structured content. */
export function readyPluginOf(structuredContent: unknown): ReadyPlugin | null {
	const result = structuredContent as { structuredContent?: unknown } | null;
	const output = (result?.structuredContent ?? structuredContent) as {
		status?: unknown;
		plugin?: unknown;
		displayName?: unknown;
	} | null;
	return output?.status === "ready" &&
		typeof output.plugin === "string" &&
		typeof output.displayName === "string"
		? { plugin: output.plugin, label: output.displayName }
		: null;
}

const NOT_ON = (label: string) =>
	`${label} is ready for your owner, but it isn't switched on for you.`;

export const switchedOnText = (label: string) =>
	`${label} is ready and switched on for you. Load its tools with tool_search (a few words: what you want to do) and go on.`;

export const switchOnShownText = (label: string) =>
	`${NOT_ON(label)} Your owner now has a card in the chat to switch it on for you in your settings, and their answer starts a new turn here. End this turn now: don't reply.`;

export const switchOnOpenText = (label: string) =>
	`${NOT_ON(label)} Your owner still has the card from earlier in the chat to switch it on for you in your settings, and their answer starts a new turn here. Answer the new message: do what you can without ${label}, and say that you need your owner to switch it on with that card first.`;

export const nobodyToSwitchOnText = (label: string) =>
	`${label} is ready for your owner. If its tools aren't among yours, it isn't switched on for you: tell the chat that your owner has to switch it on for you in your settings.`;

const text = (t: string) => [{ type: "text" as const, text: t }];

/**
 * When Paradev's `plugins_request_connection` says a plugin is ready: ready for the owner is not on for the Dev. With
 * `switchOn`, the owner gets a card to switch it on, one per plugin in a step, and `onAsked` ends the turn; a card still
 * open from an earlier turn posts nothing and the turn goes on. Without it (nobody waits on the turn), what is true.
 */
export function switchOnCardExtension(opts: {
	switchOn: ShowSwitchOnCard | undefined;
	onAsked: () => void;
}) {
	const shown = new Map<string, Promise<SwitchOnState>>();
	return (pi: ExtensionAPI) => {
		pi.on("tool_result", async (event) => {
			if (event.toolName !== PARADEV_CONNECT_TOOL) return undefined;
			const ready = readyPluginOf(event.structuredContent);
			if (!ready) return undefined;
			if (!opts.switchOn)
				return { content: text(nobodyToSwitchOnText(ready.label)) };
			const card = shown.get(ready.plugin) ?? opts.switchOn(ready);
			shown.set(ready.plugin, card);
			let state: SwitchOnState;
			try {
				state = await card;
			} catch (error) {
				const reason = error instanceof Error ? error.message : String(error);
				return {
					content: text(
						`${NOT_ON(ready.label)} The card to switch it on could not be shown: ${reason}`,
					),
					isError: true,
				};
			}
			if (state === "on") return { content: text(switchedOnText(ready.label)) };
			if (state === "open")
				return { content: text(switchOnOpenText(ready.label)) };
			opts.onAsked();
			return { content: text(switchOnShownText(ready.label)) };
		});
	};
}
