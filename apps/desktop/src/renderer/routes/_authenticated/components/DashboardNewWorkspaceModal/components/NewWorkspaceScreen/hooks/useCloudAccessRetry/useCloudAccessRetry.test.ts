import { afterEach, expect, mock, test } from "bun:test";
import { useCloudAccessRetry } from "./useCloudAccessRetry";

const { act, cleanup, renderHook } = await import("@testing-library/react");
afterEach(cleanup);

function setup(check: () => Promise<boolean>) {
	const onFailure = mock();
	const onAvailable = mock();
	const { result } = renderHook(() =>
		useCloudAccessRetry({
			organizationId: "org",
			check,
			onFailure,
			onAvailable,
		}),
	);
	return { result, onFailure, onAvailable };
}

test("a recovered access check applies the pending choice without a failure toast", async () => {
	const { result, onFailure, onAvailable } = setup(async () => true);
	await act(async () => {
		await result.current.retry();
	});
	expect(onAvailable).toHaveBeenCalledTimes(1);
	expect(onFailure).not.toHaveBeenCalled();
});

test("only a failed retry reports a failure and leaves the current host alone", async () => {
	const { result, onFailure, onAvailable } = setup(async () => false);
	await act(async () => {
		await result.current.retry();
	});
	expect(onAvailable).not.toHaveBeenCalled();
	expect(onFailure).toHaveBeenCalledTimes(1);
});

test("a newer device pick wins over a successful retry", async () => {
	const { result, onFailure, onAvailable } = setup(async () => true);
	await act(async () => {
		const retry = result.current.retry();
		result.current.cancel();
		await retry;
	});
	expect(onAvailable).not.toHaveBeenCalled();
	expect(onFailure).not.toHaveBeenCalled();
});

test("recovery uses the current project even when the retry started before the user changed it", async () => {
	const initial = mock();
	const latest = mock();
	const { result, rerender } = renderHook(
		({ onAvailable }) =>
			useCloudAccessRetry({
				organizationId: "org",
				check: async () => true,
				onAvailable,
				onFailure: mock(),
			}),
		{ initialProps: { onAvailable: initial } },
	);
	let retry: Promise<void> | undefined;
	act(() => {
		retry = result.current.retry();
	});
	rerender({ onAvailable: latest });
	await act(async () => {
		await retry;
	});
	expect(initial).not.toHaveBeenCalled();
	expect(latest).toHaveBeenCalledTimes(1);
});
