const VARIABLE_PATH_WARNING =
	/^Dangerous rm operation on possibly-empty variable path: ([^\n]+?) in `(rm [^`\n]+)`(?: \(rewrite it as [^\n]+\))?$/;
const PREVIEW_LENGTH = 96;

function excerpt(text: string, limit: number) {
	if (text.length <= limit && !text.includes("\n")) return text;
	const trimmed = text.trim();
	if (trimmed.length <= limit && !trimmed.includes("\n")) return trimmed;
	const head = Math.floor(((limit - 3) * 2) / 3);
	const tail = limit - 3 - head;
	const first = trimmed.slice(0, head).split("\n", 1)[0];
	const last = trimmed.slice(-tail).split("\n").at(-1);
	return `${first} … ${last}`;
}

/** Where in the command the deletion that a warning is about starts. */
export type CommandDeletion = { start: number; text: string };

export function commandPreview(
	command: string,
	reason?: string,
): {
	preview: string;
	/** There is more to read: the rest of the command, or the agent's own warning. */
	canExpand: boolean;
	deletion?: CommandDeletion;
} {
	const match = reason?.match(VARIABLE_PATH_WARNING);
	const path = match?.[1];
	const text = match?.[2];
	if (text && path && text.includes(path)) {
		const start = command.indexOf(text);
		if (start !== -1 && start === command.lastIndexOf(text)) {
			const prefix = start > 0 ? "… " : "";
			const suffix = start + text.length < command.length ? " …" : "";
			return {
				preview:
					prefix +
					excerpt(text, PREVIEW_LENGTH - prefix.length - suffix.length) +
					suffix,
				canExpand: true,
				deletion: { start, text },
			};
		}
	}
	const preview = excerpt(command, PREVIEW_LENGTH);
	return { preview, canExpand: preview !== command };
}
