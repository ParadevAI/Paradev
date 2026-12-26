import { expect, test } from "bun:test";
import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";
import { cloudRowOf } from "./cloudRowOf";

const row = (id: string, status: string) =>
	({ id, status }) as unknown as CloudWorkspaceRow;

test("a create not yet listed opens on its own row", () => {
	const made = row("w1", "provisioning");
	expect(cloudRowOf([], "w1", { row: made, failure: null })).toBe(made);
});

test("the listed row wins once the list has it", () => {
	const listed = row("w1", "awake");
	expect(
		cloudRowOf([listed], "w1", {
			row: row("w1", "provisioning"),
			failure: null,
		}),
	).toBe(listed);
});

test("a failed create has no row", () => {
	expect(
		cloudRowOf([], "w1", { row: row("w1", "provisioning"), failure: {} }),
	).toBeNull();
});
