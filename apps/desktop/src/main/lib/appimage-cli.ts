import fs from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { app } from "electron";

type Tool = "superset" | "pdev";

async function bundleVersion(
	tool: Tool,
	source: string,
	size: number,
	mtimeMs: number,
) {
	if (tool === "pdev") {
		const origin = await fs
			.readFile(join(dirname(source), ".bundled-from"), "utf8")
			.catch(() => null);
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

async function pruneBuilds(root: string, keep: string | null) {
	const current = await fs.readlink(join(root, "current"));
	for (const name of await fs.readdir(root)) {
		if (
			name === current ||
			name === keep ||
			!/^build-[a-zA-Z0-9]{6}$/.test(name)
		)
			continue;
		const dir = join(root, name);
		// A different desktop instance may still be staging its own build.
		if (Date.now() - (await fs.lstat(dir)).mtimeMs < 60 * 60 * 1000) continue;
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
	const current = join(root, "current");
	const executable = join(current, tool);
	const input = await fs.stat(source);
	if (!input.isFile())
		throw new Error(`Expected a bundled executable at ${source}`);
	const version = await bundleVersion(tool, source, input.size, input.mtimeMs);
	const previous = await fs.readlink(current).catch(() => null);
	if (previous) {
		const installed = await fs.lstat(executable).catch(() => null);
		if (
			installed?.isFile() &&
			installed.size === input.size &&
			(installed.mode & 0o100) !== 0 &&
			(await fs
				.readFile(join(current, ".version"), "utf8")
				.catch(() => null)) === version &&
			(tool !== "pdev" || (await hasRuntime(source, current)))
		) {
			return executable;
		}
	}

	await fs.mkdir(root, { recursive: true, mode: 0o700 });
	const next = await fs.mkdtemp(join(root, "build-"));
	try {
		if (tool === "pdev") {
			await fs.cp(dirname(source), next, {
				recursive: true,
				dereference: true,
			});
		} else {
			await fs.copyFile(source, join(next, tool));
		}
		await fs.chmod(join(next, tool), 0o755);
		await fs.writeFile(join(next, ".version"), version);
		const link = join(next, ".current");
		await fs.symlink(basename(next), link);
		await fs.rename(link, current);
	} catch (error) {
		await fs.rm(next, { recursive: true, force: true });
		throw error;
	}

	// A running pdev can still load native modules and prompts from the previous build.
	await pruneBuilds(root, tool === "pdev" ? previous : null).catch((error) =>
		console.warn("[bundled-cli] Failed to remove old builds:", error),
	);
	return executable;
}
