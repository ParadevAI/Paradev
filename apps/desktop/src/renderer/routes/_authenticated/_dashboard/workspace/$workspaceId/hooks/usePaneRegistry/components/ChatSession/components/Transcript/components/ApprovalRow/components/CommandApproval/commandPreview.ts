const VARIABLE_PATH_WARNING =
	/^Dangerous rm operation on possibly-empty variable path: ([^\n]+?) in `(rm [^`\n]+)`(?: \(rewrite it as [^\n]+\))?$/;
const PREVIEW_LENGTH = 96;

export function commandPreview(command: string, reason?: string) {
	const match = reason?.match(VARIABLE_PATH_WARNING);
	if (match?.[1] && match[2]) {
		const path = match[1];
		const text = match[2];
		const start = command.indexOf(text);
		if (start !== -1 && text.includes(path)) {
			const end = start + text.length;
			return {
				preview:
					(start > 0 ? "… " : "") + text + (end < command.length ? " …" : ""),
				deletion: { start, text },
			};
		}
	}
	if (command.length <= PREVIEW_LENGTH && !command.includes("\n")) {
		return { preview: command };
	}
	const first = command.slice(0, 64).split("\n", 1)[0] ?? "";
	const last = command.slice(-32).split("\n").at(-1) ?? "";
	return { preview: `${first} … ${last}` };
}
