import { fenceState } from "../markdown/fenceState";
import { codexBookkeeping } from "./codex";

const PREFIX = '::browser-complete{title="';
const COMPLETION =
	/^::browser-complete\{title="(?:[^"\\\r\n]|\\.)*"\}[ \t]*\r?$/;

export function isBrowserCompletion(
	text: string,
	harness: string | undefined,
): boolean {
	return (
		!!harness &&
		codexBookkeeping.harnesses.includes(harness) &&
		COMPLETION.test(text.trimEnd())
	);
}

export function visibleReplyText(
	text: string,
	harness: string | undefined,
	streaming = false,
): string {
	if (
		!harness ||
		!codexBookkeeping.harnesses.includes(harness) ||
		!text.includes(streaming ? "::" : PREFIX)
	)
		return text;
	const lines = text.split("\n");
	return lines
		.filter((line, index) => {
			const partial =
				streaming &&
				index === lines.length - 1 &&
				line.startsWith("::") &&
				(PREFIX.startsWith(line) ||
					(line.startsWith(PREFIX) && !line.includes('"}')));
			if (!partial && !COMPLETION.test(line)) return true;
			return fenceState(lines.slice(0, index).join("\n")).open;
		})
		.join("\n");
}
