import { beforeEach, expect, test } from "bun:test";
import type { CloudWorkspaceRow } from "../../useCloudWorkspaces";
import {
	pendingRowDone,
	usePendingCloudCreatesStore,
	withPendingCloudCreates,
} from "./pendingCloudCreatesStore";

beforeEach(() => {
	usePendingCloudCreatesStore.setState(
		usePendingCloudCreatesStore.getInitialState(),
		true,
	);
});

const row = (id: string, status: CloudWorkspaceRow["status"]) =>
	({ id, status, organizationId: "org" }) as CloudWorkspaceRow;
const statuses = (rows: CloudWorkspaceRow[]) =>
	withPendingCloudCreates(rows, "org").map(({ status }) => status);

test("a pending create shows until the list has the row", () => {
	const put = usePendingCloudCreatesStore.getState().put;
	put("new", { row: row("new", "provisioning") });
	expect(statuses([row("old", "asleep")])).toEqual(["provisioning", "asleep"]);
	expect(statuses([row("new", "awake")])).toEqual(["awake"]);
});

test("a pending row goes only once the create succeeded and the delivered list names it", () => {
	const row = { id: "new" } as CloudWorkspaceRow;
	expect(pendingRowDone({ row, created: false }, true)).toBe(false);
	expect(pendingRowDone({ row, created: true }, false)).toBe(false);
	expect(pendingRowDone({ row, created: true }, true)).toBe(true);
});

test("a returned draft keeps the entry until the screen takes it", () => {
	const { put } = usePendingCloudCreatesStore.getState();
	put("again", { draft: "hi" });
	expect(usePendingCloudCreatesStore.getState().byId.again?.draft).toBe("hi");
	put("again", { draft: null });
	expect(usePendingCloudCreatesStore.getState().byId.again).toBeUndefined();
});
