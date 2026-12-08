import { expect, test } from "bun:test";
import type { CloudWorkspaceRow } from "../../useCloudWorkspaces";
import { withPendingCloudCreates } from "./withPendingCloudCreates";

const row = (id: string, status: CloudWorkspaceRow["status"]) =>
	({ id, status }) as CloudWorkspaceRow;

test("a pending create shows until the list has the row, then the listed row wins", () => {
	const pending = [row("new", "provisioning")];
	const before = withPendingCloudCreates([row("old", "asleep")], pending);
	const after = withPendingCloudCreates(
		[row("new", "awake"), row("old", "asleep")],
		pending,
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
