import { describe, expect, test } from "bun:test";
import { CLIError } from "@superset/cli-framework";
import { reportArchive } from "./reportArchive";

describe("reportArchive on a host", () => {
	test("a mixed batch fails with every id in its data", () => {
		const report = {
			deleted: ["ws-1"],
			notFound: ["5a17058b"],
			failed: [{ id: "broken", reason: "disk on fire" }],
			warnings: ["ws-1: teardown exited 1"],
		};
		let error: unknown;
		try {
			reportArchive(report, "host-1");
		} catch (caught) {
			error = caught;
		}

		expect(error).toBeInstanceOf(CLIError);
		const cliError = error as CLIError;
		expect(cliError.data).toEqual(report);
		expect(cliError.message).toBe(
			[
				"Archived workspace ws-1",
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
		expect(reportArchive(report, "h")).toEqual({
			data: report,
			message: "Archived workspace ws-1",
		});
	});
});
