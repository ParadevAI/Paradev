import type { BoxProvider } from "./boxes";

/** The Dev's folder, `/agent`, as a turn reads it for the prompt. */
export interface DevFolder {
	/** Text files by path in the folder, cut at `maxBytes`; `*` matches within a name, as in BoxProvider.readFiles. */
	readFiles(
		paths: string[],
		maxBytes: number,
	): Promise<Record<string, string | null>>;
}

/**
 * Reads through the Dev's box, which it starts first. A start also writes a
 * new Dev's seed files, so the first turn sees its AGENTS.md.
 */
export function boxFolder(input: {
	agentId: string;
	ensureBox: (agentId: string) => Promise<unknown>;
	boxes: Pick<BoxProvider, "readFiles">;
}): DevFolder {
	return {
		async readFiles(paths, maxBytes) {
			await input.ensureBox(input.agentId);
			return input.boxes.readFiles(input.agentId, paths, maxBytes);
		},
	};
}
