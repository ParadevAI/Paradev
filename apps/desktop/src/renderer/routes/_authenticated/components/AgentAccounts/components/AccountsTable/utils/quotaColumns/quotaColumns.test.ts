import { describe, expect, test } from "bun:test";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import { bindingWindow, quotaColumns } from "./quotaColumns";

function account(windows: UsageAccount["windows"]): UsageAccount {
	return { windows } as UsageAccount;
}

const reset = new Date("2026-12-08T00:00:00Z");

describe("quotaColumns", () => {
	test("shortens labels and keeps first-seen order across accounts", () => {
		const columns = quotaColumns([
			account([
				{
					id: "five_hour",
					label: "Session (5h)",
					usedPercent: 1,
					resetsAt: null,
				},
				{ id: "seven_day", label: "Weekly", usedPercent: 1, resetsAt: null },
			]),
			account([
				{
					id: "five_hour",
					label: "Session (5h)",
					usedPercent: 1,
					resetsAt: null,
				},
				{
					id: "weekly_scoped:Fable",
					label: "Weekly · Fable",
					usedPercent: 1,
					resetsAt: null,
				},
			]),
		]);
		expect(columns).toEqual([
			{ id: "five_hour", label: "5h" },
			{ id: "seven_day", label: "7d" },
			{ id: "weekly_scoped:Fable", label: "Fable" },
		]);
	});

	test("binding window is the most used one that resets", () => {
		const binding = bindingWindow(
			account([
				{ id: "five_hour", label: "5h", usedPercent: 90, resetsAt: null },
				{ id: "seven_day", label: "7d", usedPercent: 40, resetsAt: reset },
				{ id: "primary", label: "5h", usedPercent: 60, resetsAt: reset },
			]),
		);
		expect(binding?.id).toBe("primary");
	});
});

test("mixed providers share only matching quota windows", () => {
	const columns = quotaColumns([
		{
			...account([
				{
					id: "primary",
					label: "Session (5h)",
					usedPercent: 12,
					resetsAt: null,
				},
				{ id: "secondary", label: "30d", usedPercent: 40, resetsAt: null },
			]),
			agent: "codex",
		},
		{
			...account([
				{ id: "five_hour", label: "Session", usedPercent: 6, resetsAt: null },
				{ id: "seven_day", label: "Weekly", usedPercent: 34, resetsAt: null },
			]),
			agent: "claude",
		},
	]);
	expect(columns.map((column) => column.label)).toEqual(["5h", ""]);
});
