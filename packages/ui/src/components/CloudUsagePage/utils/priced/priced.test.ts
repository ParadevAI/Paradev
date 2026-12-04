import { describe, expect, it } from "bun:test";
import { cardArgs } from "../../fixtures";
import type { CloudPeriod } from "../../types";
import { priced } from "./priced";

const { allowance } = cardArgs("northwind");

describe("priced", () => {
	it("refuses an allowance with a missing dollar field, at any depth", () => {
		if (!allowance) throw new Error("fixture");
		expect(priced(allowance)).toBe(allowance);
		expect(priced({ ...allowance, usedUsd: null })).toBeNull();
		const unpriced: CloudPeriod["allowance"] = {
			...allowance,
			extraUsageLimit: { gbHours: 10, usd: null },
		};
		expect(priced(unpriced)).toBeNull();
	});

	it("allows no included price only when the included total is not known", () => {
		if (!allowance) throw new Error("fixture");
		expect(priced({ ...allowance, includedUsd: null })).toBeNull();
		expect(
			priced({ ...allowance, includedGbHours: null, includedUsd: null }),
		).not.toBeNull();
	});
});
