import { describe, expect, it } from "bun:test";
import { makeSection, makeWorkspace } from "../testProjectFixtures";
import { collectSelectableWorkspaceIds } from "./collectSelectableWorkspaceIds";

const row = (id: string, overrides = {}) => ({
	type: "workspace" as const,
	workspace: makeWorkspace({ id, name: id, ...overrides }),
});

describe("collectSelectableWorkspaceIds", () => {
	it("includes session and main-checkout rows, not only worktrees", () => {
		const ids = collectSelectableWorkspaceIds([
			{
				isCollapsed: false,
				children: [
					row("worktree"),
					row("checkout", { type: "local" }),
					row("session", { type: "session", projectId: null }),
				],
			},
		]);
		expect([...ids]).toEqual(["worktree", "checkout", "session"]);
	});

	it("drops rows hidden by a collapsed lane or a collapsed group", () => {
		const group = (id: string, isCollapsed: boolean) => ({
			type: "section" as const,
			section: makeSection({
				id,
				name: id,
				isCollapsed,
				workspaces: [makeWorkspace({ id: `${id}-row`, name: id })],
			}),
		});
		const ids = collectSelectableWorkspaceIds([
			{ isCollapsed: true, children: [row("in-collapsed-lane")] },
			{
				isCollapsed: false,
				children: [group("open", false), group("closed", true)],
			},
		]);
		expect([...ids]).toEqual(["open-row"]);
	});

	it("leaves out rows that are still being created", () => {
		const ids = collectSelectableWorkspaceIds([
			{
				isCollapsed: false,
				children: [row("pending", { pendingTransaction: { type: "insert" } })],
			},
		]);
		expect(ids.size).toBe(0);
	});
});
