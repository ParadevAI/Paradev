export interface PreviewParts {
	before: string;
	match: string;
	after: string;
}

function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Splits a matched line around the first case-insensitive hit so the frame can
 * highlight it. Ripgrep's column is a byte offset into the untrimmed line,
 * which stops lining up once the indentation is dropped.
 */
export function splitPreview(preview: string, query: string): PreviewParts {
	const line = preview.trimEnd().replace(/^\s+/, "");
	const needle = query.trim();
	if (!needle) return { before: line, match: "", after: "" };

	// Matched on the line itself: lowercasing can change length, so an index
	// taken from a lowercased copy slides out of step with the original.
	const hit = new RegExp(escapeRegExp(needle), "i").exec(line);
	if (!hit) return { before: line, match: "", after: "" };

	const end = hit.index + hit[0].length;
	return {
		before: line.slice(0, hit.index),
		match: hit[0],
		after: line.slice(end),
	};
}
