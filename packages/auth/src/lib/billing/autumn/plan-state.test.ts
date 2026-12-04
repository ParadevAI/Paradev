import { expect, test } from "bun:test";
import type { OrganizationBilling } from "./billing-state";
import { outageBilling } from "./plan-state";

test("an outage lifts the member cap of the last known state", () => {
	const lastKnown = {
		tier: "pro",
		seatLimit: 5,
		scheduledSeatLimit: 5,
	} as OrganizationBilling;
	expect(outageBilling(lastKnown)).toMatchObject({
		tier: "pro",
		seatLimit: null,
		scheduledSeatLimit: null,
	});
});
