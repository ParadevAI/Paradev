/**
 * Runs in the image build's install RUN (a later step cannot move files
 * across layers): moves each node_modules entry and each bun cache entry into
 * one of PARTS directories, one layer each. The part is a hash of the path,
 * so a package keeps its layer when the lockfile changes elsewhere.
 *
 *   bun split-parts.ts <workspace> <home> <out>
 */
import { mkdirSync, renameSync } from "node:fs";
import { dirname, join } from "node:path";

export const PARTS = 4;

export function partOf(path: string): number {
	return (Number(Bun.hash.crc32(path)) % PARTS) + 1;
}

/** Each entry of each node_modules (an @scope or the bun store by its members), then the bun cache. */
const LIST_UNITS = `cd "$1" && find . -name .git -prune -o -type d -name node_modules -prune -print | while read -r nm; do
  find "$nm" -mindepth 1 -maxdepth 1 ! -name '@*' ! -name .bun | sed 's|^|ws |'
  find "$nm" -mindepth 2 -maxdepth 2 \\( -path "$nm/@*" -o -path "$nm/.bun/*" \\) | sed 's|^|ws |'
done
cd "$2" && find .bun/install/cache -mindepth 1 -maxdepth 1 2>/dev/null | sed 's|^|home |'`;

if (import.meta.main) {
	const [workspace, home, out] = process.argv.slice(2) as [
		string,
		string,
		string,
	];
	const roots = { ws: workspace, home };
	const listed = Bun.spawnSync([
		"bash",
		"-c",
		LIST_UNITS,
		"list",
		workspace,
		home,
	]);
	for (let part = 1; part <= PARTS; part++)
		for (const root of Object.keys(roots))
			mkdirSync(join(out, String(part), root), { recursive: true });
	for (const line of listed.stdout.toString().split("\n").filter(Boolean)) {
		const space = line.indexOf(" ");
		const root = line.slice(0, space) as "ws" | "home";
		const path = line.slice(space + 1);
		const target = join(out, String(partOf(path)), root, path);
		mkdirSync(dirname(target), { recursive: true });
		renameSync(join(roots[root], path), target);
	}
}
