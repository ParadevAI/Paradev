import { describe, expect, test } from "bun:test";
import { payerTotals } from "./payerTotals";

describe("payerTotals", () => {
	test("counts subscriptions and personal keys as the member's own", () => {
		expect(
			payerTotals({ subscription: 3, personal_key: 2, byok: 4, router: 1 }),
		).toEqual({ own: 5, company: 4, paradev: 1 });
		expect(payerTotals({})).toEqual({ own: 0, company: 0, paradev: 0 });
	});
});
