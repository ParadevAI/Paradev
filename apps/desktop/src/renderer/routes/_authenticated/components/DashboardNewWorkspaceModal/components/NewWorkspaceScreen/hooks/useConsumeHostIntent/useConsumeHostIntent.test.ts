import { afterEach, expect, mock, test } from "bun:test";

import { shouldWaitForCloud } from "../../utils/cloudEntryState";

const { cleanup, renderHook } = await import("@testing-library/react");
const { useConsumeHostIntent } = await import("./useConsumeHostIntent");

afterEach(cleanup);

test("a host in the URL is saved and removed, so a later navigation without one keeps it", () => {
	let saved: string | null = "mac";
	const saveHost = mock((hostId: string | null) => {
		saved = hostId;
	});
	const clearIntent = mock();
	const { rerender } = renderHook(
		({ intentHostId }: { intentHostId: string | null }) =>
			useConsumeHostIntent({
				isOpen: true,
				intentHostId,
				saveHost,
				clearIntent,
			}),
		{ initialProps: { intentHostId: "cloud" as string | null } },
	);
	expect(saved).toBe("cloud");
	expect(clearIntent).toHaveBeenCalledTimes(1);

	rerender({ intentHostId: null });
	expect(saved).toBe("cloud");
	expect(saveHost).toHaveBeenCalledTimes(1);
});

test("nothing happens while the screen is closed", () => {
	const saveHost = mock();
	renderHook(() =>
		useConsumeHostIntent({
			isOpen: false,
			intentHostId: "cloud",
			saveHost,
			clearIntent: mock(),
		}),
	);
	expect(saveHost).not.toHaveBeenCalled();
});

test("choosing a device cancels a pending Cloud link before access resolves", () => {
	const saveHost = mock();
	let intentHostId: string | null = "cloud";
	const { result, rerender } = renderHook(
		({ waiting }) =>
			useConsumeHostIntent({
				isOpen: true,
				waiting,
				intentHostId,
				saveHost,
				clearIntent: () => {
					intentHostId = null;
				},
			}),
		{ initialProps: { waiting: true } },
	);
	expect(saveHost).not.toHaveBeenCalled();
	result.current("mac");
	rerender({ waiting: false });
	expect(saveHost.mock.calls).toEqual([["mac"]]);
	expect(intentHostId).toBeNull();
});

test("the Cloud link survives an error until the retry succeeds", () => {
	const saveHost = mock();
	const clearIntent = mock();
	const { result, rerender } = renderHook(
		({ access }: { access: "error" | "available" }) =>
			useConsumeHostIntent({
				isOpen: true,
				intentHostId: "cloud",
				waiting: shouldWaitForCloud(access),
				saveHost,
				clearIntent,
			}),
		{ initialProps: { access: "error" as "error" | "available" } },
	);
	expect(saveHost).not.toHaveBeenCalled();
	expect(clearIntent).not.toHaveBeenCalled();
	result.current("cloud");
	expect(clearIntent).not.toHaveBeenCalled();
	rerender({ access: "available" });
	expect(saveHost).toHaveBeenCalledWith("cloud");
	expect(clearIntent).toHaveBeenCalledTimes(1);
});

test("a device choice wins when access resolves before navigation clears the Cloud link", () => {
	const saveHost = mock();
	const clearIntent = mock();
	const { result, rerender } = renderHook(
		({
			waiting,
			intentHostId,
		}: {
			waiting: boolean;
			intentHostId: string | null;
		}) =>
			useConsumeHostIntent({
				isOpen: true,
				waiting,
				intentHostId,
				saveHost,
				clearIntent,
			}),
		{ initialProps: { waiting: true, intentHostId: "cloud" as string | null } },
	);

	result.current("mac");
	rerender({ waiting: false, intentHostId: "cloud" });
	expect(saveHost.mock.calls).toEqual([["mac"]]);
	expect(clearIntent).toHaveBeenCalledTimes(1);

	rerender({ waiting: false, intentHostId: null });
	rerender({ waiting: false, intentHostId: "cloud" });
	expect(saveHost.mock.calls).toEqual([["mac"], ["cloud"]]);
});
