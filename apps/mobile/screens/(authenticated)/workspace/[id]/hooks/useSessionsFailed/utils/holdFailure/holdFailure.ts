export interface HeldFailure {
	workspaceId: string | null;
	failed: boolean;
}

/**
 * The session list is polled every few seconds and drops back to pending for
 * each attempt, so a failure holds until the host answers.
 */
export function holdFailure(
	held: HeldFailure,
	list: { workspaceId: string | null; ready: boolean; failed: boolean },
): HeldFailure {
	const sameWorkspace = held.workspaceId === list.workspaceId;
	const failed = list.ready ? list.failed : sameWorkspace && held.failed;
	return sameWorkspace && held.failed === failed
		? held
		: { workspaceId: list.workspaceId, failed };
}
