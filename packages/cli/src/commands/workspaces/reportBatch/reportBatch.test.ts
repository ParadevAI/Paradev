import { describe, expect, test } from "bun:test";
import { CLIError } from "@superset/cli-framework";
import { reportBatch } from "./reportBatch";

describe("reportBatch on a host", () => {
	test("a mixed batch fails with every id in its data", () => {
		const report = {
			deleted: ["ws-1"],
			notFound: ["5a17058b"],
			failed: [{ id: "broken", reason: "disk on fire" }],
			warnings: ["ws-1: teardown exited 1"],
		};
		let error: unknown;
		try {
			reportBatch(report, "host-1", "Deleted");
		} catch (caught) {
			error = caught;
		}

		expect(error).toBeInstanceOf(CLIError);
		const cliError = error as CLIError;
		expect(cliError.data).toEqual(report);
		expect(cliError.message).toBe(
			[
				"Deleted workspace ws-1",
				"Warning: ws-1: teardown exited 1",
				"Not found: no workspace 5a17058b on host host-1",
				"Failed: broken: disk on fire",
			].join("\n"),
		);
		expect(cliError.suggestion).toContain("Pass full workspace IDs");
	});

	test("an all-deleted batch returns the same shape", () => {
		const report = {
			deleted: ["ws-1"],
			notFound: [],
			failed: [],
			warnings: [],
		};
		expect(reportBatch(report, "h", "Archived")).toEqual({
			data: report,
			message: "Archived workspace ws-1",
		});
	});

	test("notes each branch only when branchesDeleted is present", () => {
		const report = {
			deleted: ["ws-1", "ws-2"],
			branchesDeleted: ["ws-1"],
			notFound: [],
			failed: [],
			warnings: [],
		};
		expect(reportBatch(report, "h", "Deleted").message).toBe(
			[
				"Deleted workspace ws-1 (branch deleted)",
				"Deleted workspace ws-2 (branch deletion unconfirmed)",
			].join("\n"),
		);
		expect(
			reportBatch({ ...report, branchesDeleted: undefined }, "h", "Deleted")
				.message,
		).toBe("Deleted workspace ws-1\nDeleted workspace ws-2");
	});
});
