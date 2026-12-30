export type HostReadStatus = "pending" | "failed" | "ready";

/** Only an answer is "ready": an unknown host is pending and an unreachable one is a failure. */
export function hostReadStatus(read: {
	hostUrl: string | null;
	isResolving: boolean;
	hasData: boolean;
	/** Sticky until data arrives, so a background retry does not blink back to pending. */
	hasFailed: boolean;
}): HostReadStatus {
	if (read.hasData) return "ready";
	if (read.hostUrl === null) return read.isResolving ? "pending" : "failed";
	return read.hasFailed ? "failed" : "pending";
}
