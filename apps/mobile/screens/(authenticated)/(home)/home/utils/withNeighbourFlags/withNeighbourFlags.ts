import type { HomeListItem } from "../../types";

const isSectionLabel = (item: HomeListItem | undefined) =>
	item?.kind === "placeLabel" ||
	item?.kind === "sectionLabel" ||
	item?.kind === "projectGroupHeader";

/** A project header's tight top when a section label sits right above it. */
export function withNeighbourFlags(
	items: readonly HomeListItem[],
): HomeListItem[] {
	return items.map((item, index) => {
		if (item.kind !== "projectHeader") return item;
		return { ...item, afterLabel: isSectionLabel(items[index - 1]) };
	});
}
