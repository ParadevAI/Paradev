import { expect, spyOn, test } from "bun:test";
import type { OrganizationBilling } from "./billing-state";
import { organizationBilling } from "./plan-state";

const PRO: OrganizationBilling = {
	tier: "pro",
	autumnPlanId: "pro",
	status: "active",
	cancelAt: null,
	scheduledPlanId: null,
	scheduledAt: null,
	periodStart: null,
	periodEnd: null,
	startedAt: null,
	billingInterval: "month",
	lapsed: false,
	paymentState: { kind: "ok" },
	cloudUsage: null,
	planTier: "pro",
	gatedMachineSizes: ["xlarge"],
	environmentLimit: 3,
	seatLimit: 5,
	scheduledSeatLimit: 5,
};

function autumnDownWithLastKnown(lastKnown: OrganizationBilling | null) {
	return spyOn(globalThis, "fetch").mockImplementation((async (
		input: string | URL | Request,
		init?: RequestInit,
	) => {
		const url = input instanceof Request ? input.url : String(input);
		if (url.includes("useautumn")) {
			return new Response("unavailable", { status: 503 });
		}
		const commands = JSON.parse(String(init?.body)) as string[][];
		return Response.json(
			commands.map(([command, key]) => ({
				result:
					command === "get" && key?.endsWith(":last") && lastKnown
						? btoa(JSON.stringify(lastKnown))
						: null,
			})),
		);
	}) as typeof fetch);
}

test("an outage with no last known plan reads as free", async () => {
	const fetchSpy = autumnDownWithLastKnown(null);
	try {
		expect(await organizationBilling("org-outage-unknown")).toMatchObject({
			tier: "free",
			planTier: "free",
			gatedMachineSizes: [],
			environmentLimit: 0,
		});
	} finally {
		fetchSpy.mockRestore();
	}
});

test("an outage keeps the last known plan as it was read, limits included", async () => {
	const fetchSpy = autumnDownWithLastKnown(PRO);
	try {
		expect(await organizationBilling("org-outage-pro")).toEqual(PRO);
	} finally {
		fetchSpy.mockRestore();
	}
});
