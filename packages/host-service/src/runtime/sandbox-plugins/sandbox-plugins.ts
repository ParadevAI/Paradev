import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { cp, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
	findInstalledTree,
	getBundledMarketplaceDir,
	type InstalledPluginEntry,
	pluginCachePath,
	writeInstalledPlugins,
	writePluginTree,
} from "@superset/agent-setup";
import {
	DEFAULT_MARKETPLACE,
	isOrganizationMarketplace,
	manifestHasTools,
} from "@superset/shared/plugins";
import {
	pluginBundleHash,
	unpackPluginBundle,
} from "@superset/shared/plugins/bundle";
import { sandboxPluginsSchema } from "@superset/shared/sandbox/contract";
import { caught } from "../box-log-filter";

function readManifest(file: string): unknown {
	try {
		return JSON.parse(readFileSync(file, "utf8"));
	} catch {
		return null;
	}
}

function treeVersion(dir: string, fallback: string): string {
	try {
		const manifest = JSON.parse(
			readFileSync(join(dir, "plugin.json"), "utf8"),
		) as { version?: unknown };
		return typeof manifest.version === "string" ? manifest.version : fallback;
	} catch {
		return fallback;
	}
}

/**
 * The shipped tree lives under the host runtime directory, which is
 * root-owned and which install-host reaps on upgrade, so the ledger must point
 * at the same cache a laptop uses instead.
 */
async function cacheShippedTree(
	from: string,
	marketplace: string,
	name: string,
	version: string,
): Promise<string | undefined> {
	let target: string;
	try {
		target = pluginCachePath(marketplace, name, version);
	} catch (error) {
		console.warn(
			"[sandbox] plugin has no cache path (plugin):",
			name,
			caught(error),
		);
		return undefined;
	}
	if (existsSync(join(target, "plugin.json"))) return target;
	// Staged, because cp publishes each file as it goes: a host that stops
	// mid-copy would otherwise leave a tree that looks cached forever.
	const staging = `${target}.incoming-${process.pid}`;
	try {
		mkdirSync(dirname(target), { recursive: true });
		await rm(staging, { recursive: true, force: true });
		await cp(from, staging, { recursive: true });
		try {
			await rename(staging, target);
		} catch (error) {
			if (!existsSync(join(target, "plugin.json"))) throw error;
			await rm(staging, { recursive: true, force: true });
		}
		return target;
	} catch (error) {
		await rm(staging, { recursive: true, force: true }).catch(() => {});
		console.warn(
			"[sandbox] could not cache a plugin tree (plugin):",
			name,
			caught(error),
		);
		return undefined;
	}
}

export interface OrganizationPluginBundle {
	name: string;
	marketplace: string;
	version: string;
	contentHash: string;
	bundle: string;
}

async function cacheOrganizationTree(
	name: string,
	fetchBundle: (name: string) => Promise<OrganizationPluginBundle>,
): Promise<{ version: string; installPath: string } | undefined> {
	try {
		const download = await fetchBundle(name);
		const bundle = Buffer.from(download.bundle, "base64");
		if (pluginBundleHash(bundle) !== download.contentHash) {
			throw new Error("the download does not match its hash");
		}
		const { files, executable } = unpackPluginBundle(bundle);
		return {
			version: download.version,
			installPath: writePluginTree(
				download.marketplace,
				download.name,
				download.version,
				files,
				executable,
			),
		};
	} catch (error) {
		console.warn(
			"[sandbox] could not fetch a plugin tree (plugin):",
			name,
			caught(error),
		);
		return undefined;
	}
}

/**
 * With `preferCache`, an organization plugin whose tree the drive already
 * holds is not downloaded; `servedFromCache` tells the caller to seed again
 * without it once the host is up.
 */
export async function seedSandboxPlugins(
	env: NodeJS.ProcessEnv = process.env,
	fetchOrganizationBundle?: (name: string) => Promise<OrganizationPluginBundle>,
	{ preferCache = false }: { preferCache?: boolean } = {},
): Promise<{ servedFromCache: boolean }> {
	let servedFromCache = false;
	const raw = env.SUPERSET_SANDBOX_PLUGINS;
	if (!raw) return { servedFromCache };

	let json: unknown;
	try {
		json = JSON.parse(raw);
	} catch {
		console.warn("[sandbox] SUPERSET_SANDBOX_PLUGINS is not JSON");
		return { servedFromCache };
	}
	const parsed = sandboxPluginsSchema.safeParse(json);
	if (!parsed.success) {
		console.warn("[sandbox] SUPERSET_SANDBOX_PLUGINS is not a plugin list");
		return { servedFromCache };
	}

	const root = getBundledMarketplaceDir();
	const installedAt = new Date().toISOString();
	const entries: InstalledPluginEntry[] = [];
	for (const plugin of parsed.data) {
		const dir = join(root, plugin.name);
		// Only the first-party trees ship in the bundle, so a same-named
		// plugin from another marketplace must stay tools-only.
		const shipped =
			plugin.marketplace === DEFAULT_MARKETPLACE &&
			existsSync(join(dir, "plugin.json"));
		const cached =
			!shipped && isOrganizationMarketplace(plugin.marketplace)
				? findInstalledTree(plugin.marketplace, plugin.name)
				: null;
		const usableCache =
			cached && existsSync(join(cached.installPath, "plugin.json"))
				? cached
				: null;
		const skipFetch = preferCache && usableCache !== null;
		if (skipFetch && fetchOrganizationBundle) servedFromCache = true;
		const fetched =
			!shipped &&
			!skipFetch &&
			fetchOrganizationBundle &&
			isOrganizationMarketplace(plugin.marketplace)
				? await cacheOrganizationTree(plugin.name, fetchOrganizationBundle)
				: undefined;
		const version = shipped
			? treeVersion(dir, plugin.version)
			: (fetched?.version ?? usableCache?.version ?? plugin.version);
		const installPath = shipped
			? await cacheShippedTree(dir, plugin.marketplace, plugin.name, version)
			: (fetched?.installPath ?? usableCache?.installPath);
		const tools =
			installPath && isOrganizationMarketplace(plugin.marketplace)
				? manifestHasTools(readManifest(join(installPath, "plugin.json")))
				: undefined;
		entries.push({
			marketplace: plugin.marketplace,
			name: plugin.name,
			version,
			...(installPath ? { installPath } : {}),
			...(tools === undefined ? {} : { tools }),
			installedAt,
			enabled: plugin.enabled,
		});
	}

	writeInstalledPlugins(entries);
	const toolsOnly = entries.filter((entry) => !entry.installPath).length;
	console.log(
		"[sandbox] Seeded plugins into the ledger (count, with no tree in this runtime):",
		entries.length,
		toolsOnly,
	);
	return { servedFromCache };
}
