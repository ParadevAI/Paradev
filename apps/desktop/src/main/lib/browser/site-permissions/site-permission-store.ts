import { EventEmitter } from "node:events";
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

class SitePermissionStore extends EventEmitter {
	private store: Store | null = null;

	async init(): Promise<void> {
		if (this.store) return;
		const store = await JSONFilePreset<StoreData>(STORE_PATH, { origins: {} });
		const origins: Record<string, SiteGrants> = {};
		for (const [origin, grants] of Object.entries(store.data?.origins ?? {})) {
			const valid = validGrants(grants);
			if (Object.keys(valid).length > 0) origins[origin] = valid;
		}
		store.data = { origins };
		this.store = store;
	}

	grantsFor(origin: string): SiteGrants | undefined {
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

	async set(
		origin: string,
		permission: SitePermission,
		grant: SiteGrant,
	): Promise<void> {
		if (!this.store) throw new Error("Site permission store is not loaded");
		const origins = this.store.data.origins;
		const previous = origins[origin];
		origins[origin] = { ...previous, [permission]: grant };
		try {
			await this.store.write();
		} catch (error) {
			if (previous) origins[origin] = previous;
			else delete origins[origin];
			throw error;
		}
	}

	async remove(origin: string, permission: SitePermission): Promise<void> {
		if (!this.store) return;
		const origins = this.store.data.origins;
		const grants = origins[origin];
		if (!grants?.[permission]) return;
		delete grants[permission];
		if (Object.keys(grants).length === 0) delete origins[origin];
		await this.store.write();
		this.emit("removed", origin, permission);
	}
}

export const sitePermissionStore = new SitePermissionStore();
