import { describe, expect, test } from "bun:test";
import {
	describeWorkspaceRunStatus,
	getWorkspaceRunStatusTone,
} from "./describeWorkspaceRunStatus";

const NOW = new Date("2026-08-28T12:00:00Z").getTime();
const MINUTE = 60 * 1000;

const describeAt = (
	status: Partial<{
		startedAt: number;
		checkedAt: number;
		dueAt: number;
	}>,
) =>
	describeWorkspaceRunStatus(
		{
			startedAt: status.startedAt ?? null,
			checkedAt: status.checkedAt ?? null,
			dueAt: status.dueAt ?? null,
		},
		NOW,
		"en",
	);

describe("describeWorkspaceRunStatus", () => {
	test("describes every part that is set", () => {
		expect(
			describeAt({
				startedAt: NOW - 80 * MINUTE,
				checkedAt: NOW - 12 * MINUTE,
				dueAt: NOW + 8 * MINUTE,
			}),
		).toEqual({
			elapsed: "1h 20m",
			checked: "12m ago",
			due: { state: "upcoming", text: "in 8m" },
			tone: "muted",
		});
	});

	test("leaves out the parts that are not set", () => {
		expect(describeAt({ checkedAt: NOW - 3 * MINUTE })).toEqual({
			elapsed: null,
			checked: "3m ago",
			due: null,
			tone: "muted",
		});
	});

	test("a check-in stamped ahead of this clock reads as now", () => {
		expect(describeAt({ checkedAt: NOW + 2 * MINUTE }).checked).toBe("now");
	});

	test("reads as overdue once a minute or more past due", () => {
		expect(describeAt({ dueAt: NOW - 8 * MINUTE }).due).toEqual({
			state: "overdue",
			text: "8m",
		});
		expect(describeAt({ dueAt: NOW - 30 * 1000 }).due).toEqual({
			state: "upcoming",
			text: "now",
		});
	});
});

describe("getWorkspaceRunStatusTone", () => {
	test("is muted without a due time or while it is more than 5 minutes off", () => {
		expect(getWorkspaceRunStatusTone(null, NOW)).toBe("muted");
		expect(getWorkspaceRunStatusTone(NOW + 5 * MINUTE + 1, NOW)).toBe("muted");
	});

	test("turns amber within 5 minutes of due", () => {
		expect(getWorkspaceRunStatusTone(NOW + 5 * MINUTE, NOW)).toBe("due-soon");
		expect(getWorkspaceRunStatusTone(NOW + 1, NOW)).toBe("due-soon");
	});

	test("turns red once due", () => {
		expect(getWorkspaceRunStatusTone(NOW, NOW)).toBe("overdue");
		expect(getWorkspaceRunStatusTone(NOW - 8 * MINUTE, NOW)).toBe("overdue");
	});
});
