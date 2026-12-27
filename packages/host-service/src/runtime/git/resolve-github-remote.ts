import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
	type ParsedGitHubRemote,
	parseGitHubRemote,
} from "@superset/shared/github-remote";
import { resolveCommand } from "@superset/shared/resolve-command";
import type { SimpleGit } from "simple-git";
import { gitSshEnvironment } from "./simple-git";

const execFileAsync = promisify(execFile);

const LOOKUP_TIMEOUT_MS = 3_000;
/** Long enough that PR sweeps rarely spawn ssh, short enough to notice an edited ssh config. */
const CACHE_TTL_MS = 5 * 60_000;
/** Shorter, so one slow or failed lookup does not hide an alias for long. */
const FAILURE_TTL_MS = 30_000;

/** `ssh.github.com` is GitHub's SSH endpoint on port 443. */
const GITHUB_SSH_HOSTS = new Set(["github.com", "ssh.github.com"]);

const REPO_PATH = "(?<path>[^/\\s]+/[^/\\s]+?)/?";
const DESTINATION = "(?<destination>(?:[^@/\\s]+@)?(?<host>[^@:/\\s]+))";
const SCP_REMOTE = new RegExp(`^${DESTINATION}:${REPO_PATH}$`);
const SSH_URL_REMOTE = new RegExp(
	`^ssh://${DESTINATION}(?::(?<port>\\d+))?/${REPO_PATH}$`,
);
/** It comes from a repo's git config, so it must never read as an ssh option. */
const SAFE_DESTINATION = /^(?:[a-z0-9_][a-z0-9._-]*@)?[a-z0-9][a-z0-9._-]*$/i;

async function usesDefaultSshConfig(git: SimpleGit): Promise<boolean> {
	const { GIT_SSH_COMMAND, GIT_SSH } = gitSshEnvironment(git);
	try {
		const command =
			GIT_SSH_COMMAND ?? (await git.getConfig("core.sshCommand")).value;
		if (command == null) return GIT_SSH == null || GIT_SSH === "ssh";
		// Only accept literal identity paths. Never evaluate a configured shell command.
		return /^ssh(?:[ \t]+-i[ \t]+[a-zA-Z0-9_./~+-]+)*$/.test(command.trim());
	} catch {
		return false;
	}
}

type LookupHostName = (
	destination: string,
	port?: string,
) => Promise<string | null>;

/**
 * The host name ssh connects to for `[user@]host`. Reads the ssh config, does
 * not connect. The user and port matter: `Match` can pick a different host.
 */
async function lookupSshHostName(
	destination: string,
	port?: string,
): Promise<string | null> {
	const { stdout } = await execFileAsync(
		resolveCommand("ssh"),
		["-G", ...(port ? ["-p", port] : []), destination],
		{
			encoding: "utf8",
			timeout: LOOKUP_TIMEOUT_MS,
		},
	);
	return stdout.match(/^hostname (\S+)$/m)?.[1] ?? null;
}

export function createGitHubRemoteResolver({
	lookupHostName = lookupSshHostName,
	now = Date.now,
}: {
	lookupHostName?: LookupHostName;
	now?: () => number;
} = {}) {
	type CacheEntry = { hostName: Promise<string | null>; expiresAt: number };
	const cache = new Map<string, CacheEntry>();

	function hostNameOf(
		destination: string,
		port?: string,
	): Promise<string | null> {
		const key = port ? `${destination}:${port}` : destination;
		const cached = cache.get(key);
		if (cached && cached.expiresAt > now()) return cached.hostName;
		const entry: CacheEntry = {
			// No ssh, or a config it rejects: the remote stays unrecognized.
			hostName: lookupHostName(destination, port).catch(() => {
				entry.expiresAt = now() + FAILURE_TTL_MS;
				return null;
			}),
			expiresAt: now() + CACHE_TTL_MS,
		};
		cache.set(key, entry);
		return entry.hostName;
	}

	/**
	 * `parseGitHubRemote`, plus SSH remotes whose host is an alias for GitHub in
	 * the user's ssh config, such as `git@github-work:owner/repo.git`.
	 */
	return async function resolveGitHubRemote(
		remoteUrl: string,
		git?: SimpleGit,
	): Promise<ParsedGitHubRemote | null> {
		const parsed = parseGitHubRemote(remoteUrl);
		if (parsed) return parsed;

		const url = remoteUrl.trim();
		const { destination, host, port, path } =
			(SSH_URL_REMOTE.exec(url) ?? SCP_REMOTE.exec(url))?.groups ?? {};
		if (!destination || !host || !path) return null;
		if (!SAFE_DESTINATION.test(destination)) return null;

		if (!GITHUB_SSH_HOSTS.has(host.toLowerCase())) {
			if (git && !(await usesDefaultSshConfig(git))) return null;
			const hostName = await hostNameOf(destination, port);
			if (!hostName || !GITHUB_SSH_HOSTS.has(hostName.toLowerCase())) {
				return null;
			}
		}
		return parseGitHubRemote(`git@github.com:${path}`);
	};
}

export const resolveGitHubRemote: (
	url: string,
	git: SimpleGit,
) => Promise<ParsedGitHubRemote | null> = createGitHubRemoteResolver();
