import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { promisify } from "node:util";
import { resolveCommand } from "@superset/shared/resolve-command";
import { getToolEnvironment } from "../../../terminal/clean-shell-env";

const execFileAsync = promisify(execFile);
const REFRESH_TIMEOUT_MS = 30_000;
const RETRY_AFTER_MS = 10 * 60_000;

/** `/cost` is answered on the machine, with no model request, but the CLI
 * still renews a lapsed access token first and writes it back. */
const REFRESH_ARGS = [
	"-p",
	"/cost",
	"--no-session-persistence",
	"--strict-mcp-config",
	"--setting-sources",
	"",
];

type RunClaude = (configDir: string | null) => Promise<void>;

async function runClaude(configDir: string | null): Promise<void> {
	const env = await getToolEnvironment();
	if (configDir) env.CLAUDE_CONFIG_DIR = configDir;
	else delete env.CLAUDE_CONFIG_DIR;
	await execFileAsync(resolveCommand("claude", { env }), REFRESH_ARGS, {
		cwd: tmpdir(),
		env,
		timeout: REFRESH_TIMEOUT_MS,
	});
}

export function createClaudeLoginRefresher(
	run: RunClaude = runClaude,
	retryAfterMs = RETRY_AFTER_MS,
) {
	const lastAttempt = new Map<string, number>();
	const inFlight = new Map<string, Promise<boolean>>();

	/** Lets Claude Code renew its own token. Renewing it from this process
	 * could trip token-reuse protection and sign the CLI out. Resolves true
	 * when a refresh ran, so the caller reads the credential again. */
	return function refreshClaudeLogin(
		configDir: string | null,
		now = Date.now(),
	): Promise<boolean> {
		const key = configDir ?? "";
		const running = inFlight.get(key);
		if (running) return running;
		const last = lastAttempt.get(key);
		if (last !== undefined && now - last < retryAfterMs) {
			return Promise.resolve(false);
		}
		lastAttempt.set(key, now);
		const attempt = run(configDir)
			.then(() => true)
			.catch(() => false)
			.finally(() => inFlight.delete(key));
		inFlight.set(key, attempt);
		return attempt;
	};
}

export const refreshClaudeLogin = createClaudeLoginRefresher();
