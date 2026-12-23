/**
 * Home's list grid, in points: rows inset by the margin, with a group's rows
 * one more margin in. A trailing glyph is centred in `markSlot`, 12pt wide
 * at the margin; `markButton` puts a 24pt control's icon in the same slot.
 */
export const LIST_GRID = {
	margin: 16,
	nameColumn: 52,
	rowPadding: { plain: "pl-4 pr-4", grouped: "pl-8 pr-4" },
	markSlot: "w-3 items-center",
	markButton: "-mr-1.5 size-6",
} as const;
