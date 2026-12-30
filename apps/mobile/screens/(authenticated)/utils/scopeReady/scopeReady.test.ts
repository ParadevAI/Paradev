import { describe, expect, it } from "bun:test";
import { scopeReady } from "./scopeReady";

const settled = {
	filtersHydrated: true,
	organizationsLoading: false,
	hasActiveOrganization: true,
	hostsPending: false,
	presencePending: false,
	cloudOnly: false,
	cloudIncluded: false,
	cloudReady: false,
	hostsReady: true,
};

describe("scopeReady", () => {
	it("is ready when the hosts in scope have answered", () => {
		expect(scopeReady(settled)).toBe(true);
	});

	it("waits for the host list, presence and each host", () => {
		expect(scopeReady({ ...settled, hostsPending: true })).toBe(false);
		expect(scopeReady({ ...settled, presencePending: true })).toBe(false);
		expect(scopeReady({ ...settled, hostsReady: false })).toBe(false);
	});

	it("does not wait for a host list that no organization will load", () => {
		expect(
			scopeReady({
				...settled,
				hasActiveOrganization: false,
				hostsPending: true,
			}),
		).toBe(true);
	});

	it("looks only at Cloud when Cloud alone is the scope", () => {
		const cloud = { ...settled, cloudOnly: true, hostsReady: false };
		expect(scopeReady(cloud)).toBe(false);
		expect(scopeReady({ ...cloud, cloudReady: true })).toBe(true);
	});

	it("waits for Cloud when it is one of several places", () => {
		const mixed = { ...settled, cloudIncluded: true };
		expect(scopeReady(mixed)).toBe(false);
		expect(scopeReady({ ...mixed, cloudReady: true })).toBe(true);
	});
});
