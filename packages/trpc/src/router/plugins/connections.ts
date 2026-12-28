import { db } from "@superset/db/client";
import { organizationPlugins, pluginInstalls } from "@superset/db/schema";
import { and, asc, eq, isNull, or } from "drizzle-orm";
import { accessibleTo, memberRole } from "../../lib/organization-plugins";
import { installConnector, type PluginManifest } from "./manifest";

export interface InstalledPlugin {
	id: string;
	manifest: PluginManifest;
	marketplace: string;
	connector: string | undefined;
	organizationId?: string;
}

interface InstallRow {
	id: string;
	manifest: unknown;
	marketplace: string;
	organizationPluginId: string | null;
}

/**
 * The manifest an install runs with. An organization plugin is read from the
 * organization's row every time: the copy on the install is whatever was
 * current when the member installed it, and an admin may have changed the
 * plugin or taken it away from the member's role since.
 */
async function resolveInstall(
	userId: string,
	row: InstallRow & { organizationId: string | null },
	pluginName: string,
): Promise<InstalledPlugin | null> {
	if (!row.organizationPluginId) {
		return {
			id: row.id,
			manifest: row.manifest as PluginManifest,
			marketplace: row.marketplace,
			connector: installConnector({ ...row, pluginName }),
		};
	}

	const role = row.organizationId
		? await memberRole(userId, row.organizationId)
		: null;
	const [published] = await db
		.select({
			manifest: organizationPlugins.manifest,
			organizationId: organizationPlugins.organizationId,
		})
		.from(organizationPlugins)
		.where(
			and(
				eq(organizationPlugins.id, row.organizationPluginId),
				accessibleTo(role),
			),
		)
		.limit(1);
	if (!published) return null;

	return {
		id: row.id,
		manifest: published.manifest as PluginManifest,
		marketplace: row.marketplace,
		connector: installConnector({
			marketplace: row.marketplace,
			pluginName,
			manifest: published.manifest,
		}),
		organizationId: published.organizationId,
	};
}

export class AmbiguousPluginError extends Error {
	constructor(
		readonly pluginName: string,
		readonly marketplaces: string[],
	) {
		super(
			`"${pluginName}" is installed from more than one marketplace (${marketplaces.join(", ")}). Name one with plugin@marketplace.`,
		);
	}
}

async function enabledInstalls(
	userId: string,
	pluginName: string,
	marketplace?: string,
) {
	return await db
		.select({
			id: pluginInstalls.id,
			manifest: pluginInstalls.manifest,
			marketplace: pluginInstalls.marketplace,
			organizationPluginId: pluginInstalls.organizationPluginId,
			organizationId: pluginInstalls.organizationId,
		})
		.from(pluginInstalls)
		.where(
			and(
				eq(pluginInstalls.userId, userId),
				eq(pluginInstalls.pluginName, pluginName),
				eq(pluginInstalls.enabled, true),
				marketplace ? eq(pluginInstalls.marketplace, marketplace) : undefined,
			),
		)
		.orderBy(asc(pluginInstalls.marketplace));
}

export async function installedPlugin(
	userId: string,
	pluginName: string,
	marketplace?: string,
): Promise<InstalledPlugin | null> {
	const rows = await enabledInstalls(userId, pluginName, marketplace);
	if (rows.length > 1) {
		throw new AmbiguousPluginError(
			pluginName,
			rows.map((entry) => entry.marketplace),
		);
	}

	const row = rows[0];
	if (!row) return null;
	return resolveInstall(userId, row, pluginName);
}

async function resolveInstalls(
	userId: string,
	rows: Awaited<ReturnType<typeof enabledInstalls>>,
	pluginName: string,
): Promise<InstalledPlugin[]> {
	const installs = await Promise.all(
		rows.map((row) => resolveInstall(userId, row, pluginName)),
	);
	return installs.filter((install) => install !== null);
}

/** The connectors that enabled installs with this name use in one organization, or null when the name alone matches no install. */
export async function installedConnectors(
	userId: string,
	organizationId: string,
	pluginName: string,
	marketplace?: string,
): Promise<string[] | null> {
	const rows = await enabledInstalls(userId, pluginName, marketplace);
	if (!rows.length) return marketplace ? [] : null;
	const installs = await resolveInstalls(userId, rows, pluginName);
	return installs
		.filter(
			(install) =>
				(install.organizationId ?? organizationId) === organizationId,
		)
		.flatMap((install) => install.connector ?? []);
}

/** Every enabled install with this name that the user may still run. */
export async function enabledPlugins(
	userId: string,
	pluginName: string,
): Promise<InstalledPlugin[]> {
	const rows = await enabledInstalls(userId, pluginName);
	return resolveInstalls(userId, rows, pluginName);
}

/** The caller's account installs and those of the organization it acts in. */
export const accountOrOrganizationInstalls = (organizationId: string | null) =>
	or(
		isNull(pluginInstalls.organizationId),
		organizationId
			? eq(pluginInstalls.organizationId, organizationId)
			: undefined,
	);

export async function installRecord(
	userId: string,
	organizationId: string | null,
	pluginName: string,
	marketplace?: string,
): Promise<{ id: string; marketplace: string } | null> {
	const rows = await db
		.select({
			id: pluginInstalls.id,
			marketplace: pluginInstalls.marketplace,
		})
		.from(pluginInstalls)
		.where(
			and(
				eq(pluginInstalls.userId, userId),
				eq(pluginInstalls.pluginName, pluginName),
				marketplace ? eq(pluginInstalls.marketplace, marketplace) : undefined,
				accountOrOrganizationInstalls(organizationId),
			),
		)
		.orderBy(asc(pluginInstalls.marketplace));

	if (rows.length > 1) {
		throw new AmbiguousPluginError(
			pluginName,
			rows.map((entry) => entry.marketplace),
		);
	}

	return rows[0] ?? null;
}

export async function installById(
	userId: string,
	installId: string,
): Promise<InstalledPlugin | null> {
	const [row] = await db
		.select({
			id: pluginInstalls.id,
			manifest: pluginInstalls.manifest,
			marketplace: pluginInstalls.marketplace,
			pluginName: pluginInstalls.pluginName,
			organizationPluginId: pluginInstalls.organizationPluginId,
			organizationId: pluginInstalls.organizationId,
		})
		.from(pluginInstalls)
		.where(
			and(
				eq(pluginInstalls.id, installId),
				eq(pluginInstalls.userId, userId),
				eq(pluginInstalls.enabled, true),
			),
		)
		.limit(1);

	if (!row) return null;
	return resolveInstall(userId, row, row.pluginName);
}

export async function installedManifest(
	userId: string,
	pluginName: string,
	marketplace?: string,
): Promise<PluginManifest | null> {
	return (
		(await installedPlugin(userId, pluginName, marketplace))?.manifest ?? null
	);
}
