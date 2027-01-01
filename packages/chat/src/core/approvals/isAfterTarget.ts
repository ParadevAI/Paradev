import { type Item, isKnownItem } from "../../protocol/items";

/** An approval right under the tool call it is about, which already names it. */
export function isAfterTarget(item: Item, above: Item | undefined): boolean {
	return (
		isKnownItem(item) &&
		item.kind === "approval_request" &&
		item.targetItemId !== null &&
		above?.id === item.targetItemId
	);
}
