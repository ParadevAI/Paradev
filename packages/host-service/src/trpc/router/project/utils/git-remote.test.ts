import { expect, test } from "bun:test";
import type { SimpleGit } from "simple-git";
import { getRepositoryIdentity } from "./git-remote";

test("distinguishes a repository with no remotes from unreadable Git config", async () => {
	const noRemotes = {
		raw: async (args: string[]) => {
			if (args.includes("--get-regexp")) throw new Error("no matches");
			return "";
		},
	} as unknown as SimpleGit;
	expect(await getRepositoryIdentity(noRemotes)).toBeNull();
	const unreadable = {
		raw: async () => {
			throw new Error("invalid config");
		},
	} as unknown as SimpleGit;
	await expect(getRepositoryIdentity(unreadable)).rejects.toThrow(
		"invalid config",
	);
});
