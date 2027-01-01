import type { TurnGroup } from "@superset/chat/core";

function promptsIn(group: TurnGroup): number {
	return group.entries.filter(
		(entry) => entry.kind === "item" && entry.item.kind === "user_message",
	).length;
}

export function promptCount(groups: readonly TurnGroup[]): number {
	return groups.reduce((count, group) => count + promptsIn(group), 0);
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
