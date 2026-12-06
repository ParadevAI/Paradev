import { describe, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { stub } from "../../../test/stub";
import * as githubUser from "../../lib/github-user";
import * as sandbox from "../../lib/sandbox";
import * as jobs from "./jobs";
import * as provision from "./provision";
import { queueProvision, startCloudWorkspace } from "./start";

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

describe("a create whose environment the caller may not use", () => {
	const reached: string[] = [];
	stub(db.query.environments, {
		findFirst: async () => {
			await new Promise((answered) => setImmediate(answered));
			return undefined;
		},
	});
	stub(sandbox, {
		environmentRepositoryRows: async () => [{ fullName: "acme/private" }],
	});
	stub(githubUser, {
		githubUserTokenFor: async () => "token",
		githubRepositoriesOutOfReach: async () => {
			reached.push("checked");
			return ["acme/private"];
		},
	});

	test("fails as not found, though the repository check beside it failed first", async () => {
		await expect(
			startCloudWorkspace({
				organizationId: "org_1",
				userId: "user_1",
				environmentId: "env_1",
			}),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
		expect(reached).toEqual(["checked"]);
	});
});
