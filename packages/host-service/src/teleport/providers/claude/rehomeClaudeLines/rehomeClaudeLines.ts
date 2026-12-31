/**
 * A Claude session file recorded under `from` rewritten for `to`. Claude
 * keeps the working directory on every line and reads it back on resume,
 * and names large tool outputs by absolute path. Lines that are not JSON
 * are kept as they are.
 */
export function rehomeClaudeLines(
	content: string,
	from: { cwd: string; dir: string },
	to: { cwd: string; dir: string },
): string {
	return content
		.split("\n")
		.map((line) => {
			if (!line.trim()) return line;
			let entry: unknown;
			try {
				entry = JSON.parse(line);
			} catch {
				return line;
			}
			if (!isRecord(entry)) return line;
			let changed = false;
			const rewritten = JSON.stringify(entry, (key, value: unknown) => {
				if (typeof value !== "string") return value;
				const next =
					key === "cwd"
						? rebase(value, from.cwd, to.cwd)
						: /^(file|path|file_path|outputPath|output_path)$/.test(key)
							? rebase(value, from.dir, to.dir)
							: rebaseOutput(value, from.dir, to.dir);
				if (next !== value) changed = true;
				return next;
			});
			return changed ? rewritten : line;
		})
		.join("\n");
}

function separator(root: string) {
	return root.includes("\\") ? "\\" : "/";
}
function rebase(path: string, from: string, to: string) {
	if (path === from) return to;
	const sep = separator(from);
	if (!path.startsWith(from + sep)) return path;
	return to + path.slice(from.length).split(sep).join(separator(to));
}
function rebaseOutput(text: string, from: string, to: string) {
	if (from === to || !text.includes(from)) return text;
	const sep = separator(from);
	const prefix = from + sep;
	return text
		.split(prefix)
		.map((part, i) => {
			if (!i) return part;
			const path = part.match(/^[^\s"'<>]+/)?.[0] ?? "";
			if (
				!part.startsWith(`tool-results${sep}`) &&
				!path.includes(`${sep}tool-results${sep}`)
			)
				return prefix + part;
			return (
				to +
				separator(to) +
				path.split(sep).join(separator(to)) +
				part.slice(path.length)
			);
		})
		.join("");
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
