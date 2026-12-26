import type { environments } from "@superset/db/schema";

export function toEnvironmentView(row: typeof environments.$inferSelect) {
	return {
		id: row.id,
		organizationId: row.organizationId,
		name: row.name,
		provider: row.provider,
		sourceKind: row.sourceKind,
		sourceRef: row.sourceRef,
		region: row.region,
		bundleSha: row.bundleSha,
		version: row.version,
		primaryRepositoryId: row.primaryRepositoryId,
		scope: row.scope,
		machineSize: row.machineSize,
		config: row.config,
		createdByUserId: row.createdByUserId,
		archivedAt: row.archivedAt,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt,
	};
}
