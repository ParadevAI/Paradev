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

/** Who switches a plugin on for the Dev, and where. */
export interface SwitchedOnBy {
	who: string;
	where: string;
}

const BY_OWNER: SwitchedOnBy = { who: "your owner", where: "in your settings" };

/** For a group's Dev: Paradev's tools answer for the member who turned Paradev on for it. */
export const BY_MEMBER: SwitchedOnBy = {
	who: "the member whose Paradev you use",
	where: "on this chat's Plugins page",
};

const startOf = (who: string) => who.charAt(0).toUpperCase() + who.slice(1);

const NOT_ON = (label: string, { who }: SwitchedOnBy) =>
	`${label} is ready for ${who}, but it isn't switched on for you.`;

export const switchedOnText = (label: string) =>
	`${label} is ready and switched on for you. Load its tools with tool_search (a few words: what you want to do) and go on.`;

export const switchOnShownText = (label: string, by = BY_OWNER) =>
	`${NOT_ON(label, by)} ${startOf(by.who)} now has a card in the chat to switch it on for you ${by.where}, and their answer starts a new turn here. End this turn now: don't reply.`;

export const switchOnOpenText = (label: string, by = BY_OWNER) =>
	`${NOT_ON(label, by)} ${startOf(by.who)} still has the card from earlier in the chat to switch it on for you ${by.where}, and their answer starts a new turn here. Answer the new message: do what you can without ${label}, and say that you need ${by.who} to switch it on with that card first.`;

export const nobodyToSwitchOnText = (label: string, by = BY_OWNER) =>
	`${label} is ready for ${by.who}. If its tools aren't among yours, it isn't switched on for you: tell the chat that ${by.who} has to switch it on for you ${by.where}.`;

const text = (t: string) => [{ type: "text" as const, text: t }];

/**
 * When Paradev's `plugins_request_connection` says a plugin is ready: ready for the owner is not on for the Dev. With
 * `switchOn`, the owner gets a card to switch it on, one per plugin in a step, and `onAsked` ends the turn; a card still
 * open from an earlier turn posts nothing and the turn goes on. Without it (nobody waits on the turn), what is true.
 */
export function switchOnCardExtension(opts: {
	switchOn: ShowSwitchOnCard | undefined;
	onAsked: () => void;
	by?: SwitchedOnBy;
}) {
	const by = opts.by ?? BY_OWNER;
	const shown = new Map<string, Promise<SwitchOnState>>();
	return (pi: ExtensionAPI) => {
		pi.on("tool_result", async (event) => {
			if (event.toolName !== PARADEV_CONNECT_TOOL) return undefined;
			const ready = readyPluginOf(event.structuredContent);
			if (!ready) return undefined;
			if (!opts.switchOn)
				return { content: text(nobodyToSwitchOnText(ready.label, by)) };
			const card = shown.get(ready.plugin) ?? opts.switchOn(ready);
			shown.set(ready.plugin, card);
			let state: SwitchOnState;
			try {
				state = await card;
			} catch (error) {
				const reason = error instanceof Error ? error.message : String(error);
				return {
					content: text(
						`${NOT_ON(ready.label, by)} The card to switch it on could not be shown: ${reason}`,
					),
					isError: true,
				};
			}
			if (state === "on") return { content: text(switchedOnText(ready.label)) };
			if (state === "open")
				return { content: text(switchOnOpenText(ready.label, by)) };
			opts.onAsked();
			return { content: text(switchOnShownText(ready.label, by)) };
		});
	};
}
