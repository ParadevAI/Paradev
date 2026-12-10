import { describe, expect, mock, test } from "bun:test";
import {
	MAX_RENEWALS_PER_RUN,
	renewExpiringSnapshots,
	type SnapshotRenewalDeps,
} from "./snapshot-renewal";

const DAY = 86_400_000;
const NOW = Date.parse("2026-12-10T06:45:00Z");

describe("renewExpiringSnapshots", () => {
	test("renews only live snapshots expiring within a week, soonest first, up to the cap, and reports failures", async () => {
		const expiries: Record<string, number | null | "error"> = {
			never: null,
			gone: null,
			past: NOW - DAY,
			later: NOW + 8 * DAY,
			unread: "error",
			broken: NOW + DAY / 2,
		};
		for (let i = 0; i < MAX_RENEWALS_PER_RUN; i++) {
			expiries[`box-${i}`] = NOW + DAY + i * 1000;
		}
		const renew = mock<SnapshotRenewalDeps["renew"]>(async (name) => {
			if (name === "broken") throw new Error("fork refused");
		});
		const result = await renewExpiringSnapshots({
			boxNames: async () => Object.keys(expiries),
			expiry: async (name) => {
				const at = expiries[name];
				if (at === "error") throw new Error("read failed");
				return at == null ? null : new Date(at);
			},
			renew,
			now: () => NOW,
		});

		const renewed = renew.mock.calls.map(([name]) => name);
		expect(renewed).toHaveLength(MAX_RENEWALS_PER_RUN);
		expect(renewed[0]).toBe("broken");
		expect(renewed).not.toContain(`box-${MAX_RENEWALS_PER_RUN - 1}`);
		expect(renewed).not.toContain("later");
		expect(renewed).not.toContain("past");
		expect(result).toMatchObject({
			due: MAX_RENEWALS_PER_RUN + 1,
			renewed: MAX_RENEWALS_PER_RUN - 1,
			failed: ["broken"],
			notRenewed: 1,
			readFailed: 1,
		});
	});
});
