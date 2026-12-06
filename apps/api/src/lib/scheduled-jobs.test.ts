import { expect, test } from "bun:test";
import * as sandboxExpiry from "@superset/trpc/cloud-workspace-sandbox-expiry";
import { stub } from "../../test/stub";
import { runScheduledJob } from "./scheduled-jobs";

let reconciled = 0;
stub(sandboxExpiry, {
	reconcileCloudWorkspaces: async () => {
		reconciled++;
		return { adopted: 0, queued: 2, failed: 0 };
	},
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
