import { describeEnvironments } from "@superset/shared/cloud-environments";
import type { ApiClient } from "../../../context";
import { ToolError } from "../../../errors";

export interface ResolvedEnvironment {
	id: string;
	name: string;
	config: string | null;
}

/**
 * The environment an operation acts on, by id. Nothing requested is only
 * unambiguous when the organization has one environment.
 */
export async function resolveEnvironment(
	api: ApiClient,
	organizationId: string,
	requested: string | undefined,
): Promise<ResolvedEnvironment> {
	const environments = await api.environment.list.query({ organizationId });
	if (environments.length === 0) {
		throw new ToolError(
			"No environments in this organization",
			"Create one with: paradev environments create",
		);
	}
	const [only] = environments;
	if (requested === undefined) {
		if (only && environments.length === 1) return only;
		throw new ToolError(
			"Several environments in this organization",
			`Pass --environment with one of: ${describeEnvironments(environments)}`,
		);
	}
	const selected = environments.find(
		(environment) => environment.id === requested.trim(),
	);
	if (!selected) {
		throw new ToolError(
			`No environment ${requested} in this organization`,
			`Environments: ${describeEnvironments(environments)}`,
		);
	}
	return selected;
}
