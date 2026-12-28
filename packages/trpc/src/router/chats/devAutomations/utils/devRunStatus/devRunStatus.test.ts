import { expect, test } from "bun:test";
import { devRunStatus } from "./devRunStatus";

const run = { status: "dispatched" as const, error: null };
const turn = {
	status: "ended" as const,
	error: null,
	superseded: false,
};

test("the run follows its turn: queued, running, then succeeded", () => {
	expect(devRunStatus(run, { ...turn, status: "queued" })).toEqual({
		status: "queued",
		error: null,
	});
	expect(devRunStatus(run, { ...turn, status: "running" })).toEqual({
		status: "running",
		error: null,
	});
	expect(devRunStatus(run, turn)).toEqual({ status: "succeeded", error: null });
});

test("a turn that ended with an error fails the run with its reason", () => {
	expect(devRunStatus(run, { ...turn, error: "it took too long" })).toEqual({
		status: "failed",
		error: "it took too long",
	});
	expect(devRunStatus(run, { ...turn, superseded: true })).toEqual({
		status: "failed",
		error: "it was cancelled",
	});
});

test("a run that got no turn fails with the run's own reason", () => {
	expect(
		devRunStatus(
			{
				status: "rejected",
				error: "Only its owner can point an automation at this Dev",
			},
			null,
		),
	).toEqual({
		status: "failed",
		error: "Only its owner can point an automation at this Dev",
	});
	expect(devRunStatus({ status: "dispatching", error: null }, null)).toEqual({
		status: "queued",
		error: null,
	});
});
