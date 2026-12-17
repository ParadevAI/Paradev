import type { TriggerBatch } from "@superset/chats-core";

/** What the Dev said about the newest finished batch among `batchIds`; null when none has said anything yet. */
export function newestOutcome(
	batches: TriggerBatch[],
	batchIds: string[],
): string | null {
	const ids = new Set(batchIds);
	const said = batches
		.filter((b) => ids.has(b.id) && b.finished && b.outcome?.trim())
		.sort((a, b) => a.at.localeCompare(b.at));
	return said.at(-1)?.outcome?.trim() ?? null;
}
