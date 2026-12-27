import { describe, expect, test } from "bun:test";
import { workspaceDriveGbFromBalances } from "./workspace-drive";

type Balances = Parameters<typeof workspaceDriveGbFromBalances>[0];

function balances(granted: number): Balances {
	return {
		workspace_drive_gb: {
			featureId: "workspace_drive_gb",
			granted,
			remaining: granted,
			usage: 0,
			unlimited: false,
			overageAllowed: false,
			maxPurchase: null,
			nextResetAt: null,
		},
	};
}

describe("workspaceDriveGbFromBalances", () => {
	test("reads the granted size, and leaves it unset without the feature", () => {
		expect(workspaceDriveGbFromBalances(balances(250))).toBe(250);
		expect(workspaceDriveGbFromBalances({})).toBeNull();
	});

	test("a size Vercel refuses is left unset instead of failing the create", () => {
		expect(workspaceDriveGbFromBalances(balances(0))).toBeNull();
		expect(workspaceDriveGbFromBalances(balances(0.5))).toBeNull();
		expect(workspaceDriveGbFromBalances(balances(100_000))).toBeNull();
	});
});
