import type { ApprovalRequest } from "@superset/chat/protocol";
import { structuredPatch } from "diff";

const MAX_PATCH_CHARS = 64 * 1024;

function prefixLines(
	text: string,
	prefix: string,
	previewChars?: number,
): string {
	const visible = text.slice(0, previewChars);
	const lines =
		prefix + visible.replace(/\r?\n$/, "").replace(/\r?\n/g, `\n${prefix}`);
	return visible.length === text.length && !text.endsWith("\n")
		? `${lines}\n\\ No newline at end of file`
		: lines;
}

export function detailText(
	detail: ApprovalRequest["detail"],
	previewChars?: number,
): string {
	return (detail ?? [])
		.map((content) => {
			if (content.type === "terminal")
				return [`$ ${content.command}`, content.output]
					.filter(Boolean)
					.join("\n");
			if (content.type === "text") return content.text;
			const { path, oldText, newText, deleted } = content;
			const before = oldText ?? "";
			const after = deleted ? "" : newText;
			const header = deleted ? `--- ${path}\n+++ /dev/null` : path;
			const patch =
				before.length + after.length <= MAX_PATCH_CHARS &&
				structuredPatch(path, path, before, after, undefined, undefined, {
					context: 2,
					maxEditLength: 500,
				});
			if (!patch) {
				const lines = [header];
				if (before) lines.push(prefixLines(before, "-", previewChars));
				if (
					after &&
					(previewChars === undefined || before.length < previewChars)
				)
					lines.push(prefixLines(after, "+", previewChars));
				return lines.join("\n");
			}
			const changes = patch.hunks
				.map((hunk) => hunk.lines.join("\n"))
				.join("\n…\n");
			return changes ? `${header}\n${changes}` : header;
		})
		.join("\n");
}
