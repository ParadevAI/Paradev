import { describe, expect, test } from "bun:test";
import { setupI18n } from "@lingui/core";
import type { PlanFamily } from "./billing";
import {
	COMPARISON_SECTIONS,
	comparisonAdditions,
	comparisonValue,
	familyComparisonValues,
	type PlanColumn,
} from "./plan-comparison";

function family(
	key: string,
	seatPrice: number,
	advertisedGbHoursPerSeat: number | null,
	environments: number | null,
	maxSeats: number | null = null,
	largestMachineSize?: PlanFamily["largestMachineSize"],
): PlanFamily {
	return {
		family: key,
		name: key,
		displayOrder: seatPrice,
		monthly: { id: key, name: key, interval: "month", seatPrice },
		yearly: null,
		legacy: [],
		gbMinutesPerSeat: advertisedGbHoursPerSeat
			? advertisedGbHoursPerSeat * 60
			: null,
		advertisedGbHoursPerSeat,
		overagePerGbHour: 0.06,
		pack: null,
		environments,
		maxSeats,
		largestMachineSize,
	};
}

function rowValues(id: string, catalog: PlanFamily[]) {
	const row = COMPARISON_SECTIONS.flatMap((section) => section.rows).find(
		(candidate) => candidate.id === id,
	);
	if (!row) throw new Error(`missing row ${id}`);
	const i18n = setupI18n({ locale: "en" });
	const columns: Array<[PlanColumn, PlanFamily | undefined]> = [
		["free", undefined],
		...catalog.map((plan): [PlanColumn, PlanFamily] => ["paid", plan]),
		["enterprise", undefined],
	];
	return columns.map(([column, plan]) =>
		comparisonValue(
			row,
			column,
			plan ? familyComparisonValues(plan, i18n) : undefined,
		),
	);
}

describe("comparisonValue", () => {
	test("the largest machine shows on every plan that has one", () => {
		const catalog = [
			family("pro", 20, null, null, null, "large"),
			family("team", 60, 1200, 5, null, "xlarge"),
			family("ultra", 200, 4000, 10),
		];
		expect(rowValues("largestMachine", catalog)).toEqual([
			null,
			"8 vCPU · 16 GB",
			"16 vCPU · 32 GB",
			null,
			expect.objectContaining({ message: "Custom" }),
		]);
	});

	test("the disk per workspace shows in GB or TB, and Vercel's 1 TB default for a cloud plan with no drive feature", () => {
		const catalog = [
			family("pro", 20, null, null),
			{ ...family("team", 60, 1200, 5), workspaceDriveGb: 250 },
			family("ultra", 200, 4000, 10),
		];
		expect(rowValues("workspaceDisk", catalog)).toEqual([
			null,
			null,
			"250 GB",
			"1 TB",
			expect.objectContaining({ message: "Custom" }),
		]);
	});

	test("cloud rows read each plan's catalog values", () => {
		const catalog = [
			family("pro", 20, null, null),
			family("team", 60, 1200, 5),
			family("ultra", 200, 4000, 10),
		];
		const custom = expect.objectContaining({ message: "Custom" });
		expect(rowValues("cloudEnvironments", catalog)).toEqual([
			null,
			null,
			"5",
			"10",
			custom,
		]);
		expect(rowValues("cloudGbHours", catalog)).toEqual([
			null,
			null,
			"1,200",
			"4,000",
			custom,
		]);
	});

	test("environments granted by seats say so", () => {
		const catalog = [
			{ ...family("team", 60, 1200, null), environmentsPerSeat: 10 },
			family("ultra", 200, 4000, 10),
		];
		expect(rowValues("cloudEnvironments", catalog)).toEqual([
			null,
			"10 per seat",
			"10",
			expect.objectContaining({ message: "Custom" }),
		]);
	});

	test("the members row reads each plan's cap, and falls back when a plan has none", () => {
		const catalog = [
			family("pro", 20, null, null, 5),
			family("team", 60, 1200, 5, 2147483647),
			family("ultra", 200, 4000, 10),
		];
		const unlimited = expect.objectContaining({ message: "Unlimited" });
		expect(rowValues("teamMembers", catalog)).toEqual([
			"1",
			"Up to 5",
			"Unlimited",
			unlimited,
			unlimited,
		]);
	});
});

describe("comparisonAdditions", () => {
	test("lists only what the next plan adds over the current one", () => {
		const i18n = setupI18n({ locale: "en" });
		const pro = family("pro", 20, null, null, 5);
		const team = family("team", 60, 1200, null);
		const fromFree = comparisonAdditions(pro, null, i18n).map(
			({ row }) => row.id,
		);
		expect(fromFree).toContain("automations");
		expect(fromFree).not.toContain("desktopApp");
		expect(
			comparisonAdditions(team, pro, i18n).map(({ row, value }) => [
				row.id,
				value,
			]),
		).toEqual([
			["teamMembers", "Unlimited"],
			["cloudGbHours", "1,200"],
		]);
	});
});
