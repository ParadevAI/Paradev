/**
 * Builds a standalone Superset CLI distribution tarball.
 *
 * Bundle layout (extracts into ~/superset/):
 *   bin/superset                 — Bun-compiled CLI binary; released installers and `update` check this path
 *   bin/paradev                  — Symlink to bin/superset; the name help and docs show
 *   bin/superset-host            — Shell wrapper to run the host-service
 *   lib/node                     — Standalone Node.js runtime
 *   lib/host-service.js          — Bundled host-service entry
 *   lib/agent-templates/         — Agent-setup templates (+ plugin/ = repo Claude plugin)
 *   lib/chat-migrations/         — chat.db Drizzle migrations
 *   lib/node_modules/            — Full native addon packages (JS wrappers + bindings)
 *     better-sqlite3/
 *     node-pty/
 *     @parcel/watcher/
 *     @parcel/watcher-<target>/
 *   share/migrations/            — Drizzle migration SQL files
 *
 * Usage:
 *   bun run scripts/build-dist.ts --target=darwin-arm64
 *   bun run scripts/build-dist.ts --target=darwin-x64
 *   bun run scripts/build-dist.ts --target=linux-x64
 */
import { spawn } from "node:child_process";
import {
	chmodSync,
	cpSync,
	existsSync,
	mkdirSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { ACP_HARNESSES } from "@superset/host-service/acp-catalogue";
import { copyPackagesWithDeps } from "./copy-runtime-packages";
import { linkBinAliases } from "./link-bin-aliases";

type Target = "darwin-arm64" | "darwin-x64" | "linux-x64" | "linux-arm64";

const VALID_TARGETS: Target[] = [
	"darwin-arm64",
	"darwin-x64",
	"linux-x64",
	"linux-arm64",
];
const NODE_VERSION = "22.23.4";

/**
 * Runtime packages that must be shipped alongside the bundled host-service
 * because they contain native bindings or are loaded through filesystem-based
 * dynamic resolution that Bun cannot inline.
 */
const RUNTIME_PACKAGES = [
	"better-sqlite3",
	"node-pty",
	"@parcel/watcher",
	"@xterm/headless",
	...Object.values(ACP_HARNESSES).flatMap((harness) => harness.adapter ?? []),
];

/**
 * Platform-specific native bindings that live in optional dependencies
 * of their parent package and are only installed for the matching host.
 * `copyPackagesWithDeps` does not walk `optionalDependencies`, so these
 * need to be listed explicitly per target. Linux variants pin glibc
 * (gnu) — we don't ship musl builds.
 */
const TARGET_NATIVE_PACKAGES: Record<Target, string[]> = {
	"darwin-arm64": ["@parcel/watcher-darwin-arm64"],
	"darwin-x64": ["@parcel/watcher-darwin-x64"],
	"linux-x64": ["@parcel/watcher-linux-x64-glibc"],
	"linux-arm64": ["@parcel/watcher-linux-arm64-glibc"],
};

/**
 * NODE_MODULE_VERSION of the Node.js runtime we ship. Bumped alongside
 * NODE_VERSION. Used to fetch the matching better-sqlite3 prebuild from
 * GitHub releases.
 */
const NODE_ABI = "127"; // Node 22.x

function parseArgs(): { target: Target } {
	const targetArg = process.argv.find((a) => a.startsWith("--target="));
	if (!targetArg) {
		console.error("Missing required --target=<platform-arch>");
		console.error(`Valid targets: ${VALID_TARGETS.join(", ")}`);
		process.exit(1);
	}
	const target = targetArg.slice("--target=".length) as Target;
	if (!VALID_TARGETS.includes(target)) {
		console.error(`Invalid target: ${target}`);
		console.error(`Valid targets: ${VALID_TARGETS.join(", ")}`);
		process.exit(1);
	}
	return { target };
}

function targetParts(target: Target): { platform: string; arch: string } {
	const [platform, arch] = target.split("-") as [string, string];
	return { platform, arch };
}

function nodeArchiveName(target: Target): string {
	const { platform, arch } = targetParts(target);
	return `node-v${NODE_VERSION}-${platform}-${arch}`;
}

function nodeDownloadUrl(target: Target): string {
	return `https://nodejs.org/dist/v${NODE_VERSION}/${nodeArchiveName(target)}.tar.gz`;
}

async function exec(cmd: string, args: string[], cwd?: string): Promise<void> {
	return new Promise((res, rej) => {
		const child = spawn(cmd, args, {
			cwd,
			stdio: "inherit",
		});
		child.on("exit", (code) => {
			if (code === 0) res();
			else rej(new Error(`${cmd} ${args.join(" ")} exited with ${code}`));
		});
		child.on("error", rej);
	});
}

/**
 * curl wrapper that retries on network/HTTP flake (GitHub Releases 5xx,
 * connection resets, etc). Writes atomically: download to a .partial
 * sibling first, then rename — so a previous half-written file can't be
 * mistaken for a cache hit on the next run. `--retry-all-errors` covers
 * 5xx as well as transport errors; without it curl only retries a small
 * subset by default.
 */
async function curlDownload(url: string, destPath: string): Promise<void> {
	const partial = `${destPath}.partial`;
	rmSync(partial, { force: true });
	await exec("curl", [
		"-fsSL",
		"--retry",
		"6",
		"--retry-delay",
		"2",
		"--retry-all-errors",
		"--connect-timeout",
		"15",
		"--max-time",
		"180",
		"-o",
		partial,
		url,
	]);
	renameSync(partial, destPath);
}

async function downloadAndExtractNode(
	target: Target,
	destDir: string,
): Promise<string> {
	const cacheDir = join(homedir(), ".paradev-build-cache");
	if (!existsSync(cacheDir)) mkdirSync(cacheDir, { recursive: true });

	const archiveName = nodeArchiveName(target);
	const archivePath = join(cacheDir, `${archiveName}.tar.gz`);
	const extractedPath = join(cacheDir, archiveName);

	if (!existsSync(archivePath)) {
		console.log(`[build-dist] downloading ${nodeDownloadUrl(target)}`);
		await curlDownload(nodeDownloadUrl(target), archivePath);
	}

	if (!existsSync(extractedPath)) {
		console.log(`[build-dist] extracting Node.js for ${target}`);
		await exec("tar", ["-xzf", archivePath, "-C", cacheDir]);
	}

	const sourceBinary = join(extractedPath, "bin", "node");
	const destBinary = join(destDir, "node");
	cpSync(sourceBinary, destBinary);
	chmodSync(destBinary, 0o755);
	return destBinary;
}

function copyRuntimePackages(libDir: string, target: Target): void {
	const repoRoot = resolve(import.meta.dir, "../../..");
	const destModules = join(libDir, "node_modules");
	mkdirSync(destModules, { recursive: true });
	const packages = [...RUNTIME_PACKAGES, ...TARGET_NATIVE_PACKAGES[target]];
	console.log(`[build-dist]   copying ${packages.join(", ")} (+ deps)`);
	copyPackagesWithDeps(
		packages,
		join(repoRoot, "packages", "host-service"),
		repoRoot,
		destModules,
	);
}

/**
 * Native addons need to be built against the bundled Node runtime's ABI,
 * not Electron's. Two cases:
 *
 * - On macOS, desktop's `install:deps` runs electron-rebuild during root
 *   `bun install` and clobbers the hoisted `build/Release/*.node` files
 *   with Electron-ABI builds. So we always overwrite better-sqlite3's
 *   binary with a fetched Node-ABI prebuild, and for node-pty we delete
 *   `build/Release/` so the `bindings` loader falls through to its
 *   bundled `prebuilds/<target>/pty.node`.
 * - On Linux, node-pty ships no prebuilds, so we ALWAYS need a freshly
 *   compiled `build/Release/pty.node` against the bundled Node runtime
 *   (CI does this via `npm rebuild` after `bun install --ignore-scripts`).
 *   Keep `build/Release/`.
 */
async function fixNativeBinariesForNode(
	libDir: string,
	target: Target,
): Promise<void> {
	const destModules = join(libDir, "node_modules");

	const bsqDest = join(destModules, "better-sqlite3", "build", "Release");
	const bsqVersion = JSON.parse(
		readFileSync(join(destModules, "better-sqlite3", "package.json"), "utf-8"),
	).version as string;
	const bsqUrl =
		`https://github.com/WiseLibs/better-sqlite3/releases/download/` +
		`v${bsqVersion}/better-sqlite3-v${bsqVersion}-node-v${NODE_ABI}-${target}.tar.gz`;
	const cacheDir = join(homedir(), ".paradev-build-cache");
	if (!existsSync(cacheDir)) mkdirSync(cacheDir, { recursive: true });
	const cachedTarball = join(
		cacheDir,
		`better-sqlite3-v${bsqVersion}-node-v${NODE_ABI}-${target}.tar.gz`,
	);
	if (!existsSync(cachedTarball)) {
		console.log(`[build-dist] fetching Node-ABI better-sqlite3: ${bsqUrl}`);
		await curlDownload(bsqUrl, cachedTarball);
	} else {
		console.log(`[build-dist] using cached better-sqlite3: ${cachedTarball}`);
	}
	const tmp = join(cacheDir, `bsq-${target}`);
	rmSync(tmp, { recursive: true, force: true });
	mkdirSync(tmp, { recursive: true });
	await exec("tar", ["-xzf", cachedTarball, "-C", tmp]);
	rmSync(bsqDest, { recursive: true, force: true });
	mkdirSync(bsqDest, { recursive: true });
	cpSync(
		join(tmp, "build", "Release", "better_sqlite3.node"),
		join(bsqDest, "better_sqlite3.node"),
	);

	const { platform } = targetParts(target);
	const nodePtyBuild = join(destModules, "node-pty", "build");
	if (platform === "darwin" && existsSync(nodePtyBuild)) {
		console.log(
			"[build-dist] removing node-pty build/ so bindings falls back to prebuilds/",
		);
		rmSync(nodePtyBuild, { recursive: true, force: true });
	}

	// node-pty's `prebuilds/darwin-{arch}/spawn-helper` ships from npm with
	// mode 0644. node-pty posix_spawnp's it as the actual fork helper at
	// terminal-open time — without +x the kernel returns EACCES and the
	// failure surfaces only as the cryptic "posix_spawnp failed" with no
	// errno. The normal install path runs `npm rebuild` which fixes the
	// mode; we ship raw prebuilds so we have to fix it ourselves.
	if (platform === "darwin") {
		const { arch } = targetParts(target);
		const spawnHelper = join(
			destModules,
			"node-pty",
			"prebuilds",
			`darwin-${arch}`,
			"spawn-helper",
		);
		if (existsSync(spawnHelper)) {
			console.log(`[build-dist] chmod +x ${spawnHelper}`);
			chmodSync(spawnHelper, 0o755);
		}
	}
}

async function buildCli(target: Target, outputPath: string): Promise<void> {
	const cliDir = resolve(import.meta.dir, "..");
	await exec(
		"bunx",
		[
			"cli-framework",
			"build",
			`--target=bun-${target}`,
			`--outfile=${outputPath}`,
		],
		cliDir,
	);
}

async function buildHostService(): Promise<string> {
	const hostServiceDir = resolve(import.meta.dir, "../../host-service");
	await exec("bun", ["run", "build:host"], hostServiceDir);
	return join(hostServiceDir, "dist", "host-service.js");
}

async function buildPtyDaemon(): Promise<string> {
	const ptyDaemonDir = resolve(import.meta.dir, "../../pty-daemon");
	await exec("bun", ["run", "build:daemon"], ptyDaemonDir);
	return join(ptyDaemonDir, "dist", "pty-daemon.js");
}

function writeHostWrapper(binDir: string): void {
	const wrapper = `#!/bin/sh
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
export NODE_PATH="$SCRIPT_DIR/../lib/node_modules"
exec "$SCRIPT_DIR/../lib/node" "$SCRIPT_DIR/../lib/host-service.js" "$@"
`;
	const wrapperPath = join(binDir, "superset-host");
	writeFileSync(wrapperPath, wrapper, { mode: 0o755 });
	chmodSync(wrapperPath, 0o755);
}

async function main(): Promise<void> {
	const { target } = parseArgs();
	const cliDir = resolve(import.meta.dir, "..");
	const stagingRoot = join(cliDir, "dist", `superset-${target}`);

	if (existsSync(stagingRoot)) rmSync(stagingRoot, { recursive: true });
	mkdirSync(join(stagingRoot, "bin"), { recursive: true });
	mkdirSync(join(stagingRoot, "lib"), { recursive: true });
	mkdirSync(join(stagingRoot, "share"), { recursive: true });

	console.log(`[build-dist] target: ${target}`);
	console.log(`[build-dist] staging: ${stagingRoot}`);

	console.log("[build-dist] building CLI binary");
	await buildCli(target, join(stagingRoot, "bin", "superset"));
	linkBinAliases(join(stagingRoot, "bin"));

	console.log("[build-dist] building host-service bundle");
	const hostServiceBundle = await buildHostService();
	cpSync(hostServiceBundle, join(stagingRoot, "lib", "host-service.js"));

	// host-worker.js ships side-by-side too: the worker pool resolves it
	// next to host-service.js (falling back to inline execution if absent).
	cpSync(
		join(dirname(hostServiceBundle), "host-worker.js"),
		join(stagingRoot, "lib", "host-worker.js"),
	);

	// pty-daemon ships side-by-side with host-service.js. The host-service
	// resolves the script path via `resolveSupervisorScriptPath()` which
	// looks for `pty-daemon.js` next to itself first; without this copy the
	// supervisor falls back to the workspace path and bricks at spawn time.
	console.log("[build-dist] building pty-daemon bundle");
	const ptyDaemonBundle = await buildPtyDaemon();
	cpSync(ptyDaemonBundle, join(stagingRoot, "lib", "pty-daemon.js"));

	console.log("[build-dist] fetching Node.js");
	await downloadAndExtractNode(target, join(stagingRoot, "lib"));

	console.log("[build-dist] copying runtime packages");
	copyRuntimePackages(join(stagingRoot, "lib"), target);

	console.log("[build-dist] fixing native binaries for Node runtime");
	await fixNativeBinariesForNode(join(stagingRoot, "lib"), target);

	console.log("[build-dist] copying migrations");
	const migrationsSrc = resolve(import.meta.dir, "../../host-service/drizzle");
	cpSync(migrationsSrc, join(stagingRoot, "share", "migrations"), {
		recursive: true,
	});

	cpSync(
		join(dirname(hostServiceBundle), "chat-migrations"),
		join(stagingRoot, "lib", "chat-migrations"),
		{ recursive: true },
	);

	// Agent-setup templates ship side-by-side with host-service.js (resolved
	// by resolveAgentTemplatesDir in host-service) so headless hosts can
	// provision notify hooks, wrappers, and shell bootstrap at startup. The
	// repo's Claude Code plugin overlays at templates/plugin, mirroring the
	// desktop's copy step in apps/desktop/vite/helpers.ts.
	console.log("[build-dist] copying agent-setup templates");
	const agentTemplatesDest = join(stagingRoot, "lib", "agent-templates");
	cpSync(
		resolve(import.meta.dir, "../../agent-setup/templates"),
		agentTemplatesDest,
		{ recursive: true },
	);
	cpSync(
		resolve(import.meta.dir, "../../../plugins/paradev"),
		join(agentTemplatesDest, "plugin"),
		{ recursive: true },
	);

	console.log("[build-dist] writing host wrapper");
	writeHostWrapper(join(stagingRoot, "bin"));

	const tarball = join(cliDir, "dist", `superset-${target}.tar.gz`);
	console.log(`[build-dist] creating ${tarball}`);
	// Tar from inside the staging dir so contents extract directly to the
	// install target (no top-level superset-<target>/ wrapper).
	await exec("tar", ["-czf", tarball, "-C", stagingRoot, "."]);

	console.log(`[build-dist] done: ${tarball}`);
}

await main();
