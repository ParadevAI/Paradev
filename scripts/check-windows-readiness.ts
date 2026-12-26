#!/usr/bin/env bun
import { readdirSync, readFileSync } from "node:fs";
import { basename, join, relative, sep } from "node:path";

export interface Violation {
	file: string;
	key: string;
	value: string;
	reason: string;
}

export interface Report {
	ok: boolean;
	checked: number;
	violations: Violation[];
}

const ROOT = join(import.meta.dir, "..");

// This file holds the patterns it searches for, so it would always flag itself.
const SELF = "scripts/check-windows-readiness.ts";

const SHELL_WRAPPER = /\bsh\s+-c\b|\/bin\/sh/;
const DIRECT_SH = /\.\/scripts\/[\w./-]+\.sh\b/;
const SH_FILE = /\S+\.sh\b/;
const EXEC_WRAPPER = /\bexec\s+[^\s=]/;

export function scriptViolations(
	file: string,
	scripts: Record<string, string>,
): Violation[] {
	return Object.entries(scripts).flatMap(([name, value]) => {
		const reason = SHELL_WRAPPER.test(value)
			? "spawns a POSIX shell (sh -c or /bin/sh)"
			: DIRECT_SH.test(value)
				? "runs ./scripts/*.sh directly"
				: SH_FILE.test(value)
					? "invokes a .sh file"
					: null;
		return reason ? [{ file, key: `scripts.${name}`, value, reason }] : [];
	});
}

export function tsViolations(file: string, source: string): Violation[] {
	return source.split("\n").flatMap((line, index) => {
		const value = line.trim();
		const reason =
			value.includes("/bin/sh") || EXEC_WRAPPER.test(value)
				? "POSIX shell wrapper"
				: null;
		return reason ? [{ file, key: `line ${index + 1}`, value, reason }] : [];
	});
}

export function buildReport(violations: Violation[], checked: number): Report {
	return { ok: violations.length === 0, checked, violations };
}

function walk(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		if (entry.name === "node_modules" || entry.name === ".git") return [];
		const path = join(dir, entry.name);
		return entry.isDirectory()
			? walk(path)
			: [relative(ROOT, path).split(sep).join("/")];
	});
}

function trackedFiles(): string[] {
	try {
		const git = Bun.spawnSync({
			// --others: a new script is exactly what this guard has to catch, and
			// it is untracked until it is committed.
			cmd: [
				"git",
				"ls-files",
				"-z",
				"--cached",
				"--others",
				"--exclude-standard",
			],
			cwd: ROOT,
			stdout: "pipe",
			stderr: "ignore",
		});
		if (git.exitCode === 0 && git.stdout.length > 0) {
			return git.stdout.toString().split("\0").filter(Boolean);
		}
	} catch {}
	return walk(ROOT);
}

function main(): void {
	const violations: Violation[] = [];
	let checked = 0;

	for (const file of trackedFiles()) {
		if (file === SELF) continue;
		const path = join(ROOT, file);
		if (basename(file) === "package.json") {
			const pkg = JSON.parse(readFileSync(path, "utf8")) as {
				scripts?: Record<string, string>;
			};
			checked++;
			violations.push(...scriptViolations(file, pkg.scripts ?? {}));
		} else if (/^scripts\/.*\.ts$/.test(file) && !file.endsWith(".test.ts")) {
			checked++;
			violations.push(...tsViolations(file, readFileSync(path, "utf8")));
		}
	}

	const report = buildReport(violations, checked);
	if (process.argv.includes("--json")) {
		console.log(JSON.stringify(report, null, 2));
	} else if (report.ok) {
		console.log(`Windows readiness: ${checked} files checked, no problems.`);
	} else {
		for (const violation of report.violations)
			console.error(
				`${violation.file}: ${violation.key} -> ${violation.value} (${violation.reason})`,
			);
		console.error(
			`${report.violations.length} Windows-readiness problem${report.violations.length === 1 ? "" : "s"} in ${checked} files.`,
		);
	}

	process.exit(report.ok ? 0 : 1);
}

if (import.meta.main) main();
