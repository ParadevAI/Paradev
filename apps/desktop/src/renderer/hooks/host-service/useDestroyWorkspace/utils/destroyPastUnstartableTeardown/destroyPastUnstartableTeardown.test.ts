import { describe, expect, test } from "bun:test";
import type { TeardownFailureCause } from "@superset/host-service";
import type { DestroyWorkspaceError } from "../../useDestroyWorkspace";
import { destroyPastUnstartableTeardown } from "./destroyPastUnstartableTeardown";

function teardownFailure(
	cause: Partial<TeardownFailureCause> = {},
): DestroyWorkspaceError {
	return {
		kind: "teardown-failed",
		cause: {
			kind: "TEARDOWN_FAILED",
			exitCode: null,
			signal: null,
			timedOut: false,
			outputTail: "",
			...cause,
		},
	};
}

function hostThatFailsTeardown(error: DestroyWorkspaceError) {
	const calls: boolean[] = [];
	const destroy = async ({ skipTeardown }: { skipTeardown: boolean }) => {
		calls.push(skipTeardown);
		if (!skipTeardown) throw error;
		return ["deleted"];
	};
	return { calls, destroy };
}

const withSkippedTeardownWarning = (result: string[]) => [
	...result,
	"teardown skipped",
];

describe("destroyPastUnstartableTeardown", () => {
	test("deletes without teardown, and says so, when it could not start and the worktree folder is gone", async () => {
		const host = hostThatFailsTeardown(teardownFailure());

		const result = await destroyPastUnstartableTeardown({
			destroy: host.destroy,
			skipTeardown: false,
			isWorktreeMissing: async () => true,
			withSkippedTeardownWarning,
		});

		expect(result).toEqual(["deleted", "teardown skipped"]);
		expect(host.calls).toEqual([false, true]);
	});

	test("keeps the failure when the worktree folder is still there", async () => {
		const error = teardownFailure();
		const host = hostThatFailsTeardown(error);

		await expect(
			destroyPastUnstartableTeardown({
				destroy: host.destroy,
				skipTeardown: false,
				isWorktreeMissing: async () => false,
				withSkippedTeardownWarning,
			}),
		).rejects.toBe(error);
		expect(host.calls).toEqual([false]);
	});

	test.each([
		["exited with a code", { exitCode: 7 }],
		["was ended by a signal", { signal: 9 }],
		["timed out", { timedOut: true }],
	] as const)("keeps the failure of a teardown that %s, even if it removed the folder", async (_, cause) => {
		const error = teardownFailure(cause);
		const host = hostThatFailsTeardown(error);

		await expect(
			destroyPastUnstartableTeardown({
				destroy: host.destroy,
				skipTeardown: false,
				isWorktreeMissing: async () => true,
				withSkippedTeardownWarning,
			}),
		).rejects.toBe(error);
		expect(host.calls).toEqual([false]);
	});

	test("keeps the failure when the host cannot say whether the folder is there", async () => {
		const error = teardownFailure();
		const host = hostThatFailsTeardown(error);

		await expect(
			destroyPastUnstartableTeardown({
				destroy: host.destroy,
				skipTeardown: false,
				isWorktreeMissing: async () => {
					throw new Error("host offline");
				},
				withSkippedTeardownWarning,
			}),
		).rejects.toBe(error);
		expect(host.calls).toEqual([false]);
	});
});
