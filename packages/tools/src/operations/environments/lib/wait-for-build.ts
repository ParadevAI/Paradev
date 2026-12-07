import type { ApiClient } from "../../../context";
import { ToolError } from "../../../errors";

export async function waitForBuild({
	api,
	environmentId,
	buildId,
	pollIntervalMs = 5_000,
	timeoutMs = 15 * 60_000,
	signal,
}: {
	api: ApiClient;
	environmentId: string;
	buildId: string;
	pollIntervalMs?: number;
	timeoutMs?: number;
	signal?: AbortSignal;
}) {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		signal?.throwIfAborted();
		await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
		const { builds } = await api.environment.builds.query({
			environmentId,
			limit: 5,
		});
		const finished = builds.find(
			(candidate) => candidate.id === buildId && candidate.status !== "running",
		);
		if (finished?.status === "failed") {
			throw new ToolError(
				`Build ${buildId} failed`,
				finished.error ?? undefined,
			);
		}
		if (finished) return finished;
	}
	throw new ToolError(`Build ${buildId} is still running`);
}
