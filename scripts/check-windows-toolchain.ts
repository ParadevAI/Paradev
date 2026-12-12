#!/usr/bin/env bun
/**
 * Reports the toolchain this repo needs, so a fresh Windows contributor learns
 * what is missing before `bun install` fails halfway. Exit 1 when a required
 * tool is missing; `--strict` also fails on optional ones.
 */
import { existsSync } from "node:fs";

export interface ToolchainInput {
	platform: NodeJS.Platform;
	bunVersion: string;
	nodeVersion: string | null;
	docker: boolean;
	msvc: boolean;
}

export interface ToolchainRow {
	name: string;
	ok: boolean;
	required: boolean;
	detail: string;
	hint: string;
}

const MIN_BUN = "1.4.3";
const MIN_NODE_MAJOR = 22;

/** `1.4.3` vs `1.4.3` — plain numeric segments, enough for these two tools. */
export function compareVersions(a: string, b: string): number {
	const left = a.split(".").map(Number);
	const right = b.split(".").map(Number);
	for (let i = 0; i < Math.max(left.length, right.length); i++) {
		const diff = (left[i] ?? 0) - (right[i] ?? 0);
		if (diff !== 0) return diff > 0 ? 1 : -1;
	}
	return 0;
}

export function evaluateToolchain(input: ToolchainInput): {
	ok: boolean;
	rows: ToolchainRow[];
} {
	const nodeMajor = input.nodeVersion
		? Number(input.nodeVersion.replace(/^v/, "").split(".")[0])
		: null;
	const isWindows = input.platform === "win32";

	const rows: ToolchainRow[] = [
		{
			name: "Bun",
			ok: compareVersions(input.bunVersion, MIN_BUN) >= 0,
			required: true,
			detail: input.bunVersion,
			hint: `install Bun ${MIN_BUN}+ (https://bun.sh)`,
		},
		{
			name: "Node.js",
			ok: nodeMajor !== null && nodeMajor >= MIN_NODE_MAJOR,
			required: true,
			detail: input.nodeVersion ?? "not found",
			hint: `install Node.js ${MIN_NODE_MAJOR}+ (the Next.js dev servers run on it)`,
		},
		{
			name: "Docker",
			ok: input.docker,
			required: false,
			detail: input.docker ? "found" : "not found",
			hint: "needed for the local Postgres/Redis stack",
		},
	];

	if (isWindows) {
		rows.push({
			name: "MSVC (VS C++ Build Tools)",
			ok: input.msvc,
			required: false,
			detail: input.msvc ? "found" : "not found",
			hint: "needed to rebuild better-sqlite3/node-pty against Electron",
		});
	}

	return { ok: rows.every((row) => row.ok || !row.required), rows };
}

function detect(): ToolchainInput {
	const nodePath = Bun.which("node");
	let nodeVersion: string | null = null;
	if (nodePath) {
		const result = Bun.spawnSync([nodePath, "--version"], {
			stdout: "pipe",
			stderr: "ignore",
		});
		if (result.exitCode === 0) nodeVersion = result.stdout.toString().trim();
	}

	const vswhere =
		"C:\\Program Files (x86)\\Microsoft Visual Studio\\Installer\\vswhere.exe";

	return {
		platform: process.platform,
		bunVersion: Bun.version,
		nodeVersion,
		docker: Bun.which("docker") !== null,
		msvc:
			Bun.which("cl") !== null ||
			(process.platform === "win32" && existsSync(vswhere)),
	};
}

function main(): void {
	const strict = process.argv.includes("--strict");
	const { rows } = evaluateToolchain(detect());

	console.log("Toolchain:");
	for (const row of rows) {
		const mark = row.ok ? "ok  " : row.required ? "MISS" : "miss";
		const suffix = row.ok ? "" : `  — ${row.hint}`;
		console.log(`  ${mark}  ${row.name.padEnd(24)} ${row.detail}${suffix}`);
	}

	const failed = rows.filter((row) => !row.ok && (strict || row.required));
	if (failed.length === 0) return;

	console.error(
		`\n${failed.length} missing tool${failed.length === 1 ? "" : "s"}.`,
	);
	process.exit(1);
}

if (import.meta.main) main();
