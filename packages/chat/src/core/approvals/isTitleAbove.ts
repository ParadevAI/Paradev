import { type Item, isKnownItem } from "../../protocol/items";

/** The tool call right above an approval is the one it asks about, with the same title. */
export function isTitleAbove(item: Item, above: Item | undefined): boolean {
	return (
		isKnownItem(item) &&
		item.kind === "approval_request" &&
		above !== undefined &&
		isKnownItem(above) &&
		above.kind === "tool_call" &&
		above.id === item.targetItemId &&
		above.title.trim() === item.title.trim()
	);
}
