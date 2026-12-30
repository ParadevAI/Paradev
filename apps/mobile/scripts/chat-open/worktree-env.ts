import { spawnSync } from "node:child_process";
import { join } from "node:path";

export const ROOT = join(import.meta.dirname, "../../../..");

/**
 * Bun keeps a shell variable over the one in `--env-file`, and a cloud shell's
 * DATABASE_URL can name another project's database.
 */
export function readWorktreeEnv(
	file = join(ROOT, ".env"),
): Record<string, string> {
	const sourced = spawnSync(
		"bash",
		["-c", 'set -a; . "$1"; set +a; env -0', "_", file],
		{ encoding: "utf8" },
	);
	if (sourced.status !== 0) throw new Error(`${file} did not source`);
	return Object.fromEntries(
		sourced.stdout
			.split("\0")
			.filter(Boolean)
			.map((entry) => entry.split(/=(.*)/s, 2)),
	);
}

export function applyWorktreeEnv() {
	Object.assign(process.env, readWorktreeEnv());
}

/** Passes only the values it is given, so the checked URL is the used URL. */
export function ownDatabaseUrl(): string {
	const env = readWorktreeEnv();
	const check = spawnSync(
		"bun",
		["scripts/cloud-e2e-dev.ts", "--check-database"],
		{ cwd: ROOT, stdio: "inherit", env: { ...process.env, ...env } },
	);
	const url = env.DATABASE_URL_UNPOOLED;
	if (check.status !== 0 || !url)
		throw new Error(".env does not name this worktree's own Neon branch");
	return url;
}
