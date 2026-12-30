import type { Item } from "@superset/chat/protocol";
import { originalImagePath } from "../compactImage";

/** Codex reports the smaller copy it opened; the chat shows the user's file. */
export function withOriginalPath(item: Item): Item {
	if (item.kind !== "tool_call") return item;
	const copy = item.locations?.find(({ path }) =>
		originalImagePath(path),
	)?.path;
	const original = copy && originalImagePath(copy);
	if (!copy || !original) return item;
	const { rawInput } = item;
	return {
		...item,
		title: item.title.replace(copy, () => original),
		locations: item.locations?.map((location) =>
			location.path === copy ? { ...location, path: original } : location,
		),
		...(rawInput && typeof rawInput === "object" && "path" in rawInput
			? { rawInput: { ...rawInput, path: original } }
			: {}),
	};
}
