import {
	deriveTimeline,
	type SessionSnapshot,
	type TurnGroup,
} from "@superset/chat/core";

function promptsIn(group: TurnGroup): number {
	return group.entries.filter(
		(entry) => entry.kind === "item" && entry.item.kind === "user_message",
	).length;
}

/** Counts what the chat view shows, which leaves out the notes an agent keeps as prompts. */
export function shownPromptCount(snapshot: SessionSnapshot): number {
	return deriveTimeline(snapshot, {
		nestChildItems: true,
		harness: snapshot.session?.harness,
	}).reduce((count, group) => count + promptsIn(group), 0);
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
		prompts += promptsIn(group);
		return prompts > copiedPrompts;
	});
	return own === -1 ? groups.length : own;
}
