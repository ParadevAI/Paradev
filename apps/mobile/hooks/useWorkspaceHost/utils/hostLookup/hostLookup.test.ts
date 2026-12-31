import { expect, test } from "bun:test";
import { hostLookup } from "./hostLookup";

const missing = { found: false, listsPending: false, listsFailed: false };

test("a workspace no host served is only offline once presence has answered", () => {
	expect(hostLookup({ ...missing, presenceStatus: "pending" })).toEqual({
		isResolving: true,
		hostUnchecked: false,
	});
	expect(hostLookup({ ...missing, presenceStatus: "unavailable" })).toEqual({
		isResolving: false,
		hostUnchecked: true,
	});
	expect(hostLookup({ ...missing, presenceStatus: "ready" })).toEqual({
		isResolving: false,
		hostUnchecked: false,
	});
});

test("a failed roster or workspace list does not say the host is offline", () => {
	const failed = {
		...missing,
		listsFailed: true,
		presenceStatus: "ready" as const,
	};
	expect(hostLookup(failed)).toEqual({
		isResolving: false,
		hostUnchecked: true,
	});
	expect(hostLookup({ ...failed, listsPending: true })).toEqual({
		isResolving: true,
		hostUnchecked: false,
	});
	expect(hostLookup({ ...failed, found: true })).toEqual({
		isResolving: false,
		hostUnchecked: false,
	});
});
