import { expect, spyOn, test } from "bun:test";
import { autumnClient } from "../../../autumn";
import type { OrganizationBilling } from "./billing-state";
import {
	knownOrganizationPlanFromAutumn,
	organizationPlanFromAutumn,
	outageBilling,
} from "./plan-state";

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

test("an outage with nothing known is no plan, not the fail-open Pro", async () => {
	const getCustomer = spyOn(autumnClient.customers, "get").mockRejectedValue(
		new Error("Autumn is down"),
	);
	const emptyRedis = spyOn(globalThis, "fetch").mockImplementation((async (
		_url: string,
		init: RequestInit,
	) => {
		const commands = JSON.parse(String(init.body)) as unknown[];
		return Response.json(commands.map(() => ({ result: null })));
	}) as never);
	const log = spyOn(console, "error").mockImplementation(() => {});
	try {
		expect(await organizationPlanFromAutumn("org-outage")).toBe("pro");
		expect(await knownOrganizationPlanFromAutumn("org-outage")).toBeNull();
	} finally {
		getCustomer.mockRestore();
		emptyRedis.mockRestore();
		log.mockRestore();
	}
});
