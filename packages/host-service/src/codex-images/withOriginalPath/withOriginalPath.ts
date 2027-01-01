import { resolve } from "node:path";
import type { Item, ToolCall } from "@superset/chat/protocol";
import { originalImagePath } from "../compactImage";

/** Codex reports the smaller copy it opened; the chat shows the user's file. */
export function withOriginalPath(cwd: string): (item: Item) => Item {
	const originalOf = (path: string) => originalImagePath(resolve(cwd, path));
	return (item) => {
		if (item.kind !== "tool_call") return item;
		const call = item as ToolCall;
		const copy = call.locations?.find(({ path }) => originalOf(path))?.path;
		const original = copy && originalOf(copy);
		if (!copy || !original) return item;
		const { rawInput } = call;
		return {
			...call,
			title: call.title.replace(copy, () => original),
			locations: call.locations?.map((location) =>
				location.path === copy ? { ...location, path: original } : location,
			),
			...(rawInput && typeof rawInput === "object" && "path" in rawInput
				? { rawInput: { ...rawInput, path: original } }
				: {}),
		};
	};
}
