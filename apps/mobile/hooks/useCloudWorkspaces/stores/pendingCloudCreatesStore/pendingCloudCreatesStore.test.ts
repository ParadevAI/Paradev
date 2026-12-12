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

test("a fetched list that names the create drops its pending row", () => {
	const put = usePendingCloudCreatesStore.getState().put;
	put("listed", { row: row("listed", "provisioning") });
	statuses([row("old", "asleep")]);
	expect(usePendingCloudCreatesStore.getState().byId.listed).toBeDefined();
	statuses([row("listed", "awake")]);
	expect(usePendingCloudCreatesStore.getState().byId.listed).toBeUndefined();
});

test("a returned draft keeps the entry until the screen takes it", () => {
	const { put } = usePendingCloudCreatesStore.getState();
	put("again", { draft: "hi" });
	expect(usePendingCloudCreatesStore.getState().byId.again?.draft).toBe("hi");
	put("again", { draft: null });
	expect(usePendingCloudCreatesStore.getState().byId.again).toBeUndefined();
});
