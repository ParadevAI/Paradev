import { describe, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { stub } from "../../../test/stub";
import * as plan from "../../lib/billing/plan";
import * as githubUser from "../../lib/github-user";
import * as sandbox from "../../lib/sandbox";
import * as environmentBuild from "../../lib/sandbox/environment-build";
import * as jobs from "./jobs";
import * as meter from "./meter";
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
		findFirst: async () => undefined,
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

	test("fails as not found before its repositories are read", async () => {
		await expect(
			startCloudWorkspace({
				organizationId: "org_1",
				userId: "user_1",
				environmentId: "env_1",
			}),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
		expect(reached).toEqual([]);
	});
});

describe("a create from a drive environment whose golden has no template", () => {
	const inserted: unknown[] = [];
	stub(db.query.environments, {
		findFirst: async () => ({
			id: "env_1",
			scope: "organization",
			sourceKind: "fork",
			version: 2,
			machineSize: null,
		}),
	});
	stub(db, {
		insert: () => {
			inserted.push("row");
			throw new Error("no row may be written");
		},
	});
	stub(environmentBuild, { newWorkspaceTemplate: async () => null });
	stub(plan, {
		resolveMachineSize: async () => ({ name: "medium", vcpus: 4 }),
	});
	stub(meter, { assertMayBoot: async () => {} });
	stub(sandbox, {
		environmentRepositoryRows: async () => [{ fullName: "acme/app" }],
	});
	stub(githubUser, { githubUserTokenFor: async () => null });

	test("is refused before a row is written, so no workspace is made without a drive", async () => {
		await expect(
			startCloudWorkspace({
				organizationId: "org_1",
				userId: "user_1",
				environmentId: "env_1",
			}),
		).rejects.toMatchObject({
			code: "PRECONDITION_FAILED",
			cause: {
				i18nKey: "serverError.cloudWorkspace.environmentHasNoTemplate",
			},
		});
		expect(inserted).toEqual([]);
	});
});
