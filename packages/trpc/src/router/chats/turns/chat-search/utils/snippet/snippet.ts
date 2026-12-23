const WIDTH = 160;

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** About `WIDTH` characters of the text on one line, around the first of `needles` it holds. */
export function snippet(text: string, needles: string[]): string {
	const flat = text.replace(/\s+/g, " ").trim();
	if (flat.length <= WIDTH) return flat;
	const found = needles.length
		? flat.search(new RegExp(needles.map(escaped).join("|"), "iu"))
		: -1;
	const end = Math.min(
		flat.length,
		Math.max(0, found - Math.floor(WIDTH / 3)) + WIDTH,
	);
	const start = Math.max(0, end - WIDTH);
	return `${start > 0 ? "…" : ""}${flat.slice(start, end).trim()}${end < flat.length ? "…" : ""}`;
}
