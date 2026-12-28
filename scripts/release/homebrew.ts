import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const FORMULAE = { paradev: "Paradev", superset: "Superset" } as const;
export type FormulaName = keyof typeof FORMULAE;

const TARGETS = [
	"darwin-arm64",
	"darwin-x64",
	"linux-x64",
	"linux-arm64",
] as const;
export type Target = (typeof TARGETS)[number];
export type Checksums = Record<Target, string>;

const TAP = "paradevai/tap";
const VERSION_PATTERN = /^[0-9]+\.[0-9]+\.[0-9]+(-[A-Za-z0-9.]+)?$/;
const SHA256_PATTERN = /^[0-9a-f]{64}$/;

export function tarballUrl(
	target: Target,
	prefix: FormulaName = "paradev",
): string {
	return `https://github.com/paradevai/paradev/releases/download/cli-v#{version}/${prefix}-${target}.tar.gz`;
}

export function renderFormula(
	name: FormulaName,
	version: string,
	checksums: Checksums,
	prefix: FormulaName = "paradev",
): string {
	if (!VERSION_PATTERN.test(version)) {
		throw new Error(`Invalid version: ${version}`);
	}
	for (const target of TARGETS) {
		if (!SHA256_PATTERN.test(checksums[target] ?? "")) {
			throw new Error(`Invalid sha256 for ${target}: ${checksums[target]}`);
		}
	}
	const source = (target: Target) =>
		`      url "${tarballUrl(target, prefix)}"\n      sha256 "${checksums[target]}"`;
	const others = (Object.keys(FORMULAE) as FormulaName[]).filter(
		(other) => other !== name,
	);
	const conflicts = others
		.map(
			(other) =>
				`  conflicts_with "${TAP}/${other}", because: "both install the \`superset\` and \`paradev\` commands"\n`,
		)
		.join("");

	return `class ${FORMULAE[name]} < Formula
  desc "CLI and host-service for Paradev"
  homepage "https://paradev.com"
  version "${version}"
  license "MIT"

  on_macos do
    on_arm do
${source("darwin-arm64")}
    end
    on_intel do
${source("darwin-x64")}
    end
  end

  on_linux do
    on_intel do
${source("linux-x64")}
    end
    on_arm do
${source("linux-arm64")}
    end
  end

${conflicts}
  def install
    libexec.install Dir["*"]
    bin.install_symlink libexec/"bin/superset"
    bin.install_symlink libexec/"bin/superset-host"
    bin.install_symlink libexec/"bin/superset" => "paradev"
  end

  test do
    assert_match version.to_s, shell_output("#{bin}/superset --version")
    assert_match version.to_s, shell_output("#{bin}/paradev --version")
  end
end
`;
}

export function writeTap(
	tapDir: string,
	version: string,
	checksums: Checksums,
	prefix: FormulaName = "paradev",
): void {
	const formulaDir = join(tapDir, "Formula");
	mkdirSync(formulaDir, { recursive: true });
	for (const name of Object.keys(FORMULAE) as FormulaName[]) {
		writeFileSync(
			join(formulaDir, `${name}.rb`),
			renderFormula(name, version, checksums, prefix),
		);
	}
}

function checksumsFromEnv(env: NodeJS.ProcessEnv): Checksums {
	const entries = TARGETS.map((target) => {
		const key = `${target.replace("-", "_").toUpperCase()}_SHA`;
		const value = env[key];
		if (!value) throw new Error(`Missing ${key}`);
		return [target, value] as const;
	});
	return Object.fromEntries(entries) as Checksums;
}

if (import.meta.main) {
	const [tapDir, version, prefix = "paradev"] = process.argv.slice(2);
	if (prefix !== "paradev" && prefix !== "superset")
		throw new Error("Invalid archive prefix");
	if (!tapDir || !version) {
		console.error(
			"Usage: bun scripts/release/homebrew.ts <tap-dir> <version>  (reads DARWIN_ARM64_SHA, DARWIN_X64_SHA, LINUX_X64_SHA, LINUX_ARM64_SHA)",
		);
		process.exit(1);
	}
	writeTap(tapDir, version, checksumsFromEnv(process.env), prefix);
}
