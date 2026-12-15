import { expect, test } from "bun:test";
import { mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readProfileCredential } from "./claude";
import {
	createLocalClaudeProfile,
	localClaudeTokenInput,
} from "./local-claude-token";
import { discoverClaudeProfiles } from "./profiles";

const input = localClaudeTokenInput.parse({
	token: `sk-ant-oat01-${"a".repeat(64)}`,
	label: "Work",
	makeDefault: false,
});

test("a local setup token is private and discoverable without a CLI login", async () => {
	const home = await mkdtemp(join(tmpdir(), "local-account-"));
	try {
		const dir = await createLocalClaudeProfile(input, async () => {}, home);
		expect((await stat(dir)).mode & 0o777).toBe(0o700);
		expect((await stat(join(dir, ".paradev-setup-token"))).mode & 0o777).toBe(
			0o600,
		);
		const [profile] = await discoverClaudeProfiles([dir]);
		if (!profile) throw new Error("profile not discovered");
		expect(profile.setupTokenLabel).toBe("Work");
		expect(JSON.stringify(profile)).not.toContain(input.token);
		expect(await readProfileCredential(profile)).toMatchObject({
			accessToken: input.token,
			selection: dir,
		});
	} finally {
		await rm(home, { recursive: true, force: true });
	}
});
test("failed provisioning leaves no partial profile", async () => {
	const home = await mkdtemp(join(tmpdir(), "local-account-"));
	try {
		await expect(
			createLocalClaudeProfile(
				input,
				async () => {
					throw new Error("failed");
				},
				home,
			),
		).rejects.toThrow("failed");
		expect(await readdir(home)).toEqual([]);
	} finally {
		await rm(home, { recursive: true, force: true });
	}
});
