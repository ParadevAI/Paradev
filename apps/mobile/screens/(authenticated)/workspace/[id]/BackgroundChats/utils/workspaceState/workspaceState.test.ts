import { expect, test } from "bun:test";
import { workspaceState } from "./workspaceState";

test("only a workspace the host destroyed is deleted: not a live one, and not one the user archived", () => {
	expect(workspaceState({ archivedAt: 1, archiveReason: "deleted" })).toBe(
		"deleted",
	);
	expect(workspaceState({ archivedAt: 1, archiveReason: "merged" })).toBe(
		"deleted",
	);
	expect(workspaceState({ archivedAt: 1, archiveReason: null })).toBe(
		"deleted",
	);
	expect(workspaceState({ archivedAt: 1, archiveReason: "user" })).toBe(
		"archived",
	);
	expect(workspaceState({ archivedAt: null, archiveReason: null })).toBe(
		"live",
	);
	expect(workspaceState({})).toBe("live");
});
