import { expect, test } from "bun:test";
import { stub } from "../../../test/stub";
import * as jobs from "./jobs";
import * as provision from "./provision";
import { queueProvision } from "./start";

const published: { delaySeconds?: number }[] = [];
const provisioned: unknown[] = [];
stub(jobs, {
	publishCloudWorkspaceJob: async (args: { delaySeconds?: number }) => {
		published.push(args);
	},
});
stub(provision, {
	provisionCloudWorkspace: async (input: unknown) => {
		provisioned.push(input);
		return "provisioned" as const;
	},
});

test("provisions in the request and queues a backstop that waits out the longest route", async () => {
	queueProvision({ cloudWorkspaceId: "ws_1" });
	await Promise.resolve();
	expect(provisioned).toEqual([{ cloudWorkspaceId: "ws_1" }]);
	expect(published[0]?.delaySeconds).toBeGreaterThan(800);
});
