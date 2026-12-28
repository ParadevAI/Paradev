import { describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	createGitHubRemoteResolver,
	resolveSnapshotDestinations,
} from "./resolve-github-remote";
import { createUserSimpleGit } from "./simple-git";

const REPO = {
	provider: "github",
	owner: "acme",
	name: "foo",
	url: "https://github.com/acme/foo",
} as const;

function setup(
	hostNames: Record<string, string> = { "github-work": "github.com" },
) {
	const lookups: string[] = [];
	const clock = { now: 0 };
	const resolve = createGitHubRemoteResolver({
		lookupHostName: async (destination, port) => {
			const key = port ? `${destination}:${port}` : destination;
			lookups.push(key);
			const host = destination.split("@").at(-1) ?? destination;
			return (
				hostNames[key] ?? hostNames[destination] ?? hostNames[host] ?? host
			);
		},
		now: () => clock.now,
	});
	return { resolve, lookups, clock };
}

describe("resolveGitHubRemote", () => {
	test("resolves an ssh config alias for GitHub", async () => {
		const { resolve } = setup();
		for (const url of [
			"git@github-work:acme/foo.git",
			"git@github-work:acme/foo",
			"github-work:acme/foo.git",
			"ssh://git@github-work/acme/foo.git",
			"ssh://git@github-work:22/acme/foo.git",
		]) {
			expect(await resolve(url), url).toEqual(REPO);
		}
	});

	test("checks Git's SSH overrides before reusing a cached alias", async () => {
		const dir = await mkdtemp(join(tmpdir(), "ssh-alias-"));
		try {
			const { resolve, lookups } = setup();
			const url = "git@github-work:acme/foo.git";
			const env = { GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
			const git = createUserSimpleGit(dir, { env });
			await git.init();
			await git.raw(["config", "core.sshCommand", "ssh -i ~/.ssh/work"]);
			expect(await resolve(url, git)).toEqual(REPO);
			const custom = createUserSimpleGit(dir, {
				env: { ...env, GIT_SSH_COMMAND: "ssh -o HostName=gitlab.example.com" },
			});
			expect(await resolve(url, custom)).toBeNull();
			expect(
				await resolve("ssh://git@ssh.github.com:443/acme/foo.git", custom),
			).toBeNull();
			await git.raw(["config", "core.sshCommand", "ssh -F other.conf"]);
			expect(await resolve(url, git)).toBeNull();
			expect(lookups).toEqual(["git@github-work"]);
		} finally {
			await rm(dir, { recursive: true, force: true });
		}
	});

	test("resolves an alias for GitHub's port 443 endpoint", async () => {
		const { resolve } = setup({ "github-443": "ssh.github.com" });
		expect(await resolve("git@github-443:acme/foo.git")).toEqual(REPO);
	});

	test("asks ssh about the remote's own user, which can change the host", async () => {
		const { resolve, lookups } = setup({
			"git@work": "gitlab.example.com",
			work: "github.com",
		});
		expect(await resolve("work:acme/foo.git")).toEqual(REPO);
		expect(await resolve("git@work:acme/foo.git")).toBeNull();
		expect(await resolve("ssh://git@work/acme/foo.git")).toBeNull();
		expect(lookups).toEqual(["work", "git@work"]);
	});

	test("asks ssh about the remote's own port, which can change the host", async () => {
		const { resolve, lookups } = setup({
			"git@work:443": "gitlab.example.com",
			"git@work": "github.com",
		});
		expect(await resolve("ssh://git@work/acme/foo.git")).toEqual(REPO);
		expect(await resolve("ssh://git@work:443/acme/foo.git")).toBeNull();
		expect(lookups).toEqual(["git@work", "git@work:443"]);
	});

	test("recognizes existing GitHub URL formats without asking ssh", async () => {
		const { resolve, lookups } = setup();
		for (const url of [
			"git@github.com:acme/foo.git",
			"https://github.com/acme/foo.git",
		]) {
			expect(await resolve(url), url).toEqual(REPO);
		}
		expect(lookups).toEqual([]);
	});

	test("pins a snapshot to the verified host and keeps its SSH identity", async () => {
		let command: string | undefined;
		const resolve = createGitHubRemoteResolver({
			lookupHostName: async () => "ssh.github.com",
			onSshDestination: (value) => {
				command = value;
			},
		});
		const git = createUserSimpleGit(undefined, {
			env: { GIT_SSH_COMMAND: "ssh -i ~/.ssh/work" },
		});
		expect(await resolve("git@work:acme/foo.git", git)).toEqual(REPO);
		expect(command).toBe("ssh -i ~/.ssh/work -o HostName=ssh.github.com");
	});
	test("checks the effective host even for the port 443 endpoint", async () => {
		const { resolve } = setup({ "ssh.github.com": "gitlab.example.com" });
		expect(
			await resolve("ssh://git@ssh.github.com:443/acme/foo.git"),
		).toBeNull();
	});
	test("decodes the repository in SSH URLs without accepting extra path segments", async () => {
		const { resolve } = setup();
		expect(await resolve("ssh://github-work/acme/f%6fo.git")).toEqual(REPO);
		expect(await resolve("ssh://github-work/acme/f%2Foo.git")).toBeNull();
	});
	test("does not extend alias detection to additional snapshot destinations", async () => {
		const result = await resolveSnapshotDestinations(createUserSimpleGit(), [
			"git@github.com:acme/foo.git",
			"ssh://git@ssh.github.com:443/acme/other.git",
		]);
		expect(result.repositories).toEqual([REPO, null]);
	});
	test("returns null for an ssh host that is not GitHub", async () => {
		const { resolve } = setup({ work: "gitlab.example.com" });
		expect(await resolve("git@work:acme/foo.git")).toBeNull();
		expect(await resolve("git@gitlab.com:acme/foo.git")).toBeNull();
	});

	test("never asks ssh about remotes that are not ssh, or hosts that look like options", async () => {
		const { resolve, lookups } = setup();
		for (const url of [
			"https://gitlab.com/acme/foo.git",
			"/Users/me/code/foo",
			"../acme/foo",
			"C:/code/foo",
			"file:///code/foo",
			"-oProxyCommand=touch:acme/foo",
			"git@-oProxyCommand=touch:acme/foo",
			"ssh://-oProxyCommand=touch/acme/foo",
			"-oProxyCommand=touch@github-work:acme/foo",
			"git@github-work:group/sub/foo.git",
		]) {
			expect(await resolve(url), url).toBeNull();
		}
		expect(lookups).toEqual([]);
	});

	test("returns null when ssh fails, and asks again after 30 seconds", async () => {
		const clock = { now: 0 };
		let failing = true;
		const resolve = createGitHubRemoteResolver({
			lookupHostName: async () => {
				if (failing) throw new Error("spawn ssh ENOENT");
				return "github.com";
			},
			now: () => clock.now,
		});
		expect(await resolve("git@github-work:acme/foo.git")).toBeNull();

		failing = false;
		clock.now = 29_999;
		expect(await resolve("git@github-work:acme/foo.git")).toBeNull();
		clock.now = 30_000;
		expect(await resolve("git@github-work:acme/foo.git")).toEqual(REPO);
	});

	test("looks a host up once until the cached answer expires after 5 minutes", async () => {
		const { resolve, lookups, clock } = setup();
		await Promise.all([
			resolve("git@github-work:acme/foo.git"),
			resolve("git@github-work:acme/bar.git"),
		]);
		expect(lookups).toHaveLength(1);

		clock.now = 5 * 60_000 - 1;
		await resolve("git@github-work:acme/foo.git");
		expect(lookups).toHaveLength(1);

		clock.now = 5 * 60_000;
		await resolve("git@github-work:acme/foo.git");
		expect(lookups).toHaveLength(2);
	});
});
