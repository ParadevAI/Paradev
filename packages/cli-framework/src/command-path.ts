/**
 * The command path a `command.ts` or `meta.ts` glob match sits at: its
 * directory segments.
 *
 * Bun's glob returns the separator of the host it runs on, so splitting on
 * "/" alone gives one segment on Windows and every command registers at the
 * root path.
 */
export function commandPathFromMatch(match: string): string[] {
	return match.split(/[/\\]/).slice(0, -1);
}
