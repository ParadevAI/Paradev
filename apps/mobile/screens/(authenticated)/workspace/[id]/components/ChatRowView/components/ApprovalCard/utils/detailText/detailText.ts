import type { ApprovalRequest } from "@superset/chat/protocol";
import { structuredPatch } from "diff";

function prefixLines(text: string, prefix: string): string {
	return prefix + text.replace(/\r?\n$/, "").replace(/\r?\n/g, `\n${prefix}`);
}

export function detailText(detail: ApprovalRequest["detail"]): string {
	return (detail ?? [])
		.map((content) => {
			if (content.type === "terminal") return `$ ${content.command}`;
			if (content.type === "text") return content.text;
			const { path, oldText, newText, deleted } = content;
			const before = oldText ?? "";
			const after = deleted ? "" : newText;
			const header = deleted ? `--- ${path}\n+++ /dev/null` : path;
			const patch = structuredPatch(
				path,
				path,
				before,
				after,
				undefined,
				undefined,
				{ context: 2, maxEditLength: 500 },
			);
			if (!patch) {
				const lines = [header];
				if (before) lines.push(prefixLines(before, "-"));
				if (after) lines.push(prefixLines(after, "+"));
				return lines.join("\n");
			}
			const changes = patch.hunks
				.map((hunk) => hunk.lines.join("\n"))
				.join("\n…\n");
			return changes ? `${header}\n${changes}` : header;
		})
		.join("\n");
}
