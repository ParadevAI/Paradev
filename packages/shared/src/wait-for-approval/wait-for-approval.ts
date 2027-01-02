/**
 * Polls until a device sign-in is approved, waiting `intervalMs` before each
 * check. Rejects on abort, and on a failed check that is not retryable.
 */
export async function waitForApproval({
	isApproved,
	isRetryable = () => false,
	intervalMs,
	lifetimeMs = Number.POSITIVE_INFINITY,
	signal,
}: {
	isApproved: () => Promise<boolean>;
	isRetryable?: (error: unknown) => boolean;
	intervalMs: number;
	/** How long the code can be approved for. */
	lifetimeMs?: number;
	signal: AbortSignal;
}): Promise<"approved" | "expired"> {
	const expiresAt = Date.now() + lifetimeMs;
	while (Date.now() < expiresAt) {
		await new Promise<void>((resolve, reject) => {
			const onAbort = () => {
				clearTimeout(timer);
				reject(signal.reason);
			};
			const timer = setTimeout(() => {
				signal.removeEventListener("abort", onAbort);
				resolve();
			}, intervalMs);
			signal.addEventListener("abort", onAbort, { once: true });
		});
		signal.throwIfAborted();
		try {
			const approved = await isApproved();
			signal.throwIfAborted();
			if (approved) return "approved";
		} catch (error) {
			if (signal.aborted || !isRetryable(error)) throw error;
		}
	}
	return "expired";
}
