import { expect, test } from "bun:test";
import * as sandboxExpiry from "@superset/trpc/cloud-workspace-sandbox-expiry";
import * as maintainPartitions from "@/app/api/ingest/jobs/maintain-partitions/route";
import { stub } from "../../test/stub";
import { runScheduledJob } from "./scheduled-jobs";

let reconciled = 0;
stub(sandboxExpiry, {
	reconcileCloudWorkspaces: async () => {
		reconciled++;
		return { adopted: 0, queued: 2, failed: 0 };
	},
});
stub(maintainPartitions, {
	maintainIngestPartitions: async () =>
		Response.json({ error: "Partition maintenance failed" }, { status: 500 }),
});

test("runs the job its schedule names", async () => {
	const response = await runScheduledJob("reconcile-usage");
	expect(await response.json()).toEqual({
		ok: true,
		adopted: 0,
		queued: 2,
		failed: 0,
	});
	expect(reconciled).toBe(1);
});

test("rejects an unknown or empty schedule name", async () => {
	await expect(runScheduledJob("reap-retention")).rejects.toThrow();
	await expect(runScheduledJob("")).rejects.toThrow();
});

test("fails the run when the job answers an error status", async () => {
	await expect(runScheduledJob("ingest-maintain-partitions")).rejects.toThrow(
		"ingest-maintain-partitions answered 500",
	);
});
