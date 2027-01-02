import { expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { stub } from "../../../test/stub";
import * as guards from "../../lib/cloud-guards";
import * as sandbox from "../../lib/sandbox";
import * as cloneToken from "../../lib/sandbox/clone-token";

stub(guards, {
	assertMember: async () => {},
	assertCloudAccess: async () => {},
});
stub(sandbox, {
	loadRepositories: async () => [
		{ installationId: "i1", owner: "acme", name: "app", defaultBranch: "main" },
	],
});
stub(db.query.githubInstallations, {
	findFirst: async () => ({ id: "i1", installationId: "7" }),
});
stub(cloneToken, {
	installationOctokit: async () => {
		throw new Error("GitHub gives no token");
	},
});

const { cloudWorkspaceRouter } = await import("./cloud-workspace");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../trpc");

const { cloudWorkspace } = createCallerFactory(
	createTRPCRouter({ cloudWorkspace: cloudWorkspaceRouter }),
)(
	createTRPCContext({
		session: {
			user: { id: "user-1", email: "user@example.com" },
			session: { activeOrganizationId: null },
		} as never,
		auth: {} as never,
		headers: new Headers(),
		sandboxCaller: null,
	}),
);

test("branches that GitHub refuses are an error to a client that asks, and the default branch to a released one", async () => {
	const input = {
		organizationId: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
		repositoryId: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e",
	};
	expect(await cloudWorkspace.listBranches(input)).toEqual({
		defaultBranch: "main",
		items: [],
	});
	await expect(
		cloudWorkspace.listBranches({ ...input, checkAccess: true }),
	).rejects.toMatchObject({ code: "BAD_GATEWAY" });
});
