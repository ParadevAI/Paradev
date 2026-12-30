const VARIABLE_PATH_WARNING =
	/^Dangerous rm operation on possibly-empty variable path: ([^\n]+?) in `(rm [^`\n]+)`(?: \(rewrite it as [^\n]+\))?$/;

export type Deletion = { start: number; text: string };

/** The deletion a warning is about, when it is in the command exactly once. */
export function dangerousDeletion(
	command: string,
	reason: string | undefined,
): Deletion | undefined {
	const [, path, text] = reason?.match(VARIABLE_PATH_WARNING) ?? [];
	if (!path || !text?.includes(path)) return undefined;
	const start = command.indexOf(text);
	return start !== -1 && start === command.lastIndexOf(text)
		? { start, text }
		: undefined;
}
