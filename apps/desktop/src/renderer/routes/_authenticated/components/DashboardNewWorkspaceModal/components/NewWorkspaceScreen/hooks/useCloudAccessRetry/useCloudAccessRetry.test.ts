import { afterEach, expect, mock, test } from "bun:test";
import { useCloudAccessRetry } from "./useCloudAccessRetry";

const { act, cleanup, renderHook } = await import("@testing-library/react");
afterEach(cleanup);

function setup(check: () => Promise<boolean>) {
	const onFailure = mock();
	const onAvailable = mock();
	const { result } = renderHook(() =>
		useCloudAccessRetry({ organizationId: "org", check, onFailure }),
	);
	return { result, onFailure, onAvailable };
}

test("a recovered access check applies the pending choice without a failure toast", async () => {
	const { result, onFailure, onAvailable } = setup(async () => true);
	await act(async () => {
		await result.current.retry(onAvailable);
	});
	expect(onAvailable).toHaveBeenCalledTimes(1);
	expect(onFailure).not.toHaveBeenCalled();
});

test("only a failed retry reports a failure and leaves the current host alone", async () => {
	const { result, onFailure, onAvailable } = setup(async () => false);
	await act(async () => {
		await result.current.retry(onAvailable);
	});
	expect(onAvailable).not.toHaveBeenCalled();
	expect(onFailure).toHaveBeenCalledTimes(1);
});

test("a newer device pick wins over a successful retry", async () => {
	const { result, onFailure, onAvailable } = setup(async () => true);
	await act(async () => {
		const retry = result.current.retry(onAvailable);
		result.current.cancel();
		await retry;
	});
	expect(onAvailable).not.toHaveBeenCalled();
	expect(onFailure).not.toHaveBeenCalled();
});
