import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";

const TARGET_PLATFORM = process.env.TARGET_PLATFORM ?? process.platform;
const TARGET_ARCH = process.env.TARGET_ARCH ?? process.arch;
const MINIMUM_MACOS = "12.0";
const CLANG_ARCHS: Record<string, string> = { arm64: "arm64", x64: "x86_64" };

const desktopDir = resolve(import.meta.dirname, "..");
const source = resolve(
	desktopDir,
	"native/notification-settings/notification_settings.m",
);
const headers = resolve(desktopDir, "node_modules/node-api-headers/include");
const outfile = resolve(
	desktopDir,
	"dist/resources/bin/paradev-notification-settings.node",
);

function main() {
	if (TARGET_PLATFORM !== "darwin") {
		console.log("[notification-settings] skipped: macOS only");
		return;
	}
	const arch = CLANG_ARCHS[TARGET_ARCH];
	if (!arch) {
		throw new Error(`[notification-settings] unsupported arch ${TARGET_ARCH}`);
	}
	if (isUpToDate()) {
		console.log("[notification-settings] up to date");
		return;
	}
	mkdirSync(dirname(outfile), { recursive: true });
	const result = spawnSync(
		"xcrun",
		[
			"clang",
			"-O2",
			"-fobjc-arc",
			"-bundle",
			// Electron provides the Node-API symbols when it loads the module.
			"-undefined",
			"dynamic_lookup",
			"-target",
			`${arch}-apple-macos${MINIMUM_MACOS}`,
			"-DNODE_GYP_MODULE_NAME=notification_settings",
			"-I",
			headers,
			"-framework",
			"Foundation",
			"-framework",
			"UserNotifications",
			source,
			"-o",
			outfile,
		],
		{ stdio: "inherit" },
	);
	if (result.status === 0) {
		console.log(`[notification-settings] built ${outfile}`);
		return;
	}
	const reason = result.error?.message ?? `clang exited with ${result.status}`;
	// Without the module, the app plays the notification sound itself.
	if (process.env.CI) throw new Error(`[notification-settings] ${reason}`);
	console.warn(`[notification-settings] skipped: ${reason}`);
}

// A release build sets TARGET_ARCH, and the output may be for another arch.
function isUpToDate(): boolean {
	if (process.env.CI || process.env.TARGET_ARCH || !existsSync(outfile))
		return false;
	const built = statSync(outfile).mtimeMs;
	return [source, import.meta.filename].every(
		(input) => statSync(input).mtimeMs < built,
	);
}

main();
