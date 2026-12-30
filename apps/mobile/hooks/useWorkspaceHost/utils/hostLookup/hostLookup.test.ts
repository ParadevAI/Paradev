import { expect, test } from "bun:test";
import { hostLookup } from "./hostLookup";

const missing = { found: false, listsPending: false };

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
