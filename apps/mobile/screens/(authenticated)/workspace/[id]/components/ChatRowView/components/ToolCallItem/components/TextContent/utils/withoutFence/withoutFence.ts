import { fenceState, splitBlocks } from "@superset/chat/core";

/** The text inside the code fence that wraps all of `text`, or `text` when none does. */
export function withoutFence(text: string): string {
	const bodyStart = text.indexOf("\n") + 1;
	const opener = text.slice(0, bodyStart);
	const { open, lang } = fenceState(opener);
	if (!open) return text;
	// Claude's adapter wraps command output in ```console and does not escape
	// the fences in it, so markdown would end that block too early.
	const wrapsAll =
		lang === "console" || splitBlocks(text.trimEnd()).length === 1;
	if (!wrapsAll) return text;
	const body = text.slice(bodyStart).trimEnd();
	const lastLineStart = body.lastIndexOf("\n") + 1;
	const isClosed = !fenceState(opener + body.slice(lastLineStart)).open;
	return isClosed ? body.slice(0, Math.max(0, lastLineStart - 1)) : body;
}
