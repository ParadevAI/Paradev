import { readdir, rmdir } from "node:fs/promises";
import { join } from "node:path";
import { createLimiter } from "./procfs.ts";
import { readProcessTable } from "./scanner.ts";

// Read the directory before the process table so a concurrent launch cannot
// look like an exited process. Markers are empty and never contain arguments.
export async function readProcessSnapshot(home?: string) {
	const directory = home && join(home, "agent-processes");
	const markers = directory
		? await readdir(directory, { withFileTypes: true }).catch(
				(error: NodeJS.ErrnoException) => {
					if (error.code === "ENOENT") return [];
					throw error;
				},
			)
		: [];
	const table = await readProcessTable();
	const launches: string[] = [];
	if (directory && markers.length) {
		const alive = new Set(table.map(({ pid }) => pid));
		const stale: string[] = [];
		for (const entry of markers) {
			if (!entry.isDirectory()) continue;
			const marker = entry.name;
			const match = /^(\d+)-\d+-(?:child|exec)-[a-zA-Z0-9:]+$/.exec(marker);
			if (!match) continue;
			if (alive.has(Number(match[1]))) launches.push(marker);
			else stale.push(marker);
		}
		const remove = createLimiter(8);
		await Promise.all(
			stale.map((marker) =>
				remove(() => rmdir(join(directory, marker)).catch(() => {})),
			),
		);
	}
	return { table, launches };
}
