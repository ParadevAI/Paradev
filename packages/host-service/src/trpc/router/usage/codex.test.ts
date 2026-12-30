import { afterEach, expect, it, spyOn } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchCodexAccounts } from "./codex";

const previousCodexHome = process.env.CODEX_HOME;
const root = mkdtempSync(join(tmpdir(), "codex-accounts-"));

afterEach(() => {
	if (previousCodexHome === undefined) delete process.env.CODEX_HOME;
	else process.env.CODEX_HOME = previousCodexHome;
	rmSync(root, { recursive: true, force: true });
});

it("lists every home, also when two are signed in to one account", async () => {
	process.env.CODEX_HOME = join(root, ".codex");
	for (const dir of [".codex", ".codex-copy"]) {
		mkdirSync(join(root, dir));
		writeFileSync(
			join(root, dir, "auth.json"),
			JSON.stringify({
				tokens: { access_token: `token-${dir}`, account_id: "one-account" },
			}),
		);
	}
	const fetchUsage = spyOn(globalThis, "fetch").mockImplementation((async () =>
		Response.json({ email: "dev@example.com" })) as unknown as typeof fetch);
	try {
		const accounts = await fetchCodexAccounts(root);
		expect(accounts.map(({ email, selection }) => [email, selection])).toEqual([
			["dev@example.com", null],
			["dev@example.com", join(root, ".codex-copy")],
		]);
	} finally {
		fetchUsage.mockRestore();
	}
});
