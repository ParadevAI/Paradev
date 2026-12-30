/** Polls until the code is approved or expires; rejects on abort and on a refusal. */
export async function waitForApproval({
	poll,
	isRetryable,
	intervalMs,
	lifetimeMs,
	signal,
}: {
	poll: () => Promise<{ status: "pending" | "connected" }>;
	isRetryable: (error: unknown) => boolean;
	intervalMs: number;
	lifetimeMs: number;
	signal: AbortSignal;
}): Promise<"connected" | "expired"> {
	const expiresAt = Date.now() + lifetimeMs;
	while (Date.now() < expiresAt) {
		await new Promise<void>((resolve) => {
			const timer = setTimeout(done, intervalMs);
			function done() {
				clearTimeout(timer);
				signal.removeEventListener("abort", done);
				resolve();
			}
			signal.addEventListener("abort", done);
		});
		signal.throwIfAborted();
		try {
			const { status } = await poll();
			signal.throwIfAborted();
			if (status === "connected") return "connected";
		} catch (error) {
			if (signal.aborted || !isRetryable(error)) throw error;
		}
	}
	return "expired";
}
