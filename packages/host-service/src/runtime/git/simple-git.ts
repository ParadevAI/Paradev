import { resolveCommand } from "@superset/shared/resolve-command";
import { userGitSimpleGitOptions } from "@superset/shared/simple-git-options";
import { type SimpleGit, type SimpleGitOptions, simpleGit } from "simple-git";

const sshOverrides = new WeakMap<
	SimpleGit,
	{ GIT_SSH?: string; GIT_SSH_COMMAND?: string }
>();

export function gitSshEnvironment(git: SimpleGit) {
	return sshOverrides.get(git) ?? process.env;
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
	const gitOptions = {
		...(userGitSimpleGitOptions(
			env ?? process.env,
		) satisfies Partial<SimpleGitOptions>),
		binary: resolveCommand("git", { env: env ?? process.env }),
		...rest,
	};
	const git = baseDir ? simpleGit(baseDir, gitOptions) : simpleGit(gitOptions);
	if (!env) return git;
	const configured = git.env(env);
	sshOverrides.set(configured, {
		GIT_SSH: env.GIT_SSH,
		GIT_SSH_COMMAND: env.GIT_SSH_COMMAND,
	});
	return configured;
}
