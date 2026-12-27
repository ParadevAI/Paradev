import { expect, test } from "bun:test";
import * as sandboxExpiry from "@superset/trpc/cloud-workspace-sandbox-expiry";
import * as environmentBuild from "@superset/trpc/environment-build";
import * as renewWatches from "@/app/api/integrations/google/jobs/renew-watches/route";
import { stub } from "../../test/stub";
import { runScheduledJob } from "./scheduled-jobs";

let reconciled = 0;
stub(sandboxExpiry, {
	reconcileCloudWorkspaces: async () => {
		reconciled++;
		return { adopted: 0, queued: 2, failed: 0 };
	},
});
stub(environmentBuild, { isProductionDeployment: () => true });
stub(renewWatches, {
	renewGmailWatches: async () =>
		Response.json({ failed: ["conn-1"] }, { status: 500 }),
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
	await expect(runScheduledJob("google-renew-watches")).rejects.toThrow(
		"google-renew-watches answered 500",
	);
});
