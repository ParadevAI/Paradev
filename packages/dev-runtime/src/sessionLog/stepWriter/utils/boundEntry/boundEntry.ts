/** Under the session log's own limit per value, past which it keeps only `{ truncated: true }`. */
export const MAX_LOG_ENTRY_CHARS = 1_000_000;

export const LEFT_OUT_OF_LOG = "(Left out of the session log: too large.)";

const CUTS = [100_000, 10_000, 1_000, 100];

const isImage = (value: object): boolean =>
	(value as { type?: unknown }).type === "image" &&
	typeof (value as { data?: unknown }).data === "string";

function shrink(value: unknown, longest: number): unknown {
	if (typeof value === "string")
		return value.length > longest
			? `${value.slice(0, longest)}\n${LEFT_OUT_OF_LOG}`
			: value;
	if (Array.isArray(value)) return value.map((item) => shrink(item, longest));
	if (value === null || typeof value !== "object") return value;
	if (isImage(value)) return { type: "text", text: LEFT_OUT_OF_LOG };
	return Object.fromEntries(
		Object.entries(value).map(([key, item]) => [key, shrink(item, longest)]),
	);
}

/**
 * The value as it can be stored: as it is when it fits, else with its images left out and its long strings cut, so
 * an entry keeps its type, id and parent and the session stays whole when it is read back.
 */
export function boundEntry<T>(value: T, maxChars = MAX_LOG_ENTRY_CHARS): T {
	if (JSON.stringify(value).length <= maxChars) return value;
	for (const longest of CUTS) {
		const shrunk = shrink(value, longest);
		if (JSON.stringify(shrunk).length <= maxChars) return shrunk as T;
	}
	return shrink(value, 0) as T;
}
