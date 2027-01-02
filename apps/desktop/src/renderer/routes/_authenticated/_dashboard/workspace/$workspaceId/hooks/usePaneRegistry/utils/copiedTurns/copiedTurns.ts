import {
	deriveTimeline,
	type SessionSnapshot,
	type TurnGroup,
} from "@superset/chat/core";
import type { ChatPaneData } from "../../../../types";

function promptIdsIn(group: TurnGroup): string[] {
	return group.entries.flatMap((entry) =>
		entry.kind === "item" && entry.item.kind === "user_message"
			? [entry.item.id]
			: [],
	);
}

/** Counts what the chat view shows, which leaves out the notes an agent keeps as prompts. */
export function shownPromptCount(snapshot: SessionSnapshot): number {
	return deriveTimeline(snapshot, {
		nestChildItems: true,
		harness: snapshot.session?.harness,
	}).flatMap(promptIdsIn).length;
}

/** An edit replaces the prompt and all after it, so only the prompts before it are still copies. */
export function sideChatAfterEdit(
	sideChat: NonNullable<ChatPaneData["sideChat"]>,
	groups: readonly TurnGroup[],
	editedId: string,
) {
	const before = groups.flatMap(promptIdsIn).indexOf(editedId);
	const copiedPrompts = Math.min(sideChat.copiedPrompts, before);
	return { ...sideChat, copiedPrompts };
}

/**
 * How many of the first groups a side chat copied. Counted in prompts, because
 * a chat that is opened again gets new ids for its history.
 */
export function copiedTurnCount(
	groups: readonly TurnGroup[],
	copiedPrompts: number,
): number {
	let prompts = 0;
	const own = groups.findIndex((group) => {
		prompts += promptIdsIn(group).length;
		return prompts > copiedPrompts;
	});
	return own === -1 ? groups.length : own;
}
