import { EventEmitter } from "node:events";
import { rename } from "node:fs/promises";
import { join } from "node:path";
import { JSONFilePreset } from "lowdb/node";
import { SUPERSET_HOME_DIR } from "../../app-environment";
import {
	SITE_PERMISSIONS,
	type SiteGrant,
	type SiteGrants,
	type SitePermission,
} from "./decide-site-permission";

const STORE_PATH = join(SUPERSET_HOME_DIR, "browser-site-permissions.json");

interface StoreData {
	origins: Record<string, SiteGrants>;
}

export interface SitePermissionEntry {
	origin: string;
	permission: SitePermission;
	grant: SiteGrant;
}

type Store = Awaited<ReturnType<typeof JSONFilePreset<StoreData>>>;

function validGrants(value: unknown): SiteGrants {
	if (typeof value !== "object" || value === null) return {};
	const grants: SiteGrants = {};
	for (const permission of SITE_PERMISSIONS) {
		const grant = (value as Record<string, unknown>)[permission];
		if (grant === "allow" || grant === "block") grants[permission] = grant;
	}
	return grants;
}

async function openStore(): Promise<Store> {
	let store: Store;
	try {
		store = await JSONFilePreset<StoreData>(STORE_PATH, { origins: {} });
	} catch (error) {
		if (!(error instanceof SyntaxError)) throw error;
		const corruptPath = `${STORE_PATH}.corrupt`;
		console.warn(
			`[site-permissions] Saved choices are unreadable; moved to ${corruptPath} and starting empty`,
		);
		await rename(STORE_PATH, corruptPath);
		store = await JSONFilePreset<StoreData>(STORE_PATH, { origins: {} });
	}
	const origins: Record<string, SiteGrants> = {};
	for (const [origin, grants] of Object.entries(store.data?.origins ?? {})) {
		const valid = validGrants(grants);
		if (Object.keys(valid).length > 0) origins[origin] = valid;
	}
	store.data = { origins };
	return store;
}

class SitePermissionStore extends EventEmitter {
	private store: Store | null = null;
	private loading: Promise<Store> | null = null;
	private loadFailed = false;
	private writes: Promise<void> = Promise.resolve();

	async init(): Promise<void> {
		await this.load();
	}

	grantsFor(origin: string): SiteGrants | undefined {
		if (!this.store && !this.loadFailed) {
			this.load().catch((error) =>
				console.error(
					"[site-permissions] Failed to load saved choices:",
					error,
				),
			);
		}
		return this.store?.data.origins[origin];
	}

	list(): SitePermissionEntry[] {
		const origins = this.store?.data.origins ?? {};
		return Object.entries(origins)
			.sort(([a], [b]) => a.localeCompare(b))
			.flatMap(([origin, grants]) =>
				SITE_PERMISSIONS.flatMap((permission) => {
					const grant = grants[permission];
					return grant ? [{ origin, permission, grant }] : [];
				}),
			);
	}

	set(
		origin: string,
		permission: SitePermission,
		grant: SiteGrant,
	): Promise<void> {
		return this.update(origin, (grants) => ({
			...grants,
			[permission]: grant,
		}));
	}

	async remove(origin: string, permission: SitePermission): Promise<void> {
		let removed = false;
		await this.update(origin, (grants) => {
			if (!grants?.[permission]) return grants;
			removed = true;
			const { [permission]: _, ...rest } = grants;
			return Object.keys(rest).length > 0 ? rest : undefined;
		});
		if (removed) this.emit("removed", origin, permission);
	}

	private update(
		origin: string,
		next: (grants: SiteGrants | undefined) => SiteGrants | undefined,
	): Promise<void> {
		const run = this.writes.then(async () => {
			const store = await this.load();
			const origins = store.data.origins;
			const previous = origins[origin];
			const grants = next(previous);
			if (grants === previous) return;
			if (grants) origins[origin] = grants;
			else delete origins[origin];
			try {
				await store.write();
			} catch (error) {
				if (previous) origins[origin] = previous;
				else delete origins[origin];
				throw error;
			}
		});
		this.writes = run.catch(() => {});
		return run;
	}

	private load(): Promise<Store> {
		if (this.store) return Promise.resolve(this.store);
		this.loading ??= openStore()
			.then(
				(store) => {
					this.store = store;
					this.loadFailed = false;
					return store;
				},
				(error: unknown) => {
					this.loadFailed = true;
					throw error;
				},
			)
			.finally(() => {
				this.loading = null;
			});
		return this.loading;
	}
}

export const sitePermissionStore = new SitePermissionStore();
