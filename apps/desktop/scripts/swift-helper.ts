import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, statSync } from "node:fs";
import { dirname } from "node:path";

const TARGET_PLATFORM = process.env.TARGET_PLATFORM ?? process.platform;
const TARGET_ARCH = process.env.TARGET_ARCH ?? process.arch;
const MINIMUM_MACOS = "12.0";
const SWIFT_ARCHS: Record<string, string> = { arm64: "arm64", x64: "x86_64" };

interface SwiftHelper {
	label: string;
	source: string;
	/** Embedded in the binary, for a helper that macOS treats as its own app. */
	infoPlist?: string;
	outfile: string;
	/** The build script, so that an edit to it rebuilds the helper. */
	buildScript: string;
}

/** Outside CI a failed build is a warning: the app works without the helper. */
export function buildSwiftHelper(helper: SwiftHelper): void {
	const { label, source, infoPlist, outfile } = helper;
	if (TARGET_PLATFORM !== "darwin") {
		console.log(`[${label}] skipped: macOS only`);
		return;
	}
	const arch = SWIFT_ARCHS[TARGET_ARCH];
	if (!arch) throw new Error(`[${label}] unsupported arch ${TARGET_ARCH}`);
	if (isUpToDate(helper)) {
		console.log(`[${label}] up to date`);
		return;
	}
	mkdirSync(dirname(outfile), { recursive: true });
	const embedInfoPlist = infoPlist
		? ["-sectcreate", "__TEXT", "__info_plist", infoPlist].flatMap((value) => [
				"-Xlinker",
				value,
			])
		: [];
	const result = spawnSync(
		"xcrun",
		[
			"swiftc",
			"-O",
			"-target",
			`${arch}-apple-macos${MINIMUM_MACOS}`,
			source,
			...embedInfoPlist,
			"-o",
			outfile,
		],
		{ stdio: "inherit" },
	);
	if (result.status === 0) {
		console.log(`[${label}] built ${outfile}`);
		return;
	}
	const reason = result.error?.message ?? `swiftc exited with ${result.status}`;
	if (process.env.CI) throw new Error(`[${label}] ${reason}`);
	console.warn(`[${label}] skipped: ${reason}`);
}

// A release build sets TARGET_ARCH, and the output may be for another arch.
function isUpToDate({
	source,
	infoPlist,
	outfile,
	buildScript,
}: SwiftHelper): boolean {
	if (process.env.CI || process.env.TARGET_ARCH || !existsSync(outfile))
		return false;
	const built = statSync(outfile).mtimeMs;
	return [source, infoPlist, buildScript, import.meta.filename]
		.filter((input) => input !== undefined)
		.every((input) => statSync(input).mtimeMs < built);
}
