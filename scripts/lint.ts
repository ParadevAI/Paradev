#!/usr/bin/env bun
/**
 * Wrapper for biome check that fails on ANY diagnostic (info, warn, or error).
 * Replaces `scripts/lint.sh`, which needed bash to capture the output.
 */
const result = Bun.spawnSync(
	[
		process.execPath,
		"x",
		"@biomejs/biome@2.4.2",
		"check",
		...process.argv.slice(2),
	],
	{ stdout: "pipe", stderr: "pipe" },
);

const output = result.stdout.toString() + result.stderr.toString();
console.log(output);

if (/Found [0-9]+ (error|info|warning)/.test(output)) process.exit(1);
process.exit(result.exitCode);
