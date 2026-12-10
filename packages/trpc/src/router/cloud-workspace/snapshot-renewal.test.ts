import { describe, expect, mock, test } from "bun:test";
import {
	MAX_RENEWALS_PER_RUN,
	PARTS,
	renewExpiringSnapshots,
	type SnapshotRenewalDeps,
} from "./snapshot-renewal";

const DAY = 86_400_000;
const NOW = Date.parse("2026-12-10T06:45:00Z");

describe("renewExpiringSnapshots", () => {
	test("renews live snapshots expiring within a week, soonest first, up to the cap, and counts one as renewed only when its expiry moved", async () => {
		const expiries: Record<string, number | null | "error"> = {
			never: null,
			past: NOW - DAY,
			later: NOW + 8 * DAY,
			unread: "error",
			broken: NOW + DAY / 3,
			stuck: NOW + DAY / 2,
		};
		for (let i = 0; i < MAX_RENEWALS_PER_RUN - 1; i++) {
			expiries[`box-${i}`] = NOW + DAY + i * 1000;
		}
		const renew = mock<SnapshotRenewalDeps["renew"]>(async (name) => {
			if (name === "broken") throw new Error("fork refused");
			if (name.startsWith("box-")) expiries[name] = NOW + 30 * DAY;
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
		expect(renewed.slice(0, 2)).toEqual(["broken", "stuck"]);
		expect(renewed).not.toContain(`box-${MAX_RENEWALS_PER_RUN - 2}`);
		expect(renewed).not.toContain("later");
		expect(renewed).not.toContain("past");
		expect(result).toMatchObject({
			due: MAX_RENEWALS_PER_RUN + 1,
			renewed: MAX_RENEWALS_PER_RUN - 2,
			failed: ["broken", "stuck"],
			notRenewed: 1,
			readFailed: 1,
		});
	});

	test("reads a different part of the rows each day, all of them every PARTS days", async () => {
		const parts: number[] = [];
		for (let day = 0; day < PARTS; day++) {
			await renewExpiringSnapshots({
				boxNames: async (part) => {
					parts.push(part);
					return [];
				},
				expiry: async () => null,
				renew: async () => {},
				now: () => NOW + day * DAY,
			});
		}
		expect(new Set(parts).size).toBe(PARTS);
	});

	test("a renewal that hangs is cut off and reported, and the run still returns", async () => {
		const result = await renewExpiringSnapshots({
			boxNames: async () => ["hung"],
			expiry: async () => new Date(NOW + DAY),
			renew: () => new Promise(() => {}),
			now: () => NOW,
			renewTimeoutMs: 1,
		});
		expect(result.failed).toEqual(["hung"]);
	});
});
