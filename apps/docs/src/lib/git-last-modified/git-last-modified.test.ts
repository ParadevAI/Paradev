import { afterAll, beforeAll, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gitLastModified } from "./git-last-modified";

let repo: string;

function git(cwd: string, date: string, ...args: string[]) {
	execFileSync("git", args, {
		cwd,
		env: {
			...process.env,
			GIT_AUTHOR_DATE: date,
			GIT_COMMITTER_DATE: date,
			GIT_AUTHOR_NAME: "test",
			GIT_AUTHOR_EMAIL: "test@example.com",
			GIT_COMMITTER_NAME: "test",
			GIT_COMMITTER_EMAIL: "test@example.com",
		},
		stdio: "ignore",
	});
}

beforeAll(() => {
	repo = mkdtempSync(join(tmpdir(), "docs-last-modified-"));
	const old = "2025-01-02T03:04:05Z";
	const recent = "2025-06-07T08:09:10Z";
	git(repo, old, "init", "-q");
	writeFileSync(join(repo, "a.mdx"), "a");
	writeFileSync(join(repo, "b.mdx"), "b");
	git(repo, old, "add", ".");
	git(repo, old, "commit", "-q", "-m", "first");
	writeFileSync(join(repo, "b.mdx"), "b2");
	git(repo, recent, "commit", "-q", "-am", "second");
});

afterAll(() => rmSync(repo, { recursive: true, force: true }));

test("returns the date of the last commit that changed each file", async () => {
	const lastModified = gitLastModified(repo);
	expect((await lastModified("a.mdx"))?.toISOString()).toBe(
		"2025-01-02T03:04:05.000Z",
	);
	expect((await lastModified(join(repo, "b.mdx")))?.toISOString()).toBe(
		"2025-06-07T08:09:10.000Z",
	);
});

test("returns no date in a shallow clone", async () => {
	const clone = mkdtempSync(join(tmpdir(), "docs-last-modified-shallow-"));
	try {
		git(
			clone,
			"2025-01-01T00:00:00Z",
			"clone",
			"-q",
			"--depth=1",
			`file://${repo}`,
			".",
		);
		expect(await gitLastModified(clone)("a.mdx")).toBeUndefined();
	} finally {
		rmSync(clone, { recursive: true, force: true });
	}
});
