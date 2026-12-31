import { describe, expect, spyOn, test } from "bun:test";
import * as shell from "shell-env";
import {
	applyShellEnvToProcess,
	clearShellEnvCache,
	getProcessEnvWithShellEnv,
	getProcessEnvWithShellPath,
	getShellEnvironment,
	getToolEnv,
} from "./shell-env";

describe("shell env merging", () => {
	test("getProcessEnvWithShellEnv fills in missing shell variables", async () => {
		const env = await getProcessEnvWithShellEnv(
			{
				PATH: "/usr/bin:/bin",
				NODE_ENV: "development",
			},
			{
				PATH: "/opt/homebrew/bin:/usr/bin:/bin",
				GITHUB_TOKEN: "ghp_test",
				GH_TOKEN: "ghp_alt",
			},
		);

		expect(env.PATH).toBe("/usr/bin:/bin");
		expect(env.NODE_ENV).toBe("development");
		expect(env.GITHUB_TOKEN).toBe("ghp_test");
		expect(env.GH_TOKEN).toBe("ghp_alt");
	});

	test("applyShellEnvToProcess preserves existing values", async () => {
		const targetEnv: NodeJS.ProcessEnv = {
			NODE_ENV: "production",
			GITHUB_TOKEN: "existing-token",
		};

		await applyShellEnvToProcess(targetEnv, {
			NODE_ENV: "development",
			GITHUB_TOKEN: "shell-token",
			GH_TOKEN: "shell-gh-token",
		});

		expect(targetEnv.NODE_ENV).toBe("production");
		expect(targetEnv.GITHUB_TOKEN).toBe("existing-token");
		expect(targetEnv.GH_TOKEN).toBe("shell-gh-token");
	});

	test("applyShellEnvToProcess ignores empty shell env input", async () => {
		const targetEnv: NodeJS.ProcessEnv = {};

		await applyShellEnvToProcess(targetEnv, {});

		expect(targetEnv).toEqual({});
	});
});

describe("getProcessEnvWithShellPath preserves user git env vars", () => {
	test("keeps pager and editor variables in the returned env", async () => {
		const env = await getProcessEnvWithShellPath({
			PATH: "/usr/bin:/bin",
			EDITOR: "vim",
			GIT_EDITOR: "vim",
			PAGER: "less",
			GIT_PAGER: "less",
		});

		expect(env.EDITOR).toBe("vim");
		expect(env.GIT_EDITOR).toBe("vim");
		expect(env.PAGER).toBe("less");
		expect(env.GIT_PAGER).toBe("less");
	});
});

describe("getToolEnv", () => {
	test("finds tools on the login-shell PATH when the app starts with the Dock's PATH", async () => {
		const readShell = spyOn(shell, "shellEnv").mockResolvedValue({
			PATH: "/Users/me/.nix-profile/bin:/usr/bin:/bin",
		});
		clearShellEnvCache();

		try {
			const entries = (
				await getToolEnv({ PATH: "/usr/bin:/bin:/usr/sbin:/sbin" })
			).PATH?.split(":");
			expect(entries).toContain("/Users/me/.nix-profile/bin");
			expect(entries?.at(-1)).toEndWith("/tools/bin");
		} finally {
			readShell.mockRestore();
			clearShellEnvCache();
		}
	});
});

describe("shell env cache", () => {
	test("getShellEnvironment forceRefresh bypasses cached values", async () => {
		const readShell = spyOn(shell, "shellEnv")
			.mockResolvedValueOnce({ PATH: "/first" })
			.mockResolvedValue({ PATH: "/second" });
		clearShellEnvCache();

		try {
			expect((await getShellEnvironment()).PATH).toBe("/first");
			expect((await getShellEnvironment()).PATH).toBe("/first");
			expect(readShell).toHaveBeenCalledTimes(1);

			const refreshed = await getShellEnvironment({ forceRefresh: true });
			expect(refreshed.PATH).toBe("/second");
			expect((await getShellEnvironment()).PATH).toBe("/second");
			expect(readShell).toHaveBeenCalledTimes(2);
		} finally {
			readShell.mockRestore();
			clearShellEnvCache();
		}
	});

	test("concurrent callers share one shell", async () => {
		const readShell = spyOn(shell, "shellEnv").mockImplementation(async () => ({
			PATH: "/shared",
		}));
		clearShellEnvCache();

		try {
			const envs = await Promise.all([
				getShellEnvironment(),
				getShellEnvironment(),
				getShellEnvironment(),
			]);

			expect(envs.map((env) => env.PATH)).toEqual([
				"/shared",
				"/shared",
				"/shared",
			]);
			expect(readShell).toHaveBeenCalledTimes(1);
		} finally {
			readShell.mockRestore();
			clearShellEnvCache();
		}
	});
});
