import type { DestroyWorkspaceError } from "../../useDestroyWorkspace";

interface DestroyPastUnstartableTeardownOptions<Result> {
	/** Rejects with a `DestroyWorkspaceError`. */
	destroy: (options: { skipTeardown: boolean }) => Promise<Result>;
	skipTeardown: boolean;
	isWorktreeMissing: () => Promise<boolean>;
	withSkippedTeardownWarning: (result: Result) => Result;
}

/**
 * A released host fails the delete when the worktree folder is gone, because
 * its teardown has no folder to start in. No retry can start it, so the delete
 * goes through without teardown and says so.
 */
export async function destroyPastUnstartableTeardown<Result>({
	destroy,
	skipTeardown,
	isWorktreeMissing,
	withSkippedTeardownWarning,
}: DestroyPastUnstartableTeardownOptions<Result>): Promise<Result> {
	try {
		return await destroy({ skipTeardown });
	} catch (error) {
		if (skipTeardown || !teardownNeverStarted(error as DestroyWorkspaceError)) {
			throw error;
		}
		const worktreeMissing = await isWorktreeMissing().catch(() => false);
		if (!worktreeMissing) throw error;
		return withSkippedTeardownWarning(await destroy({ skipTeardown: true }));
	}
}

function teardownNeverStarted(error: DestroyWorkspaceError): boolean {
	return (
		error.kind === "teardown-failed" &&
		!error.cause.timedOut &&
		error.cause.exitCode === null &&
		error.cause.signal === null
	);
}
