import { resolveCommand } from "@superset/shared/resolve-command";
import { userGitSimpleGitOptions } from "@superset/shared/simple-git-options";
import { type SimpleGit, type SimpleGitOptions, simpleGit } from "simple-git";

/**
 * Half an hour, deliberately far from a tight bound. simple-git ends a child
 * that has written nothing for this long, and git emits no progress when its
 * output is a pipe rather than a terminal, so a clone or a fetch can be
 * legitimately silent for a long stretch. This ends a wedged probe; it is not
 * a deadline for slow commands.
 */
const WINDOWS_BLOCK_TIMEOUT_MS = 30 * 60_000;

/**
 * The bound a git child runs under. Windows only: a probe that wedges there
 * holds its working directory open for as long as it waits, and the directory
 * cannot be deleted meanwhile. POSIX callers keep whatever they asked for and
 * nothing more.
 *
 * The caller's values merge into the bound rather than replacing it. Today
 * simple-git requires `block` alongside `stdOut` and `stdErr`, so a caller
 * can never drop it by accident; merging keeps that true if the option ever
 * loosens.
 */
export function resolveGitTimeout(
	callerTimeout: SimpleGitOptions["timeout"] | undefined,
	platform: NodeJS.Platform = process.platform,
): SimpleGitOptions["timeout"] | undefined {
	if (platform !== "win32") return callerTimeout;
	return { block: WINDOWS_BLOCK_TIMEOUT_MS, ...callerTimeout };
}

// Superset is a local Git client, so inherited user Git config/env is expected
// behavior. simple-git blocks these hooks by default; allow them centrally
// instead of deleting individual env vars and changing Git semantics.
// Pass `env` here rather than chaining `.env()`: simple-git 4 throws on a
// guarded key that was not allowed when the instance was built.
export function createUserSimpleGit(
	baseDir?: string,
	options?: Pick<SimpleGitOptions, "timeout" | "abort" | "binary"> & {
		env?: Record<string, string | undefined>;
	},
): SimpleGit {
	const { env, ...rest } = options ?? {};
	const timeout = resolveGitTimeout(rest.timeout);
	const gitOptions = {
		...(userGitSimpleGitOptions(
			env ?? process.env,
		) satisfies Partial<SimpleGitOptions>),
		binary: resolveCommand("git", { env: env ?? process.env }),
		...rest,
		...(timeout ? { timeout } : {}),
	};
	const git = baseDir ? simpleGit(baseDir, gitOptions) : simpleGit(gitOptions);
	return env ? git.env(env) : git;
}
