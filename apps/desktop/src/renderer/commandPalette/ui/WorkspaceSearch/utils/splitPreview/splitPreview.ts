export interface PreviewParts {
	before: string;
	match: string;
	after: string;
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

	const index = line.toLowerCase().indexOf(needle.toLowerCase());
	if (index === -1) return { before: line, match: "", after: "" };

	return {
		before: line.slice(0, index),
		match: line.slice(index, index + needle.length),
		after: line.slice(index + needle.length),
	};
}
