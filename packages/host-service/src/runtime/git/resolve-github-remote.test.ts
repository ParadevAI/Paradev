import { describe, expect, test } from "bun:test";
import { createGitHubRemoteResolver } from "./resolve-github-remote";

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
		lookupHostName: async (destination) => {
			lookups.push(destination);
			const host = destination.split("@").at(-1) ?? destination;
			return hostNames[destination] ?? hostNames[host] ?? host;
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

	test("recognizes GitHub hosts without asking ssh", async () => {
		const { resolve, lookups } = setup();
		for (const url of [
			"git@github.com:acme/foo.git",
			"https://github.com/acme/foo.git",
			"ssh://git@ssh.github.com:443/acme/foo.git",
		]) {
			expect(await resolve(url), url).toEqual(REPO);
		}
		expect(lookups).toEqual([]);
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

	test("returns null when ssh fails", async () => {
		const resolve = createGitHubRemoteResolver({
			lookupHostName: async () => {
				throw new Error("spawn ssh ENOENT");
			},
		});
		expect(await resolve("git@github-work:acme/foo.git")).toBeNull();
	});

	test("looks a host up once until the cached answer expires", async () => {
		const { resolve, lookups, clock } = setup();
		await Promise.all([
			resolve("git@github-work:acme/foo.git"),
			resolve("git@github-work:acme/bar.git"),
		]);
		expect(lookups).toHaveLength(1);

		clock.now = 60 * 60_000;
		await resolve("git@github-work:acme/foo.git");
		expect(lookups).toHaveLength(2);
	});
});
