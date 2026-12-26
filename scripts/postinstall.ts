#!/usr/bin/env bun
/**
 * Cross-platform `postinstall`. This replaced `scripts/postinstall.sh`, which
 * needed bash: on Windows `bun install` failed here before it installed
 * anything. Every step is a Bun spawn, so both platforms run the same code;
 * the one step that needs a native toolchain is skipped on Windows.
 */
import { resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "..");

/** `electron-builder install-app-deps` can trigger nested installs that re-run this. */
if (process.env.SUPERSET_POSTINSTALL_RUNNING) process.exit(0);
process.env.SUPERSET_POSTINSTALL_RUNNING = "1";

function run(
	argv: string[],
	env: Record<string, string | undefined> = {},
): Promise<number> {
	return Bun.spawn(argv, {
		cwd: ROOT,
		stdio: ["inherit", "inherit", "inherit"],
		env: { ...process.env, ...env },
	}).exited;
}

async function runOrFail(
	argv: string[],
	env: Record<string, string | undefined> = {},
): Promise<void> {
	const code = await run(argv, env);
	if (code !== 0) process.exit(code);
}

// Workspace validation. `sherif` is a bin shim, and Bun cannot execute a .cmd
// on Windows, so go through `bun x`, which resolves node_modules/.bin itself.
await runOrFail([process.execPath, "x", "sherif"]);

// Materialize the compiled Lingui catalogs. They are generated, not
// committed, and turbo builds them for any task that goes through the graph —
// but a direct `bun run --filter=<pkg> typecheck` bypasses turbo, so a fresh
// clone would hit "Cannot find module '../locales/en/messages'". Non-fatal: a
// missing translation must fail a real build, not an install.
if (
	(await run([process.execPath, "run", "--filter=@superset/i18n", "build"])) !==
	0
) {
	console.error(
		"postinstall: lingui compile failed; run 'bun run check:i18n' for details",
	);
}

// CI runs multiple Bun install jobs that do not need desktop native rebuilds.
// Running electron-builder here can trigger nested Bun installs while the main
// install is still materializing packages, which has been flaky with native deps.
if (process.env.CI) process.exit(0);

// Electron 43+ no longer downloads its binary in a postinstall script. The dev
// scripts (patch-dev-protocol, clean-launch-services) and the host-service e2e
// runner expect node_modules/electron/dist to exist, so fetch it here.
await runOrFail([
	process.execPath,
	"run",
	"--filter=@superset/desktop",
	"install:electron",
]);

const buildEnv: Record<string, string | undefined> = {};
// Electron 44's V8 headers need a newer compiler than Debian bookworm's
// default gcc 12 and clang 14, so cloud sandboxes build with clang-16.
if (
	!process.env.CC &&
	process.platform === "linux" &&
	Bun.which("clang++-16")
) {
	buildEnv.CC = "clang-16";
	buildEnv.CXX = "clang++-16";
}

// `install-app-deps` rebuilds better-sqlite3, node-pty, and @parcel/watcher
// against Electron's ABI. That needs MSVC on Windows; most contributors only
// run the web/api surface, so make it opt-in there.
if (
	process.platform === "win32" &&
	!process.env.SUPERSET_FORCE_NATIVE_REBUILD
) {
	console.log(
		"postinstall: skipping native module rebuild (needs VS C++ Build Tools); set SUPERSET_FORCE_NATIVE_REBUILD=1 to run it.",
	);
	process.exit(0);
}

await runOrFail(
	[process.execPath, "run", "--filter=@superset/desktop", "install:deps"],
	buildEnv,
);
