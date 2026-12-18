import { expect, test } from "bun:test";
import type { PaneStatus } from "shared/tabs-types";
import { getSourcesNotificationStatus } from "./useNotificationStatus";

test("a tab uses the highest priority status from its own terminals", () => {
	const statuses = new Map<string, PaneStatus>([
		["a", "working"],
		["b", "permission"],
	]);
	expect(getSourcesNotificationStatus(statuses, ["terminal:a"])).toBe(
		"working",
	);
	expect(
		getSourcesNotificationStatus(statuses, [
			{ type: "terminal", id: "a" },
			"terminal:b",
		]),
	).toBe("permission");
	expect(
		getSourcesNotificationStatus(statuses, ["terminal:absent"]),
	).toBeNull();
});
