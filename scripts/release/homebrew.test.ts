import { describe, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Checksums, renderFormula, writeTap } from "./homebrew.ts";

const checksums: Checksums = {
	"darwin-arm64": "a".repeat(64),
	"darwin-x64": "b".repeat(64),
	"linux-x64": "c".repeat(64),
	"linux-arm64": "d".repeat(64),
};

const cases = [
	{ name: "paradev", className: "Paradev", other: "superset" },
	{ name: "superset", className: "Superset", other: "paradev" },
] as const;

describe.each(cases)("renderFormula($name)", ({ name, className, other }) => {
	const formula = renderFormula(name, "2.1.0", checksums);

	test("declares the class at the release version", () => {
		expect(formula).toStartWith(`class ${className} < Formula\n`);
		expect(formula).toContain('  version "2.1.0"\n');
	});

	test("pairs each tarball url with its checksum", () => {
		for (const [target, sha] of Object.entries(checksums)) {
			expect(formula).toContain(
				`url "https://github.com/paradevai/paradev/releases/download/cli-v#{version}/paradev-${target}.tar.gz"\n      sha256 "${sha}"`,
			);
		}
	});

	test("links superset, superset-host and paradev", () => {
		expect(formula).toContain('bin.install_symlink libexec/"bin/superset"\n');
		expect(formula).toContain(
			'bin.install_symlink libexec/"bin/superset-host"\n',
		);
		expect(formula).toContain(
			'bin.install_symlink libexec/"bin/superset" => "paradev"\n',
		);
	});

	test("conflicts with the other formula", () => {
		expect(formula).toContain(`conflicts_with "paradevai/tap/${other}"`);
	});
});

test("renderFormula rejects a bad version or checksum", () => {
	expect(() => renderFormula("paradev", "2.1.0; rm -rf /", checksums)).toThrow(
		"Invalid version",
	);
	expect(() =>
		renderFormula("paradev", "2.1.0", { ...checksums, "linux-x64": "nope" }),
	).toThrow("Invalid sha256 for linux-x64");
});

test("writeTap writes both formulae from the same release", () => {
	const tap = mkdtempSync(join(tmpdir(), "homebrew-tap-"));
	try {
		writeTap(tap, "2.1.0", checksums);

		expect(readdirSync(join(tap, "Formula")).sort()).toEqual([
			"paradev.rb",
			"superset.rb",
		]);
		for (const { name } of cases) {
			expect(readFileSync(join(tap, "Formula", `${name}.rb`), "utf8")).toBe(
				renderFormula(name, "2.1.0", checksums),
			);
		}
	} finally {
		rmSync(tap, { recursive: true, force: true });
	}
});

test("a historical re-bump uses the original archive names", () => {
	expect(renderFormula("paradev", "2.0.24", checksums, "superset")).toContain(
		"/superset-linux-arm64.tar.gz",
	);
});
