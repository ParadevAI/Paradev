import { posix } from "node:path";
import type { ExtensionAPI } from "@superset_sh/harness/embed";

/** Blocks the `write` and `edit` tools on these files, given as full paths; relative paths resolve from `cwd`. */
export function readOnlyFilesExtension(cwd: string, paths: string[]) {
	const locked = new Set(paths.map((path) => posix.resolve(cwd, path)));
	return (pi: ExtensionAPI) => {
		pi.on("tool_call", async (event) => {
			if (event.toolName !== "write" && event.toolName !== "edit") return;
			const path = (event.input as { path?: unknown }).path;
			if (typeof path !== "string" || !locked.has(posix.resolve(cwd, path)))
				return;
			return {
				block: true,
				reason: `${path} is read-only in this session.`,
			};
		});
	};
}
