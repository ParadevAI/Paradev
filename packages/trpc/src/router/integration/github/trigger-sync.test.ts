import { beforeEach, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { Client } from "@upstash/qstash";
import { stub } from "../../../../test/stub";
import * as cloneToken from "../../../lib/sandbox/clone-token";
import * as syncPolicy from "../../../lib/sync-policy/syncPolicy";

const ORGANIZATION_ID = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";

let queued = 0;
let suspendedBy: { type: string } | null = null;

stub(db.query.members, { findFirst: async () => ({ id: "membership" }) });
stub(db.query.githubInstallations, {
	findMany: async () => [{ id: "i1", installationId: "7", suspended: false }],
});
stub(syncPolicy, { organizationSyncsNow: async () => true });
stub(Client.prototype, {
	publishJSON: async () => {
		queued += 1;
	},
});
stub(cloneToken, {
	githubApp: () => ({
		octokit: { request: async () => ({ data: { suspended_by: suspendedBy } }) },
		getInstallationOctokit: async () => {
			throw new Error("GitHub gives no token");
		},
	}),
});

const { githubRouter } = await import("./github");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../../trpc");

const { github } = createCallerFactory(
	createTRPCRouter({ github: createTRPCRouter(githubRouter) }),
)(
	createTRPCContext({
		session: {
			user: { id: "user-1", email: "user@example.com" },
			session: { activeOrganizationId: ORGANIZATION_ID },
		} as never,
		auth: {} as never,
		headers: new Headers(),
		sandboxCaller: null,
	}),
);

beforeEach(() => {
	queued = 0;
	suspendedBy = null;
});

test("a sync that GitHub refuses is reported to a client that asks, and to no released one", async () => {
	const input = { organizationId: ORGANIZATION_ID };
	expect(await github.triggerSync(input)).toEqual({ success: true });
	await expect(
		github.triggerSync({ ...input, checkAccess: true }),
	).rejects.toMatchObject({ code: "BAD_GATEWAY" });
	expect(queued).toBe(2);
});

test("our own suspension is not a refusal: the sync lifts it", async () => {
	suspendedBy = { type: "Bot" };
	expect(
		await github.triggerSync({
			organizationId: ORGANIZATION_ID,
			checkAccess: true,
		}),
	).toEqual({ success: true });
});
