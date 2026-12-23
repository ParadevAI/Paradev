import { lstat, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
	DEFAULT_MARKETPLACE,
	isOrganizationMarketplace,
} from "@superset/shared/plugins";
import {
	isPluginTreePath,
	type PluginTree,
	pluginBundleHash,
	unpackPluginBundle,
} from "@superset/shared/plugins/bundle";

/** A plugin as the owner installed it. */
export interface PluginRef {
	name: string;
	marketplace: string;
	version: string;
}

/** A plugin's files, at the version they really are, which may not be the installed one. */
export interface ReadPlugin {
	version: string;
	tree: PluginTree;
}

/** Reads a plugin's files; null when there are none for it. */
export type PluginReader = (plugin: PluginRef) => Promise<ReadPlugin | null>;

/** An organization plugin's packed bundle, as the API keeps it. */
export interface OrganizationBundle {
	version: string;
	contentHash: string;
	bundle: Uint8Array;
}

const SAFE_NAME = /^(?!\.{1,2}$)[A-Za-z0-9._-]+$/;

/** A plugin tree on disk, with the files a bundle would carry and their executable bit. */
export async function readPluginDir(dir: string): Promise<PluginTree> {
	const tree: PluginTree = { files: new Map(), executable: new Set() };
	const walk = async (relative: string) => {
		const entries = await readdir(join(dir, relative), { withFileTypes: true });
		for (const entry of entries) {
			const path = relative ? `${relative}/${entry.name}` : entry.name;
			if (entry.isDirectory()) {
				await walk(path);
				continue;
			}
			if (!entry.isFile() || !isPluginTreePath(path)) continue;
			const absolute = join(dir, path);
			tree.files.set(path, await readFile(absolute));
			if ((await lstat(absolute)).mode & 0o111) tree.executable.add(path);
		}
	};
	await walk("");
	return tree;
}

function manifestVersion(tree: PluginTree, fallback: string): string {
	try {
		const manifest = JSON.parse(
			new TextDecoder().decode(tree.files.get("plugin.json")),
		) as { version?: unknown };
		return typeof manifest.version === "string" ? manifest.version : fallback;
	} catch {
		return fallback;
	}
}

/**
 * Reads plugins the way a cloud box gets them: a first-party plugin from the tree that ships with the build, at that
 * tree's version, and an organization plugin from its stored bundle, checked against its hash.
 */
export function createPluginReader(input: {
	/** The folder of first-party plugin trees, one `<name>/plugin.json` each. */
	shippedDir: string;
	readOrganizationBundle(plugin: PluginRef): Promise<OrganizationBundle | null>;
}): PluginReader {
	return async (plugin) => {
		if (plugin.marketplace === DEFAULT_MARKETPLACE) {
			if (!SAFE_NAME.test(plugin.name)) return null;
			const dir = join(input.shippedDir, plugin.name);
			const manifest = await lstat(join(dir, "plugin.json")).catch(() => null);
			if (!manifest?.isFile()) return null;
			const tree = await readPluginDir(dir);
			return { version: manifestVersion(tree, plugin.version), tree };
		}
		if (!isOrganizationMarketplace(plugin.marketplace)) return null;
		const download = await input.readOrganizationBundle(plugin);
		if (!download) return null;
		if (pluginBundleHash(download.bundle) !== download.contentHash)
			throw new Error(
				`The ${plugin.name} plugin's bundle does not match its hash`,
			);
		return {
			version: download.version,
			tree: unpackPluginBundle(download.bundle),
		};
	};
}
