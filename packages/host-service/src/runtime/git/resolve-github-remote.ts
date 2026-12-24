import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
	type ParsedGitHubRemote,
	parseGitHubRemote,
} from "@superset/shared/github-remote";
import { resolveCommand } from "@superset/shared/resolve-command";

const execFileAsync = promisify(execFile);

const LOOKUP_TIMEOUT_MS = 3_000;
/** Long enough that PR sweeps rarely spawn ssh, short enough to notice an edited ssh config. */
const CACHE_TTL_MS = 5 * 60_000;

/** `ssh.github.com` is GitHub's SSH endpoint on port 443. */
const GITHUB_SSH_HOSTS = new Set(["github.com", "ssh.github.com"]);

const REPO_PATH = "(?<path>[^/\\s]+/[^/\\s]+?)/?";
const SCP_REMOTE = new RegExp(
	`^(?:[^@/\\s]+@)?(?<host>[^@:/\\s]+):${REPO_PATH}$`,
);
const SSH_URL_REMOTE = new RegExp(
	`^ssh://(?:[^@/\\s]+@)?(?<host>[^@:/\\s]+)(?::\\d+)?/${REPO_PATH}$`,
);
/** The host comes from a repo's git config, so it must never read as an ssh option. */
const SAFE_HOST = /^[a-z0-9][a-z0-9._-]*$/i;

type LookupHostName = (host: string) => Promise<string | null>;

/** The host name ssh connects to for `host`. Reads the ssh config, does not connect. */
async function lookupSshHostName(host: string): Promise<string | null> {
	const { stdout } = await execFileAsync(resolveCommand("ssh"), ["-G", host], {
		encoding: "utf8",
		timeout: LOOKUP_TIMEOUT_MS,
	});
	return stdout.match(/^hostname (\S+)$/m)?.[1] ?? null;
}

export function createGitHubRemoteResolver({
	lookupHostName = lookupSshHostName,
	now = Date.now,
}: {
	lookupHostName?: LookupHostName;
	now?: () => number;
} = {}) {
	const cache = new Map<
		string,
		{ hostName: Promise<string | null>; expiresAt: number }
	>();

	function hostNameOf(host: string): Promise<string | null> {
		const cached = cache.get(host);
		if (cached && cached.expiresAt > now()) return cached.hostName;
		// No ssh, or a config it rejects: the remote stays unrecognized.
		const hostName = lookupHostName(host).catch(() => null);
		cache.set(host, { hostName, expiresAt: now() + CACHE_TTL_MS });
		return hostName;
	}

	/**
	 * `parseGitHubRemote`, plus SSH remotes whose host is an alias for GitHub in
	 * the user's ssh config, such as `git@github-work:owner/repo.git`.
	 */
	return async function resolveGitHubRemote(
		remoteUrl: string,
	): Promise<ParsedGitHubRemote | null> {
		const parsed = parseGitHubRemote(remoteUrl);
		if (parsed) return parsed;

		const url = remoteUrl.trim();
		const { host, path } =
			(SSH_URL_REMOTE.exec(url) ?? SCP_REMOTE.exec(url))?.groups ?? {};
		if (!host || !path || !SAFE_HOST.test(host)) return null;

		if (!GITHUB_SSH_HOSTS.has(host.toLowerCase())) {
			const hostName = await hostNameOf(host);
			if (!hostName || !GITHUB_SSH_HOSTS.has(hostName.toLowerCase())) {
				return null;
			}
		}
		return parseGitHubRemote(`git@github.com:${path}`);
	};
}

export const resolveGitHubRemote = createGitHubRemoteResolver();
