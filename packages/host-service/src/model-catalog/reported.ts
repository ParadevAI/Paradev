import type {
	AgentModelCatalog,
	CatalogEffort,
	CatalogModel,
} from "@superset/shared/agent-models";
import type { HostDb } from "../db";

const reported = new WeakMap<HostDb, Map<string, CatalogModel[]>>();

export function recordTerminalCatalog(
	db: HostDb,
	agentConfigId: string,
	catalog: AgentModelCatalog,
): void {
	let byAgent = reported.get(db);
	if (!byAgent) {
		byAgent = new Map();
		reported.set(db, byAgent);
	}
	if (catalog.availability === "reported")
		byAgent.set(agentConfigId, catalog.models);
	else byAgent.delete(agentConfigId);
}

export function hasTerminalCatalog(db: HostDb, agentConfigId: string): boolean {
	return reported.get(db)?.has(agentConfigId) ?? false;
}

/** The levels the agent listed for `model` itself; undefined falls back to the bundled table. */
export function reportedEfforts(
	db: HostDb,
	agentConfigId: string,
	model: string | undefined,
): CatalogEffort[] | undefined {
	if (!model) return undefined;
	const efforts = reported
		.get(db)
		?.get(agentConfigId)
		?.find((entry) => entry.id === model)?.efforts;
	return efforts?.length ? efforts : undefined;
}
