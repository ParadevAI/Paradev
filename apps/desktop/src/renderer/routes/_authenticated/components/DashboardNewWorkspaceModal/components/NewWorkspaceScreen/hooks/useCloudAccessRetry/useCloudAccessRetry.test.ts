import { afterEach, expect, mock, test } from "bun:test";
import { useCloudAccessRetry } from "./useCloudAccessRetry";

const { act, cleanup, renderHook } = await import("@testing-library/react");
afterEach(cleanup);

function setup(
	check: () => Promise<"available" | "locked" | "denied" | "error">,
) {
	const onFailure = mock();
	const onResolved = mock();
	const { result } = renderHook(() =>
		useCloudAccessRetry({
			organizationId: "org",
			check,
			onFailure,
			onResolved,
		}),
	);
	return { result, onFailure, onResolved };
}

test("a recovered access check applies the pending choice without a failure toast", async () => {
	const { result, onFailure, onResolved } = setup(async () => "available");
	await act(async () => {
		await result.current.retry();
	});
	expect(onResolved).toHaveBeenCalledTimes(1);
	expect(onResolved).toHaveBeenCalledWith("available");
	expect(onFailure).not.toHaveBeenCalled();
});

test("only a failed retry reports a failure and leaves the current host alone", async () => {
	const { result, onFailure, onResolved } = setup(async () => "error");
	await act(async () => {
		await result.current.retry();
	});
	expect(onResolved).not.toHaveBeenCalled();
	expect(onFailure).toHaveBeenCalledTimes(1);
});

test("a newer device pick wins over a successful retry", async () => {
	const { result, onFailure, onResolved } = setup(async () => "available");
	await act(async () => {
		const retry = result.current.retry();
		result.current.cancel();
		await retry;
	});
	expect(onResolved).not.toHaveBeenCalled();
	expect(onFailure).not.toHaveBeenCalled();
});

test("recovery uses the current project even when the retry started before the user changed it", async () => {
	const initial = mock();
	const latest = mock();
	const { result, rerender } = renderHook(
		({ onResolved }) =>
			useCloudAccessRetry({
				organizationId: "org",
				check: async () => "available",
				onResolved,
				onFailure: mock(),
			}),
		{ initialProps: { onResolved: initial } },
	);
	let retry: Promise<void> | undefined;
	act(() => {
		retry = result.current.retry();
	});
	rerender({ onResolved: latest });
	await act(async () => {
		await retry;
	});
	expect(initial).not.toHaveBeenCalled();
	expect(latest).toHaveBeenCalledTimes(1);
});

test.each([
	"locked",
	"denied",
] as const)("a completed %s retry resolves without a connection error", async (access) => {
	const { result, onResolved, onFailure } = setup(async () => access);
	await act(async () => {
		await result.current.retry();
	});
	expect(onResolved).toHaveBeenCalledWith(access);
	expect(onFailure).not.toHaveBeenCalled();
});
