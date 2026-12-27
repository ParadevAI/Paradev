import type { ApiClient } from "../../../context";
import { ToolError } from "../../../errors";
import { environmentLimitHint } from "./environment-limit-hint";

type EnvironmentScope = "organization" | "personal";

/** A new environment by name, or an existing one whose golden the workspace replaces. */
export type PromoteInto =
	| { name: string }
	| { environment: { id: string; sourceRef: string } };

/**
 * Snapshots a cloud workspace into an environment. The snapshot can outlast
 * the gateway's request timeout while the server finishes it, so a gateway
 * error waits for the row instead of failing.
 */
export async function promoteWorkspace({
	api,
	organizationId,
	workspaceId,
	into,
	scope,
	pollIntervalMs = 5_000,
	pollTimeoutMs = 5 * 60_000,
}: {
	api: ApiClient;
	organizationId: string;
	workspaceId: string;
	into: PromoteInto;
	scope?: EnvironmentScope;
	pollIntervalMs?: number;
	pollTimeoutMs?: number;
}) {
	const target = "environment" in into ? into.environment : null;
	const name = "name" in into ? into.name : undefined;
	// Names are not unique, so a new environment is the named row that was not there before.
	const existingIds = target
		? new Set<string>()
		: new Set(
				(await api.environment.list.query({ organizationId })).map(
					(row) => row.id,
				),
			);

	const waitForRow = async () => {
		const deadline = Date.now() + pollTimeoutMs;
		while (Date.now() < deadline) {
			await new Promise((r) => setTimeout(r, pollIntervalMs));
			const rows = await api.environment.list.query({ organizationId });
			const row = target
				? rows.find(
						(candidate) =>
							candidate.id === target.id &&
							candidate.sourceRef !== target.sourceRef,
					)
				: rows.find(
						(candidate) =>
							candidate.name === name && !existingIds.has(candidate.id),
					);
			if (row) return row;
		}
		throw new ToolError(
			`The snapshot did not finish in ${Math.round(pollTimeoutMs / 60_000)} minutes`,
			"Check with: paradev environments list",
		);
	};

	const saved = await api.environment.promote
		.mutate({
			cloudWorkspaceId: workspaceId,
			name,
			environmentId: target?.id,
			scope,
		})
		.catch((error: unknown) => {
			if (gatewayStatus(error) >= 502) return waitForRow();
			return environmentLimitHint(error);
		});
	if (!saved) throw new ToolError("The environment was not saved");
	return saved;
}

/** The HTTP status of a response with no tRPC body, carried by the error or its cause. */
function gatewayStatus(error: unknown): number {
	for (const candidate of [error, (error as { cause?: unknown })?.cause]) {
		const status = (candidate as { status?: unknown } | null)?.status;
		if (typeof status === "number") return status;
	}
	return 0;
}
