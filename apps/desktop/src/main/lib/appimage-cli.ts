import fs from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { app } from "electron";
import { lock } from "proper-lockfile";

type Tool = "superset" | "pdev";
const BUILD_NAME = /^build-[a-zA-Z0-9]{6}$/;
const STAGING_GRACE_MS = 60 * 60 * 1000;

function missing(error: NodeJS.ErrnoException) {
	if (error.code === "ENOENT") return null;
	throw error;
}

async function bundleVersion(
	tool: Tool,
	source: string,
	size: number,
	mtimeMs: number,
) {
	if (tool === "pdev") {
		const origin = await fs
			.readFile(join(dirname(source), ".bundled-from"), "utf8")
			.catch(missing);
		if (origin?.includes(" sha256:")) return origin;
	}
	return [app.getVersion(), process.arch, size, mtimeMs].join(":");
}

async function hasRuntime(source: string, current: string) {
	const [bundled, installed] = await Promise.all([
		fs.readdir(dirname(source), { recursive: true }),
		fs.readdir(current, { recursive: true }),
	]);
	const files = new Set(installed);
	return bundled.every((file) => files.has(file));
}

async function canPrune(dir: string) {
	const cutoff = Date.now() - STAGING_GRACE_MS;
	const info = await fs.lstat(dir);
	if (!info.isDirectory() || info.mtimeMs >= cutoff) return false;
	// Until .version is written, another desktop can still be copying nested files.
	if (await fs.lstat(join(dir, ".version")).catch(missing)) return true;
	for (const file of await fs.readdir(dir, { recursive: true })) {
		if ((await fs.lstat(join(dir, file))).mtimeMs >= cutoff) return false;
	}
	return true;
}

async function pruneBuilds(root: string, tool: Tool, signal: AbortSignal) {
	const current = await fs.readlink(join(root, "current"));
	if (!BUILD_NAME.test(current)) return;
	const keep =
		tool === "pdev"
			? await fs.readFile(join(root, current, ".previous"), "utf8")
			: null;
	for (const name of await fs.readdir(root)) {
		if (name === current || name === keep || !BUILD_NAME.test(name)) continue;
		const dir = join(root, name);
		if (!(await canPrune(dir).catch(missing))) continue;
		signal.throwIfAborted();
		await fs.rm(dir, { recursive: true, force: true });
	}
}

// An AppImage mount lasts only as long as the desktop. Host agents can outlive it.
export async function persistAppImageTool(
	binDir: string,
	tool: Tool,
	source: string,
): Promise<string> {
	const root = join(binDir, ".appimage", tool);
	await fs.mkdir(root, { recursive: true, mode: 0o700 });
	// Stable and canary have separate Electron profiles but share the app home.
	const controller = new AbortController();
	const release = await lock(root, {
		stale: 5_000,
		retries: { retries: 25, minTimeout: 25, maxTimeout: 250 },
		onCompromised: (error) => controller.abort(error),
	});
	try {
		return await installLocked(root, tool, source, controller.signal);
	} finally {
		await release().catch((error) =>
			console.warn("[bundled-cli] Failed to release install lock:", error),
		);
	}
}

async function installLocked(
	root: string,
	tool: Tool,
	source: string,
	signal: AbortSignal,
) {
	const current = join(root, "current");
	const executable = join(current, tool);
	const input = await fs.stat(source);
	if (!input.isFile())
		throw new Error(`Expected a bundled executable at ${source}`);
	const version = await bundleVersion(tool, source, input.size, input.mtimeMs);
	const target = await fs.readlink(current).catch(missing);
	const active = target && BUILD_NAME.test(target) ? join(root, target) : null;
	const sameRelease =
		active &&
		(await fs.readFile(join(active, ".version"), "utf8").catch(missing)) ===
			version;
	if (active && sameRelease) {
		const installed = await fs.lstat(join(active, tool)).catch(missing);
		if (
			installed?.isFile() &&
			installed.size === input.size &&
			(installed.mode & 0o100) !== 0 &&
			(tool !== "pdev" || (await hasRuntime(source, active)))
		) {
			return executable;
		}
	}

	const next = await fs.mkdtemp(join(root, "build-"));
	try {
		if (tool === "pdev") {
			await fs.cp(dirname(source), next, {
				recursive: true,
				dereference: true,
			});
			// A repair must keep the older release a running agent may still use.
			const previous =
				active && sameRelease
					? await fs.readFile(join(active, ".previous"), "utf8").catch(missing)
					: target;
			await fs.writeFile(
				join(next, ".previous"),
				previous && BUILD_NAME.test(previous) ? previous : "",
			);
		} else {
			await fs.copyFile(source, join(next, tool));
		}
		await fs.chmod(join(next, tool), 0o755);
		await fs.writeFile(join(next, ".version"), version);
		const link = join(next, ".current");
		await fs.symlink(basename(next), link);
		signal.throwIfAborted();
		await fs.rename(link, current);
	} catch (error) {
		await fs.rm(next, { recursive: true, force: true });
		throw error;
	}

	await pruneBuilds(root, tool, signal).catch((error) =>
		console.warn("[bundled-cli] Failed to remove old builds:", error),
	);
	return executable;
}
