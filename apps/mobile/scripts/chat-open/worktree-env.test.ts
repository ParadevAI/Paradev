import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readWorktreeEnv } from "./worktree-env";

const NAME = "CHAT_OPEN_TEST_URL";

afterEach(() => {
	delete process.env[NAME];
});

test("the worktree's .env wins over the shell's value", () => {
	const directory = mkdtempSync(join(tmpdir(), "chat-open-env-"));
	const file = join(directory, ".env");
	writeFileSync(file, `${NAME}="postgres://own/db?a=b"\n`);
	process.env[NAME] = "postgres://other/db";
	expect(readWorktreeEnv(file)[NAME]).toBe("postgres://own/db?a=b");
	rmSync(directory, { recursive: true });
});
