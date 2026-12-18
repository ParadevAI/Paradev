import { afterAll, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { READ_FILES_SCRIPT } from "./box-scripts";

const dir = mkdtempSync(join(tmpdir(), "box-scripts-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function readFiles(paths: string[], maxBytes = 100) {
	const script = READ_FILES_SCRIPT.replace(
		'const root = "/agent";',
		`const root = ${JSON.stringify(dir)};`,
	);
	expect(script).not.toBe(READ_FILES_SCRIPT);
	const run = spawnSync(process.execPath, ["-e", script], {
		input: JSON.stringify({ paths, maxBytes }),
		encoding: "utf8",
	});
	if (run.status !== 0) throw new Error(run.stderr);
	return JSON.parse(run.stdout) as Record<string, string | null>;
}

test("a pattern gives the files it matches, and a link is not followed", () => {
	const outside = mkdtempSync(join(tmpdir(), "box-scripts-outside-"));
	writeFileSync(join(outside, "secret.md"), "secret");
	mkdirSync(join(dir, "rules"));
	mkdirSync(join(dir, "skills/budget"), { recursive: true });
	mkdirSync(join(dir, "skills/notes.md"), { recursive: true });
	writeFileSync(join(dir, "AGENTS.md"), "Track bills.");
	writeFileSync(join(dir, "rules/chat-1.md"), "- Be short.");
	writeFileSync(join(dir, "rules/chat-2.txt"), "not markdown");
	writeFileSync(join(dir, "skills/budget/SKILL.md"), "budget");
	symlinkSync(join(outside, "secret.md"), join(dir, "rules/linked.md"));
	symlinkSync(outside, join(dir, "skills/escape"));

	expect(
		readFiles([
			"AGENTS.md",
			"rules/*.md",
			"memory/*.md",
			"skills/*/SKILL.md",
			"memory/you.md",
		]),
	).toEqual({
		"AGENTS.md": "Track bills.",
		"rules/chat-1.md": "- Be short.",
		"skills/budget/SKILL.md": "budget",
		"memory/you.md": null,
	});
	rmSync(outside, { recursive: true, force: true });
});
