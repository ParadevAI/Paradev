import { describe, expect, it } from "bun:test";
import { mapAgyCliQuotaWindows, mapAgyQuotaWindows } from "./agy-quota";

describe("mapAgyQuotaWindows", () => {
	it("labels quota-summary buckets with their group and window", () => {
		const windows = mapAgyQuotaWindows({
			groups: [
				{
					displayName: "Gemini Models",
					buckets: [
						{
							bucketId: "gemini-weekly",
							window: "weekly",
							remainingFraction: 0.98,
							resetTime: "2026-09-01T00:00:00Z",
						},
						{
							bucketId: "gemini-5h",
							window: "5h",
							remainingFraction: 0.875,
							resetTime: "2026-08-28T20:00:00Z",
						},
					],
				},
			],
		});
		expect(windows).toEqual([
			{
				id: "gemini-5h",
				label: "Session — Gemini Models",
				usedPercent: 13,
				resetsAt: new Date("2026-08-28T20:00:00Z"),
			},
			{
				id: "gemini-weekly",
				label: "Weekly — Gemini Models",
				usedPercent: 2,
				resetsAt: new Date("2026-09-01T00:00:00Z"),
			},
		]);
	});
});

describe("mapAgyCliQuotaWindows", () => {
	it("keeps every bucket agy reports, including ones added later", () => {
		const windows = mapAgyCliQuotaWindows({
			status: "SUCCESS",
			command: {
				name: "usage",
				data: {
					groups: [
						{
							name: "Gemini Models",
							buckets: [
								{
									id: "gemini-weekly",
									window: "weekly",
									remaining_fraction: 0.93,
									reset_time: "2026-12-06T13:05:20Z",
								},
								{ id: "gemini-weekly", remaining_fraction: 0 },
							],
						},
						{
							name: "Claude and GPT models",
							buckets: [
								{
									id: "3p-weekly",
									window: "weekly",
									remaining_fraction: 1,
									reset_time: "1970-01-01T00:00:00Z",
								},
								{
									id: "3p-daily",
									name: "Daily Limit Remaining",
									window: "daily",
									remaining_fraction: 0.5,
								},
								{
									id: "3p-5h",
									window: "5h",
									remaining_fraction: "0.5",
								},
							],
						},
					],
				},
			},
		});

		expect(windows).toEqual([
			{
				id: "gemini-weekly",
				label: "Weekly — Gemini Models",
				usedPercent: 7,
				resetsAt: new Date("2026-12-06T13:05:20Z"),
			},
			{
				id: "3p-weekly",
				label: "Weekly — Claude and GPT models",
				usedPercent: 0,
				resetsAt: null,
			},
			{
				id: "3p-daily",
				label: "Daily — Claude and GPT models",
				usedPercent: 50,
				resetsAt: null,
			},
		]);
	});
});
