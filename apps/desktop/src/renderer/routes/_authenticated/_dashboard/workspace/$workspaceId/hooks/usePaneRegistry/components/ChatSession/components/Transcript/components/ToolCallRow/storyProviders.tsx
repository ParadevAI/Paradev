import type { Decorator } from "@storybook/react-vite";
import { deriveChildrenByParent } from "@superset/chat/core";
import type { Item } from "@superset/chat/protocol";
import { fn } from "storybook/test";
import { NestedItemsProvider } from "../../providers/NestedItemsProvider";
import { storySnapshot } from "./fixtures";

/** Gives nested rows a transcript built from `items`, with spy callbacks. */
export function withNestedItems(
	items: readonly Item[],
	{ canMoveToBackground = true } = {},
): Decorator {
	const snapshot = storySnapshot(items);
	const value = {
		snapshot,
		childrenByParent: deriveChildrenByParent(snapshot),
		requestItemBodies: fn(),
		respondToApproval: fn(),
		openSubagent: fn(),
		moveToBackground: canMoveToBackground ? fn() : undefined,
	};
	return (Story) => (
		<NestedItemsProvider value={value}>
			<Story />
		</NestedItemsProvider>
	);
}
