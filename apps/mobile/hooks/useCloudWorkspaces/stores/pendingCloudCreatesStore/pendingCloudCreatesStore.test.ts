import { expect, test } from "bun:test";
import type { CloudWorkspaceRow } from "../../useCloudWorkspaces";
import {
	usePendingCloudCreatesStore,
	withPendingCloudCreates,
} from "./pendingCloudCreatesStore";

const row = (id: string, status: CloudWorkspaceRow["status"]) =>
	({ id, status, organizationId: "org" }) as CloudWorkspaceRow;

test("a pending create shows until the list has the row, then the listed row wins", () => {
	usePendingCloudCreatesStore
		.getState()
		.put("new", { row: row("new", "provisioning") });
	const before = withPendingCloudCreates([row("old", "asleep")], "org");
	const after = withPendingCloudCreates(
		[row("new", "awake"), row("old", "asleep")],
		"org",
	);

	expect(before.map(({ id, status }) => [id, status])).toEqual([
		["new", "provisioning"],
		["old", "asleep"],
	]);
	expect(after.map(({ id, status }) => [id, status])).toEqual([
		["new", "awake"],
		["old", "asleep"],
	]);
});
