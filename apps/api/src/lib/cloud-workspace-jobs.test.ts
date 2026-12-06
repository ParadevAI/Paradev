import { expect, test } from "bun:test";
import * as Sentry from "@sentry/nextjs";
import * as meter from "@superset/trpc/cloud-workspace-meter";
import { stub } from "../../test/stub";
import { runCloudWorkspaceJob } from "./cloud-workspace-jobs";

const settled: Array<{ bootId: string; traceId: string }> = [];
stub(meter, {
	settleBoot: async (bootId: string) => {
		settled.push({
			bootId,
			traceId: Sentry.getCurrentScope().getPropagationContext().traceId,
		});
		return "settled";
	},
});

test("runs the queued job inside the trace of the request that queued it", async () => {
	const traceId = "0af7651916cd43dd8448eb211c80319c";
	await runCloudWorkspaceJob({
		path: "/api/cloud-workspaces/meter",
		body: { bootId: "boot-1" },
		trace: { "sentry-trace": `${traceId}-b7ad6b7169203331-1` },
	});
	expect(settled).toEqual([{ bootId: "boot-1", traceId }]);
});
