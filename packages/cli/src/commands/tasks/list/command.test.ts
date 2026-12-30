import { describe, expect, test } from "bun:test";
import type { LinearIssue } from "@superset/tools/operations/tasks/tracker";
import { linearIssueRow } from "../linear";
import listCommand from "./command";

const issue = {
	id: "i1",
	identifier: "PARA-1",
	title: "Fix sort",
	url: "https://linear.app/paradev/issue/PARA-1",
	branchName: "para-1-fix-sort",
	priority: "high",
	createdAt: "2026-09-01T00:00:00.000Z",
	updatedAt: "2026-09-02T00:00:00.000Z",
	dueDate: "2026-09-30",
	state: { name: "Todo" },
	assignee: { displayName: "kiet" },
	project: { name: "CLI" },
	team: { key: "PARA" },
} as unknown as LinearIssue;

describe("tasks list", () => {
	test("keeps Linear dates in the data but not in the table", () => {
		const row = linearIssueRow(issue);
		expect(row).toMatchObject({
			dueDate: "2026-09-30",
			createdAt: "2026-09-01T00:00:00.000Z",
			updatedAt: "2026-09-02T00:00:00.000Z",
		});
		const [header, body] = String(listCommand.display?.([row] as never)).split(
			"\n",
		);
		expect(header?.split(/\s{2,}/)).toEqual([
			"SLUG",
			"TITLE",
			"PRIORITY",
			"ASSIGNEE",
			"PROJECT",
		]);
		expect(body).not.toContain("2026-09");
	});
});
