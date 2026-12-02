import { rawErrorMessage } from "@superset/i18n/errors";

const ALREADY_GONE = /is not queued$/;

export async function clearQueue(
	itemIds: readonly string[],
	remove: (itemId: string) => Promise<void>,
): Promise<void> {
	const results = await Promise.allSettled(itemIds.map((id) => remove(id)));
	const failed = results.find(
		(result): result is PromiseRejectedResult =>
			result.status === "rejected" &&
			!ALREADY_GONE.test(rawErrorMessage(result.reason)),
	);
	if (failed) throw failed.reason;
}
