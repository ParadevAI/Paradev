import { expect, test } from "bun:test";
import type { CloudWorkspaceRow } from "../../useCloudWorkspaces";
import {
	usePendingCloudCreatesStore,
	withPendingCloudCreates,
} from "./pendingCloudCreatesStore";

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

test("a second rejection is a new failure, so the screen returns its text again", () => {
	const { put } = usePendingCloudCreatesStore.getState();
	const failure = () => ({
		message: "no",
		text: "hi",
		request: {} as never,
		launch: {} as never,
	});
	put("again", { failure: failure() });
	const first = usePendingCloudCreatesStore.getState().byId.again?.failure;
	put("again", { failure: failure() });
	expect(usePendingCloudCreatesStore.getState().byId.again?.failure).not.toBe(
		first,
	);
	put("again", { failure: null });
	expect(usePendingCloudCreatesStore.getState().byId.again).toBeUndefined();
});
