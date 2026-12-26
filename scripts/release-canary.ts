#!/usr/bin/env bun
/**
 * Cut a canary desktop build from a commit. Replaces `scripts/release-canary.sh`,
 * which needed bash and `set -euo pipefail`.
 *
 * Usage: bun scripts/release-canary.ts [commit]
 */
const GIT = "git";
const GH = "gh";
const WORKFLOW = "release-desktop-canary.yml";

async function run(argv: string[]): Promise<void> {
	const child = Bun.spawn(argv, {
		stdio: ["inherit", "inherit", "inherit"],
	});
	const code = await child.exited;
	if (code !== 0) process.exit(code);
}

async function capture(argv: string[]): Promise<string> {
	const child = Bun.spawn(argv, { stdout: "pipe", stderr: "inherit" });
	const [out, code] = await Promise.all([child.stdout.text(), child.exited]);
	if (code !== 0) process.exit(code);
	return out.trim();
}

const commit = process.argv[2] ?? "";

const workflowArgs = [
	GH,
	"workflow",
	"run",
	WORKFLOW,
	"-f",
	"force_build=true",
];
if (commit) {
	const fullSha = await capture([GIT, "rev-parse", commit]);
	const branch = `canary-release-${fullSha.slice(0, 9)}`;
	await run([GIT, "push", "origin", `${fullSha}:refs/heads/${branch}`]);
	workflowArgs.push("--ref", branch);
}

await run(workflowArgs);
await Bun.sleep(2000);
console.log(
	await capture([
		GH,
		"run",
		"list",
		`--workflow=${WORKFLOW}`,
		"--limit=1",
		"--json",
		"url",
		"-q",
		".[0].url",
	]),
);
