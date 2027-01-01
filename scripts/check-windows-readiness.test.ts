import { describe, expect, test } from "bun:test";
import {
	buildReport,
	scriptViolations,
	tsViolations,
} from "./check-windows-readiness.ts";

describe("scriptViolations", () => {
	test("flags POSIX shells and .sh invocations", () => {
		const violations = scriptViolations("package.json", {
			lint: "./scripts/lint.sh",
			build: "sh -c 'bun run build'",
			postinstall: "/bin/sh scripts/postinstall.sh",
			dev: "turbo run dev",
		});

		expect(violations).toEqual([
			{
				file: "package.json",
				key: "scripts.lint",
				value: "./scripts/lint.sh",
				reason: "runs ./scripts/*.sh directly",
			},
			{
				file: "package.json",
				key: "scripts.build",
				value: "sh -c 'bun run build'",
				reason: "spawns a POSIX shell (sh -c or /bin/sh)",
			},
			{
				file: "package.json",
				key: "scripts.postinstall",
				value: "/bin/sh scripts/postinstall.sh",
				reason: "spawns a POSIX shell (sh -c or /bin/sh)",
			},
		]);
	});

	test("passes clean scripts", () => {
		expect(
			scriptViolations("package.json", {
				dev: "turbo run dev",
				check: "bun scripts/check-windows-readiness.ts",
				format: "bunx @biomejs/biome@2.4.2 format --write .",
			}),
		).toEqual([]);
	});
});

describe("tsViolations", () => {
	test("flags hardcoded wrappers with line numbers", () => {
		const source = [
			"const greeting = 'hello';",
			'const shell = "/bin/sh";',
			"await Bun.$`exec bun run build`;",
		].join("\n");

		expect(tsViolations("scripts/example.ts", source)).toEqual([
			{
				file: "scripts/example.ts",
				key: "line 2",
				value: 'const shell = "/bin/sh";',
				reason: "POSIX shell wrapper",
			},
			{
				file: "scripts/example.ts",
				key: "line 3",
				value: "await Bun.$`exec bun run build`;",
				reason: "POSIX shell wrapper",
			},
		]);
	});

	test("passes source without wrappers", () => {
		expect(
			tsViolations("scripts/example.ts", "const exec = (cmd: string) => cmd;"),
		).toEqual([]);
	});
});

describe("buildReport", () => {
	test("json mode shape", () => {
		const report = buildReport(
			scriptViolations("package.json", { lint: "./scripts/lint.sh" }),
			2,
		);

		expect(JSON.parse(JSON.stringify(report))).toEqual({
			ok: false,
			checked: 2,
			violations: [
				{
					file: "package.json",
					key: "scripts.lint",
					value: "./scripts/lint.sh",
					reason: "runs ./scripts/*.sh directly",
				},
			],
		});
	});

	test("a clean report is ok", () => {
		expect(buildReport([], 5)).toEqual({
			ok: true,
			checked: 5,
			violations: [],
		});
	});
});
